package com.chalkandtalk.asset.web;

import com.chalkandtalk.asset.internal.AssetService;
import com.chalkandtalk.asset.internal.AssetView;
import com.chalkandtalk.asset.web.AssetDtos.AssetResponse;
import com.chalkandtalk.identity.api.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Asset endpoints (API contract section 5). Owner-only: other users get 404. */
@RestController
@RequestMapping("/api/v1/assets")
@Tag(name = "Assets")
class AssetController {

  private static final Logger log = LoggerFactory.getLogger(AssetController.class);

  static final String CACHE_CONTROL = "private, max-age=31536000, immutable";

  private final AssetService assets;
  private final CurrentUser currentUser;

  AssetController(AssetService assets, CurrentUser currentUser) {
    this.assets = assets;
    this.currentUser = currentUser;
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @Operation(
      summary = "Upload a file",
      description =
          "The type is detected from the file's magic bytes (the client Content-Type is ignored):"
              + " PNG, JPEG, WebP, GIF, PDF or binary glTF. Images may be up to 20 MB, PDFs and"
              + " models up to 50 MB.")
  @ApiResponse(responseCode = "201", description = "Created")
  @ApiResponse(responseCode = "413", description = "The file exceeds the size limit for its type")
  @ApiResponse(responseCode = "415", description = "The file is not an allow-listed type")
  ResponseEntity<AssetResponse> upload(@RequestPart("file") MultipartFile file) {
    AssetView asset = assets.upload(currentUser.requireId(), file);
    return ResponseEntity.created(URI.create("/api/v1/assets/" + asset.id()))
        .body(AssetResponse.of(asset));
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get an asset's metadata")
  AssetResponse get(@PathVariable UUID id) {
    return AssetResponse.of(assets.get(currentUser.requireId(), id));
  }

  @GetMapping("/{id}/content")
  @Operation(
      summary = "Download an asset's bytes",
      description =
          "Supports a single byte range (Range, If-Range) and If-None-Match. Several ranges in"
              + " one request are not supported; the full content is sent instead.")
  @ApiResponse(
      responseCode = "200",
      description = "The full content",
      content =
          @Content(mediaType = "application/octet-stream", schema = @Schema(format = "binary")))
  @ApiResponse(
      responseCode = "206",
      description = "The requested byte range",
      content =
          @Content(mediaType = "application/octet-stream", schema = @Schema(format = "binary")))
  @ApiResponse(responseCode = "304", description = "Not modified (If-None-Match matched)")
  @ApiResponse(responseCode = "416", description = "The range is not satisfiable")
  void content(
      @PathVariable UUID id,
      @Parameter(hidden = true) @RequestHeader(value = HttpHeaders.RANGE, required = false)
          String range,
      @Parameter(hidden = true) @RequestHeader(value = HttpHeaders.IF_RANGE, required = false)
          String ifRange,
      @Parameter(hidden = true) @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false)
          String ifNoneMatch,
      HttpServletRequest request,
      HttpServletResponse response)
      throws IOException {
    AssetView asset = assets.getReadable(currentUser.requireId(), id);
    String etag = "\"" + asset.sha256() + "\"";
    long size = asset.byteSize();

    if (ifNoneMatch != null && EntityTags.anyMatchWeak(ifNoneMatch, etag)) {
      cacheHeaders(response, etag);
      response.setStatus(HttpStatus.NOT_MODIFIED.value());
      return;
    }
    ByteRanges.Decision decision =
        ifRange != null && !EntityTags.strongMatch(ifRange, etag)
            ? new ByteRanges.Full()
            : ByteRanges.decide(range, size);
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
      cacheHeaders(response, etag);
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

  @DeleteMapping("/{id}")
  @Operation(
      summary = "Delete an asset",
      description =
          "Marks the asset DELETED. The stored bytes are removed once no other asset row"
              + " references them.")
  @ApiResponse(responseCode = "204", description = "Deleted")
  ResponseEntity<Void> delete(@PathVariable UUID id) {
    assets.delete(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }

  private static void cacheHeaders(HttpServletResponse response, String etag) {
    response.setHeader(HttpHeaders.ETAG, etag);
    response.setHeader(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL);
  }
}
