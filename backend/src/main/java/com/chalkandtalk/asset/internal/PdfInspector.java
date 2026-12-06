package com.chalkandtalk.asset.internal;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.io.RandomAccessReadBufferedFile;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.stereotype.Component;

/**
 * Counts the pages of an uploaded PDF with Apache PDFBox. Parsing reads the file from disk (no
 * whole-file buffer), caches decoded streams in temporary files rather than the heap, never renders
 * content, and is abandoned after {@code chalkandtalk.assets.pdf-parse-timeout}.
 *
 * <p>Password-protected PDFs, PDFs PDFBox cannot parse and PDFs with no pages are rejected.
 */
@Component
class PdfInspector implements DisposableBean {

  private static final Logger log = LoggerFactory.getLogger(PdfInspector.class);

  private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
  private final Duration timeout;

  PdfInspector(AssetProperties properties) {
    this.timeout = properties.pdfParseTimeout();
  }

  /**
   * @return the page count, or empty if the file is not a PDF this service accepts
   */
  Optional<Integer> pageCount(Path file) {
    Future<Optional<Integer>> task = executor.submit(() -> count(file));
    try {
      return task.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
    } catch (TimeoutException e) {
      task.cancel(true);
      log.warn("PDF inspection exceeded {}; the upload is rejected", timeout);
      return Optional.empty();
    } catch (ExecutionException e) {
      log.warn("PDF inspection failed; the upload is rejected", e.getCause());
      return Optional.empty();
    } catch (InterruptedException e) {
      task.cancel(true);
      Thread.currentThread().interrupt();
      return Optional.empty();
    }
  }

  private static Optional<Integer> count(Path file) {
    try (PDDocument document =
        Loader.loadPDF(
            new RandomAccessReadBufferedFile(file.toFile()),
            "",
            null,
            null,
            IOUtils.createTempFileOnlyStreamCache())) {
      int pages = 0;
      // Walk the page tree instead of trusting its declared /Count.
      for (PDPage ignored : document.getPages()) {
        if (Thread.currentThread().isInterrupted()) {
          return Optional.empty();
        }
        pages++;
      }
      return pages > 0 ? Optional.of(pages) : Optional.empty();
    } catch (IOException | RuntimeException e) {
      // InvalidPasswordException, malformed structure, broken page tree.
      log.debug("PDF rejected: {}", e.toString());
      return Optional.empty();
    }
  }

  @Override
  public void destroy() {
    executor.shutdownNow();
    try {
      executor.awaitTermination(5, TimeUnit.SECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
