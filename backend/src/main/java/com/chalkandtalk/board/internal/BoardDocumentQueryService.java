package com.chalkandtalk.board.internal;

import com.chalkandtalk.board.api.BoardDocumentQuery;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** {@link BoardDocumentQuery} backed by {@code board_document}. */
@Service
class BoardDocumentQueryService implements BoardDocumentQuery {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final BoardDocumentStore documents;
  private final BoardRepository boards;

  BoardDocumentQueryService(BoardDocumentStore documents, BoardRepository boards) {
    this.documents = documents;
    this.boards = boards;
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<CurrentDocument> findCurrent(UUID boardId, UUID ownerId) {
    return documents
        .find(boardId, ownerId)
        .flatMap(stored ->
            boards
                .findByIdAndOwnerIdAndDeletedAtIsNull(boardId, ownerId)
                .map(board ->
                    new CurrentDocument(
                        JSON.readTree(stored.content()), stored.revision(), board.getTitle())));
  }
}
