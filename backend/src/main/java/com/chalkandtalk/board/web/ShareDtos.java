package com.chalkandtalk.board.web;

import com.chalkandtalk.board.internal.ShareLinkService.CreatedLink;
import com.chalkandtalk.board.internal.ShareLinkService.SharedBoard;
import com.chalkandtalk.board.internal.ShareLinkView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/** Request and response bodies of the sharing endpoints (docs/api-contracts/sharing.md). */
final class ShareDtos {

  private ShareDtos() {}

  /** {@code POST /boards/{id}/share-links}. {@code null} or absent means no expiry. */
  record CreateShareLinkRequest(@Schema(nullable = true) Instant expiresAt) {}

  /** The {@code ShareLink} type. Tokens and URLs are never part of it. */
  record ShareLinkResponse(
      UUID id,
      Instant createdAt,
      @Schema(nullable = true) Instant expiresAt,
      @Schema(nullable = true) Instant revokedAt,
      @Schema(nullable = true) Instant lastAccessedAt,
      ShareLinkView.Status status) {

    static ShareLinkResponse of(ShareLinkView link) {
      return new ShareLinkResponse(
          link.id(),
          link.createdAt(),
          link.expiresAt(),
          link.revokedAt(),
          link.lastAccessedAt(),
          link.status());
    }
  }

  /** The {@code CreatedShareLink} type: {@code ShareLink} plus the one-time {@code url}. */
  record CreatedShareLinkResponse(
      UUID id,
      Instant createdAt,
      @Schema(nullable = true) Instant expiresAt,
      @Schema(nullable = true) Instant revokedAt,
      @Schema(nullable = true) Instant lastAccessedAt,
      ShareLinkView.Status status,
      @Schema(description = "<origin>/s/<token>. Returned once; it cannot be shown again.")
          String url) {

    static CreatedShareLinkResponse of(CreatedLink created) {
      ShareLinkView link = created.link();
      return new CreatedShareLinkResponse(
          link.id(),
          link.createdAt(),
          link.expiresAt(),
          link.revokedAt(),
          link.lastAccessedAt(),
          link.status(),
          created.url());
    }
  }

  /** The {@code SharedBoardView} type: no owner identity. */
  record SharedBoardResponse(String title, long revision, Instant updatedAt) {

    static SharedBoardResponse of(SharedBoard board) {
      return new SharedBoardResponse(board.title(), board.revision(), board.updatedAt());
    }
  }
}
