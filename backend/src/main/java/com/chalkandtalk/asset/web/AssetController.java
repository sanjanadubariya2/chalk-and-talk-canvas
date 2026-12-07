package com.chalkandtalk.asset.web;

import com.chalkandtalk.asset.api.AssetContentStreamer;
import com.chalkandtalk.asset.api.AssetResponse;
import com.chalkandtalk.asset.internal.AssetResponses;
import com.chalkandtalk.asset.internal.AssetService;
import com.chalkandtalk.asset.internal.AssetView;
import com.chalkandtalk.identity.api.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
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
  private final AssetContentStreamer streamer;
  private final CurrentUser currentUser;

  AssetController(AssetService assets, AssetContentStreamer streamer, CurrentUser currentUser) {
    this.assets = assets;
    this.streamer = streamer;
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
  @ApiResponse(
      responseCode = "429",
      description = "Over the per-user upload limit (uploads per hour or bytes per UTC day)")
  ResponseEntity<AssetResponse> upload(@RequestPart("file") MultipartFile file) {
    AssetView asset = assets.upload(currentUser.requireId(), file);
    return ResponseEntity.created(URI.create("/api/v1/assets/" + asset.id()))
        .body(AssetResponses.of(asset));
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get an asset's metadata")
  AssetResponse get(@PathVariable UUID id) {
    return AssetResponses.of(assets.get(currentUser.requireId(), id));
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
  void content(@PathVariable UUID id, HttpServletRequest request, HttpServletResponse response)
      throws IOException {
    streamer.stream(currentUser.requireId(), id, CACHE_CONTROL, request, response);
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
}
