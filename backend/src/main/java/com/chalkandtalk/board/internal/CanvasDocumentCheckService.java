package com.chalkandtalk.board.internal;

import com.chalkandtalk.board.api.CanvasDocumentCheck;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/** {@link CanvasDocumentCheck} backed by the save-time {@link CanvasDocumentValidator}. */
@Service
class CanvasDocumentCheckService implements CanvasDocumentCheck {

  private final CanvasDocumentValidator validator;

  CanvasDocumentCheckService(CanvasDocumentValidator validator) {
    this.validator = validator;
  }

  @Override
  public List<String> violations(JsonNode document, UUID boardId) {
    return validator.violations(document, boardId).stream()
        .map(violation ->
            (violation.field().isEmpty() ? "(document)" : violation.field())
                + " "
                + violation.message())
        .toList();
  }
}
