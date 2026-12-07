package com.chalkandtalk.curriculum.internal;

import com.chalkandtalk.board.api.BoardDeleted;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Unlinks lessons from a board when it is soft-deleted (module-boundaries section 4). It runs
 * synchronously inside the delete's transaction, so a lesson never points at a deleted board. A
 * later hard delete of the board row is covered by {@code ON DELETE SET NULL}.
 */
@Component
class BoardDeletedListener {

  private final CurriculumService curriculum;

  BoardDeletedListener(CurriculumService curriculum) {
    this.curriculum = curriculum;
  }

  @EventListener
  void on(BoardDeleted event) {
    curriculum.onBoardDeleted(event.boardId());
  }
}
