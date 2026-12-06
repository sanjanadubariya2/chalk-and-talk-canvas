package com.chalkandtalk.asset.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.asset.AssetFixtures;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class PdfInspectorTest {

  @TempDir Path dir;

  private final PdfInspector inspector = inspector(Duration.ofSeconds(15));

  @AfterEach
  void shutDown() {
    inspector.destroy();
  }

  private static PdfInspector inspector(Duration timeout) {
    return new PdfInspector(
        new AssetProperties(new AssetProperties.Storage("filesystem", null, null), timeout));
  }

  private Path write(byte[] content) throws IOException {
    Path file = Files.createTempFile(dir, "doc", ".pdf");
    Files.write(file, content);
    return file;
  }

  @Test
  void countsPages() throws IOException {
    assertThat(inspector.pageCount(write(AssetFixtures.pdf(1)))).contains(1);
    assertThat(inspector.pageCount(write(AssetFixtures.pdf(7)))).contains(7);
  }

  @Test
  void rejectsAPdfWithoutPages() throws IOException {
    assertThat(inspector.pageCount(write(AssetFixtures.pdf(0)))).isEmpty();
  }

  @Test
  void rejectsGarbageBehindAPdfSignature() throws IOException {
    byte[] garbage = "%PDF-1.7\nthis is not a PDF at all\n".getBytes(StandardCharsets.US_ASCII);
    assertThat(inspector.pageCount(write(garbage))).isEmpty();
  }

  @Test
  void rejectsAPasswordProtectedPdf() throws IOException {
    assertThat(inspector.pageCount(write(AssetFixtures.passwordProtectedPdf()))).isEmpty();
  }

  @Test
  void rejectsAPdfThatTakesLongerThanTheTimeout() throws IOException {
    PdfInspector impatient = inspector(Duration.ZERO);
    try {
      assertThat(impatient.pageCount(write(AssetFixtures.pdf(50)))).isEmpty();
    } finally {
      impatient.destroy();
    }
  }
}
