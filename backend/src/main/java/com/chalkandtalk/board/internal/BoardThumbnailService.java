package com.chalkandtalk.board.internal;

import com.chalkandtalk.asset.api.ThumbnailAssets;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.ProblemTypes;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * Board thumbnails (A3-T8, API contract section 4 "Thumbnails"). The client renders the thumbnail
 * and uploads it with the revision it was rendered from; the server stores it as an image asset of
 * the owner and never renders documents itself.
 *
 * <p>The board row is locked first ({@code FOR UPDATE}), so concurrent uploads for one board are
 * serialised and the revision check and the swap are atomic. The previous thumbnail asset is
 * soft-deleted in the same transaction. The thumbnail columns are written with plain SQL and are
 * not mapped on the {@link Board} entity, so entity updates (rename, delete) never overwrite them,
 * and setting a thumbnail does not change the board's {@code updatedAt} or version.
 */
@Service
public class BoardThumbnailService {

  private final JdbcClient jdbc;
  private final ThumbnailAssets thumbnails;
  private final BoardService boards;

  BoardThumbnailService(JdbcClient jdbc, ThumbnailAssets thumbnails, BoardService boards) {
    this.jdbc = jdbc;
    this.thumbnails = thumbnails;
    this.boards = boards;
  }

  private record LockedBoard(UUID thumbnailAssetId, Long thumbnailRevision, long revision) {}

  /**
   * Stores {@code file} as the board's thumbnail, rendered from board revision {@code revision}.
   *
   * @throws ApiException {@code 404} for a board the caller does not own, {@code 400} for a
   *     revision the board has not reached, {@code 409 STALE_THUMBNAIL} for a revision older than
   *     the stored thumbnail's, {@code 413}/{@code 415} for a file outside the thumbnail limits
   */
  @Transactional
  public BoardView put(UUID ownerId, UUID boardId, long revision, MultipartFile file) {
    LockedBoard board = lock(ownerId, boardId);
    if (revision > board.revision()) {
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          "revision " + revision + " is newer than the board's current revision.",
          Map.of(
              ProblemTypes.ERRORS,
              List.of(
                  Map.of(
                      "field",
                      "revision",
                      "message",
                      "must not be greater than the board's current revision"))));
    }
    if (board.thumbnailRevision() != null && revision < board.thumbnailRevision()) {
      throw new ApiException(
          ErrorCode.CONFLICT,
          "A thumbnail of a newer revision (" + board.thumbnailRevision() + ") is already stored.",
          Map.of("reason", "STALE_THUMBNAIL"));
    }
    UUID assetId = thumbnails.store(ownerId, file);
    jdbc.sql(
            """
            UPDATE board SET thumbnail_asset_id = :assetId, thumbnail_revision = :revision
             WHERE id = :boardId
            """)
        .param("assetId", assetId)
        .param("revision", revision)
        .param("boardId", boardId)
        .update();
    discardPrevious(ownerId, board.thumbnailAssetId(), assetId);
    return boards.get(ownerId, boardId);
  }

  /** Removes the board's thumbnail, if any. Idempotent. */
  @Transactional
  public void delete(UUID ownerId, UUID boardId) {
    LockedBoard board = lock(ownerId, boardId);
    if (board.thumbnailAssetId() == null && board.thumbnailRevision() == null) {
      return;
    }
    jdbc.sql(
            "UPDATE board SET thumbnail_asset_id = NULL, thumbnail_revision = NULL"
                + " WHERE id = :boardId")
        .param("boardId", boardId)
        .update();
    discardPrevious(ownerId, board.thumbnailAssetId(), null);
  }

  private void discardPrevious(UUID ownerId, UUID previous, UUID current) {
    if (previous != null && !Objects.equals(previous, current)) {
      thumbnails.discard(ownerId, previous);
    }
  }

  private LockedBoard lock(UUID ownerId, UUID boardId) {
    return jdbc.sql(
            """
            SELECT b.thumbnail_asset_id, b.thumbnail_revision, d.revision
              FROM board b JOIN board_document d ON d.board_id = b.id
             WHERE b.id = :boardId AND b.owner_id = :ownerId AND b.deleted_at IS NULL
               FOR UPDATE OF b
            """)
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query((rs, row) ->
            new LockedBoard(
                rs.getObject("thumbnail_asset_id", UUID.class),
                rs.getObject("thumbnail_revision", Long.class),
                rs.getLong("revision")))
        .optional()
        .orElseThrow(() -> ApiException.notFound("Board not found."));
  }
}
