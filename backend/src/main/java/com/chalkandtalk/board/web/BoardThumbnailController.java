package com.chalkandtalk.board.web;

import com.chalkandtalk.board.api.BoardResponse;
import com.chalkandtalk.board.internal.BoardResponses;
import com.chalkandtalk.board.internal.BoardThumbnailService;
import com.chalkandtalk.identity.api.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Board thumbnails (A3-T8, API contract section 4 "Thumbnails"). Owner-only: others get 404. */
@RestController
@RequestMapping("/api/v1/boards/{id}/thumbnail")
@Tag(name = "Boards")
class BoardThumbnailController {

  private final BoardThumbnailService thumbnails;
  private final CurrentUser currentUser;

  BoardThumbnailController(BoardThumbnailService thumbnails, CurrentUser currentUser) {
    this.thumbnails = thumbnails;
    this.currentUser = currentUser;
  }

  @PutMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @Operation(
      summary = "Upload the board's thumbnail",
      description =
          "A PNG or WebP image (checked by magic bytes) of at most 256 KB and 640 x 640 pixels,"
              + " rendered by the client from board revision `revision`. It replaces the current"
              + " thumbnail unless that was rendered from a newer revision (409 STALE_THUMBNAIL).")
  @io.swagger.v3.oas.annotations.parameters.RequestBody(
      required = true,
      content =
          @Content(
              mediaType = MediaType.MULTIPART_FORM_DATA_VALUE,
              schema = @Schema(implementation = ThumbnailUploadForm.class)))
  @ApiResponse(responseCode = "200", description = "OK")
  @ApiResponse(
      responseCode = "409",
      description = "reason STALE_THUMBNAIL: the stored thumbnail is from a newer revision")
  @ApiResponse(responseCode = "413", description = "The file exceeds 256 KB or 640 x 640 pixels")
  @ApiResponse(responseCode = "415", description = "The file is not a PNG or WebP image")
  BoardResponse put(
      @PathVariable UUID id,
      @RequestPart("file") MultipartFile file,
      // A multipart form field; documented in the request body schema, not as a query parameter.
      @Parameter(hidden = true) @RequestParam("revision") @Min(1) long revision) {
    return BoardResponses.of(thumbnails.put(currentUser.requireId(), id, revision, file));
  }

  @DeleteMapping
  @Operation(summary = "Remove the board's thumbnail")
  @ApiResponse(responseCode = "204", description = "Deleted")
  ResponseEntity<Void> delete(@PathVariable UUID id) {
    thumbnails.delete(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }

  /** The multipart form of {@code PUT /boards/{id}/thumbnail}, for the OpenAPI document only. */
  @Schema(name = "ThumbnailUploadForm")
  record ThumbnailUploadForm(
      @Schema(
              type = "string",
              format = "binary",
              requiredMode = Schema.RequiredMode.REQUIRED,
              description = "PNG or WebP, at most 256 KB and 640 x 640 pixels")
          String file,
      @Schema(
              minimum = "1",
              requiredMode = Schema.RequiredMode.REQUIRED,
              description = "The board revision the thumbnail was rendered from")
          long revision) {}
}
