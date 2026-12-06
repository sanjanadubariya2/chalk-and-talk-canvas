package com.chalkandtalk.board.internal;

import com.chalkandtalk.board.api.BoardLinking;
import com.chalkandtalk.board.api.BoardResponse;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** {@link BoardLinking} on top of {@link BoardService}. */
@Service
class BoardLinkingService implements BoardLinking {

  private final BoardService boards;
  private final JdbcClient jdbc;

  BoardLinkingService(BoardService boards, JdbcClient jdbc) {
    this.boards = boards;
    this.jdbc = jdbc;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public BoardResponse create(UUID ownerId, String title) {
    return BoardResponses.of(boards.create(ownerId, title));
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean lockIfOwned(UUID ownerId, UUID boardId) {
    return jdbc.sql(
            """
            SELECT id FROM board
             WHERE id = :boardId AND owner_id = :ownerId AND deleted_at IS NULL
               FOR SHARE
            """)
        .param("boardId", boardId)
        .param("ownerId", ownerId)
        .query(UUID.class)
        .optional()
        .isPresent();
  }
}
