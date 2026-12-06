package com.chalkandtalk.board.web;

import com.chalkandtalk.asset.api.AssetContentStreamer;
import com.chalkandtalk.board.api.BoardResponse;
import com.chalkandtalk.board.internal.BoardResponses;
import com.chalkandtalk.board.internal.BoardService.DocumentSnapshot;
import com.chalkandtalk.board.internal.BoardView;
import com.chalkandtalk.board.internal.ShareLinkService;
import com.chalkandtalk.board.web.ShareDtos.SharedBoardResponse;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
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
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Viewer endpoints of a view link (sharing section 4). Public except Copy board. Every unusable
 * token is the same {@code 404}. {@link SharedResponseFilter} adds the required headers and the
 * per-IP rate limit.
 */
@RestController
@RequestMapping(SharedBoardController.BASE_PATH + "/{token}")
@Tag(name = "Sharing")
class SharedBoardController {

  static final String BASE_PATH = "/api/v1/shared";

  /** Asset content may be cached briefly by the viewer's browser only (sharing section 4). */
  static final String ASSET_CACHE_CONTROL = "private, max-age=300";

  private final ShareLinkService shareLinks;
  private final AssetContentStreamer assetContent;
  private final CurrentUser currentUser;

  SharedBoardController(
      ShareLinkService shareLinks, AssetContentStreamer assetContent, CurrentUser currentUser) {
    this.shareLinks = shareLinks;
    this.assetContent = assetContent;
    this.currentUser = currentUser;
  }

  @GetMapping
  @Operation(summary = "The shared board's title, revision and updatedAt (public)")
  SharedBoardResponse view(@PathVariable String token) {
    return SharedBoardResponse.of(shareLinks.view(token));
  }

  @GetMapping(value = "/document", produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(summary = "The shared board's current CanvasDocument, read-only (public)")
  @ApiResponse(
      responseCode = "200",
      description = "CanvasDocument v1 with ETag: \"<revision>\"",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(type = "object", description = "CanvasDocument v1")))
  ResponseEntity<String> document(@PathVariable String token) {
    DocumentSnapshot document = shareLinks.document(token);
    return ResponseEntity.ok()
        .eTag("\"" + document.revision() + "\"")
        .contentType(MediaType.APPLICATION_JSON)
        .body(document.content());
  }

  @GetMapping("/assets/{assetId}/content")
  @Operation(
      summary = "Stream an asset the shared board's current document references (public)",
      description = "Supports a single Range, If-Range and If-None-Match. Otherwise 404.")
  @ApiResponse(
      responseCode = "200",
      description = "The content",
      content =
          @Content(mediaType = "application/octet-stream", schema = @Schema(format = "binary")))
  void assetContent(
      @PathVariable String token,
      @PathVariable UUID assetId,
      HttpServletRequest request,
      HttpServletResponse response)
      throws IOException {
    UUID ownerId = shareLinks.assetOwner(token, assetId);
    try {
      assetContent.stream(ownerId, assetId, ASSET_CACHE_CONTROL, request, response);
    } catch (ApiException e) {
      if (e.code() == ErrorCode.NOT_FOUND) {
        // Same body as every other unusable link or asset.
        throw ApiException.notFound("Not found.");
      }
      throw e;
    }
  }

  @PostMapping("/copy")
  @Operation(
      summary = "Copy the shared board into the caller's boards",
      description =
          "Authenticated and CSRF-protected. Title \"Copy of <title>\"; referenced assets get new"
              + " rows owned by the caller that share the stored bytes. 10 copies per hour.")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<BoardResponse> copy(@PathVariable String token) {
    BoardView copy = shareLinks.copy(token, currentUser.requireId());
    return ResponseEntity.created(URI.create("/api/v1/boards/" + copy.id()))
        .body(BoardResponses.of(copy));
  }
}
