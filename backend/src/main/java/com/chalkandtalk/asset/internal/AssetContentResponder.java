package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.api.AssetContentStreamer;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** {@link AssetContentStreamer}: streams from {@link ObjectStorage} without buffering. */
@Component
class AssetContentResponder implements AssetContentStreamer {

  private static final Logger log = LoggerFactory.getLogger(AssetContentResponder.class);

  private final AssetService assets;

  AssetContentResponder(AssetService assets) {
    this.assets = assets;
  }

  @Override
  public void stream(
      UUID ownerId,
      UUID assetId,
      String cacheControl,
      HttpServletRequest request,
      HttpServletResponse response)
      throws IOException {
    AssetView asset = assets.getReadable(ownerId, assetId);
    String etag = "\"" + asset.sha256() + "\"";
    long size = asset.byteSize();

    String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
    if (ifNoneMatch != null && EntityTags.anyMatchWeak(ifNoneMatch, etag)) {
      cacheHeaders(response, etag, cacheControl);
      response.setStatus(HttpStatus.NOT_MODIFIED.value());
      return;
    }
    String ifRange = request.getHeader(HttpHeaders.IF_RANGE);
    ByteRanges.Decision decision =
        ifRange != null && !EntityTags.strongMatch(ifRange, etag)
            ? new ByteRanges.Full()
            : ByteRanges.decide(request.getHeader(HttpHeaders.RANGE), size);
    if (decision instanceof ByteRanges.Unsatisfiable) {
      response.setStatus(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE.value());
      response.setHeader(HttpHeaders.CONTENT_RANGE, "bytes */" + size);
      response.setHeader(HttpHeaders.ACCEPT_RANGES, "bytes");
      response.setContentLength(0);
      return;
    }
    long first = decision instanceof ByteRanges.Partial partial ? partial.first() : 0;
    long length = decision instanceof ByteRanges.Partial partial ? partial.length() : size;
    boolean head = "HEAD".equals(request.getMethod());

    // Open before writing any header, so a storage failure still becomes a problem response.
    try (InputStream content =
        head ? InputStream.nullInputStream() : assets.openContent(asset, first, length)) {
      cacheHeaders(response, etag, cacheControl);
      response.setHeader(HttpHeaders.ACCEPT_RANGES, "bytes");
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader(
          HttpHeaders.CONTENT_DISPOSITION,
          ContentDisposition.inline()
              .filename(asset.originalFilename(), StandardCharsets.UTF_8)
              .build()
              .toString());
      response.setContentType(asset.mimeType());
      response.setContentLengthLong(length);
      if (decision instanceof ByteRanges.Partial partial) {
        response.setStatus(HttpStatus.PARTIAL_CONTENT.value());
        response.setHeader(
            HttpHeaders.CONTENT_RANGE,
            "bytes " + partial.first() + "-" + partial.last() + "/" + size);
      } else {
        response.setStatus(HttpStatus.OK.value());
      }
      if (head) {
        return;
      }
      try {
        OutputStream out = response.getOutputStream();
        content.transferTo(out);
        out.flush();
      } catch (IOException e) {
        // The status and headers are committed: nothing can be reported to the client any more.
        // Usually the client went away; a short body tells it the transfer failed.
        log.debug("Streaming asset {} stopped: {}", asset.id(), e.toString());
      }
    }
  }

  private static void cacheHeaders(HttpServletResponse response, String etag, String cacheControl) {
    response.setHeader(HttpHeaders.ETAG, etag);
    response.setHeader(HttpHeaders.CACHE_CONTROL, cacheControl);
  }
}
