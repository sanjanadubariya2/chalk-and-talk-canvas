package com.chalkandtalk.board.internal;

import com.chalkandtalk.board.internal.BoardDocumentStore.StoredDocument;
import com.chalkandtalk.board.internal.ShareLinkStore.ResolvedLink;
import com.chalkandtalk.board.internal.ShareLinkStore.StoredLink;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.FixedWindowRateLimiter;
import com.chalkandtalk.shared.api.Ids;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * View links (docs/api-contracts/sharing.md, ADR-019). Owner operations are scoped to the caller's
 * live boards ({@code 404} otherwise). Viewer operations take only the token: an unknown, revoked
 * or expired token, or one for a deleted board, is the same {@code 404}.
 */
@Service
public class ShareLinkService {

  /** {@code last_accessed_at} is written at most this often per link (sharing section 2). */
  static final Duration ACCESS_RECORD_INTERVAL = Duration.ofMinutes(1);

  private static final JsonMapper JSON = JsonMapper.builder().build();

  /** A link just created, with the URL that is shown once and never again. */
  public record CreatedLink(ShareLinkView link, String url) {}

  /** The {@code SharedBoardView} type: no owner identity, ever. */
  public record SharedBoard(String title, long revision, Instant updatedAt) {}

  private final ShareLinkStore links;
  private final BoardQueries queries;
  private final BoardDocumentStore documents;
  private final BoardService boards;
  private final SharingProperties properties;
  private final FixedWindowRateLimiter copyLimiter;
  private final Clock clock;

  ShareLinkService(
      ShareLinkStore links,
      BoardQueries queries,
      BoardDocumentStore documents,
      BoardService boards,
      SharingProperties properties,
      Clock clock) {
    this.links = links;
    this.queries = queries;
    this.documents = documents;
    this.boards = boards;
    this.properties = properties;
    this.copyLimiter =
        new FixedWindowRateLimiter(properties.copiesPerHour(), Duration.ofHours(1), clock);
    this.clock = clock;
  }

  // ---- Owner operations (sharing section 3) ----

  /**
   * Creates a view link.
   *
   * @param expiresAt {@code null} for no expiry; otherwise in the future and at most {@link
   *     SharingProperties#maxExpiry()} ahead
   */
  @Transactional
  public CreatedLink create(UUID ownerId, UUID boardId, Instant expiresAt) {
    Instant now = now();
    if (expiresAt != null
        && (!expiresAt.isAfter(now) || expiresAt.isAfter(now.plus(properties.maxExpiry())))) {
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          "expiresAt must be in the future and at most "
              + properties.maxExpiry().toDays()
              + " days ahead.",
          Map.of(
              "errors",
              List.of(
                  Map.of(
                      "field",
                      "expiresAt",
                      "message",
                      "must be in the future and at most "
                          + properties.maxExpiry().toDays()
                          + " days ahead"))));
    }
    // The board row lock serialises concurrent creates, so the limit cannot be overshot.
    if (!links.lockOwnedBoard(boardId, ownerId)) {
      throw boardNotFound();
    }
    if (links.countActive(boardId, now) >= properties.maxActiveLinks()) {
      throw new ApiException(
          ErrorCode.CONFLICT,
          "A board can have at most " + properties.maxActiveLinks() + " active share links.",
          Map.of("reason", "SHARE_LINK_LIMIT"));
    }
    String token = ShareTokens.generate();
    UUID id = Ids.newId(clock);
    Instant expiry = expiresAt == null ? null : expiresAt.truncatedTo(ChronoUnit.MICROS);
    links.insert(id, boardId, ownerId, ShareTokens.hash(token), now, expiry);
    return new CreatedLink(
        new ShareLinkView(id, now, expiry, null, null, ShareLinkView.Status.ACTIVE),
        properties.origin() + "/s/" + token);
  }

  /** The board's links, newest first. Tokens are never returned. */
  @Transactional(readOnly = true)
  public List<ShareLinkView> list(UUID ownerId, UUID boardId) {
    requireOwnedBoard(ownerId, boardId);
    Instant now = now();
    return links.list(boardId).stream().map(link -> view(link, now)).toList();
  }

  /** Revokes one link; revoking a revoked link is a no-op. */
  @Transactional
  public void revoke(UUID ownerId, UUID boardId, UUID linkId) {
    requireOwnedBoard(ownerId, boardId);
    links.find(boardId, linkId).orElseThrow(() -> ApiException.notFound("Share link not found."));
    links.revoke(boardId, linkId, now());
  }

  /** Revokes every active link of the board. */
  @Transactional
  public void revokeAll(UUID ownerId, UUID boardId) {
    requireOwnedBoard(ownerId, boardId);
    links.revokeAll(boardId, now());
  }

  // ---- Viewer operations (sharing section 4) ----

  @Transactional
  public SharedBoard view(String token) {
    ResolvedLink link = resolve(token);
    BoardView board =
        queries.find(link.boardId(), link.ownerId()).orElseThrow(ShareLinkService::linkNotFound);
    return new SharedBoard(board.title(), board.revision(), board.updatedAt());
  }

  @Transactional
  public BoardService.DocumentSnapshot document(String token) {
    ResolvedLink link = resolve(token);
    StoredDocument document =
        documents.find(link.boardId(), link.ownerId()).orElseThrow(ShareLinkService::linkNotFound);
    return new BoardService.DocumentSnapshot(document.content(), document.revision());
  }

  /**
   * Checks that the board's <em>current</em> document references {@code assetId} in a known field
   * (sharing section 5).
   *
   * @return the board owner's ID, whose asset it must be
   */
  @Transactional
  public UUID assetOwner(String token, UUID assetId) {
    ResolvedLink link = resolve(token);
    StoredDocument document =
        documents.find(link.boardId(), link.ownerId()).orElseThrow(ShareLinkService::linkNotFound);
    if (!AssetReferences.collect(JSON.readTree(document.content())).contains(assetId)) {
      throw linkNotFound();
    }
    return link.ownerId();
  }

  /** Copy board (sharing section 6) for the signed-in {@code callerId}. */
  @Transactional
  public BoardView copy(String token, UUID callerId) {
    FixedWindowRateLimiter.Decision decision = copyLimiter.tryAcquire(callerId.toString());
    if (!decision.allowed()) {
      throw rateLimited(decision, "Too many board copies. Try again later.");
    }
    ResolvedLink link = resolve(token);
    BoardView source =
        queries.find(link.boardId(), link.ownerId()).orElseThrow(ShareLinkService::linkNotFound);
    StoredDocument document =
        documents.find(link.boardId(), link.ownerId()).orElseThrow(ShareLinkService::linkNotFound);
    return boards.copyBoard(
        link.ownerId(), document.content(), callerId, BoardService.copyTitle(source.title()));
  }

  /** The CC-2 {@code 429} problem for {@code decision}. */
  public static ApiException rateLimited(FixedWindowRateLimiter.Decision decision, String detail) {
    return new ApiException(
        ErrorCode.RATE_LIMITED,
        detail,
        Map.of(
            "limit", decision.limit(),
            "retryAfterSeconds", decision.retryAfterSeconds(),
            "resetsAt", decision.resetsAt().toString()));
  }

  private ResolvedLink resolve(String token) {
    if (!ShareTokens.isWellFormed(token)) {
      throw linkNotFound();
    }
    byte[] hash = ShareTokens.hash(token);
    Instant now = now();
    ResolvedLink link = links.resolve(hash, now).orElseThrow(ShareLinkService::linkNotFound);
    // The index lookup is by hash; the final comparison is constant-time (sharing section 7).
    if (!MessageDigest.isEqual(hash, link.tokenHash())) {
      throw linkNotFound();
    }
    links.touch(link.linkId(), now, now.minus(ACCESS_RECORD_INTERVAL));
    return link;
  }

  private void requireOwnedBoard(UUID ownerId, UUID boardId) {
    queries.find(boardId, ownerId).orElseThrow(ShareLinkService::boardNotFound);
  }

  private static ShareLinkView view(StoredLink link, Instant now) {
    ShareLinkView.Status status;
    if (link.revokedAt() != null) {
      status = ShareLinkView.Status.REVOKED;
    } else if (link.expiresAt() != null && !link.expiresAt().isAfter(now)) {
      status = ShareLinkView.Status.EXPIRED;
    } else {
      status = ShareLinkView.Status.ACTIVE;
    }
    return new ShareLinkView(
        link.id(),
        link.createdAt(),
        link.expiresAt(),
        link.revokedAt(),
        link.lastAccessedAt(),
        status);
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  /** One body for every unusable token, so responses do not reveal which case applies. */
  private static ApiException linkNotFound() {
    return ApiException.notFound("Not found.");
  }

  private static ApiException boardNotFound() {
    return ApiException.notFound("Board not found.");
  }
}
