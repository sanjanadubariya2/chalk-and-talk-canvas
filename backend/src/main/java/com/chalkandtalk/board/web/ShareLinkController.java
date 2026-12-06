package com.chalkandtalk.board.web;

import com.chalkandtalk.board.internal.ShareLinkService;
import com.chalkandtalk.board.web.ShareDtos.CreateShareLinkRequest;
import com.chalkandtalk.board.web.ShareDtos.CreatedShareLinkResponse;
import com.chalkandtalk.board.web.ShareDtos.ShareLinkResponse;
import com.chalkandtalk.identity.api.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Owner endpoints for view links (sharing section 3). Owner-only: others get 404. */
@RestController
@RequestMapping("/api/v1/boards/{id}/share-links")
@Tag(name = "Sharing")
class ShareLinkController {

  private final ShareLinkService shareLinks;
  private final CurrentUser currentUser;

  ShareLinkController(ShareLinkService shareLinks, CurrentUser currentUser) {
    this.shareLinks = shareLinks;
    this.currentUser = currentUser;
  }

  @PostMapping
  @Operation(
      summary = "Create a view link",
      description =
          "The url (with its token) is returned once and never again. At most 20 active links"
              + " per board (409 reason SHARE_LINK_LIMIT). expiresAt, if set, must be in the"
              + " future and at most 365 days ahead.")
  @ApiResponse(responseCode = "201", description = "Created")
  ResponseEntity<CreatedShareLinkResponse> create(
      @PathVariable UUID id, @RequestBody(required = false) CreateShareLinkRequest body) {
    ShareLinkService.CreatedLink created =
        shareLinks.create(currentUser.requireId(), id, body == null ? null : body.expiresAt());
    return ResponseEntity.status(HttpStatus.CREATED).body(CreatedShareLinkResponse.of(created));
  }

  @GetMapping
  @Operation(summary = "List the board's view links, newest first (no tokens or URLs)")
  List<ShareLinkResponse> list(@PathVariable UUID id) {
    return shareLinks.list(currentUser.requireId(), id).stream()
        .map(ShareLinkResponse::of)
        .toList();
  }

  @DeleteMapping("/{linkId}")
  @Operation(summary = "Revoke a view link (a no-op if already revoked)")
  @ApiResponse(responseCode = "204", description = "Revoked")
  ResponseEntity<Void> revoke(@PathVariable UUID id, @PathVariable UUID linkId) {
    shareLinks.revoke(currentUser.requireId(), id, linkId);
    return ResponseEntity.noContent().build();
  }

  @DeleteMapping
  @Operation(summary = "Revoke every active view link of the board")
  @ApiResponse(responseCode = "204", description = "Revoked")
  ResponseEntity<Void> revokeAll(@PathVariable UUID id) {
    shareLinks.revokeAll(currentUser.requireId(), id);
    return ResponseEntity.noContent().build();
  }
}
