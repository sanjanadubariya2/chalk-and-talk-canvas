package com.chalkandtalk.board.api;

import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * The canvas document validation used on save (canvas schema section 5), for other modules that
 * build document content, for example AI proposals (AI contract section 7.3, rule 9): the JSON
 * Schema, then the invariants and the per-page element limit.
 */
public interface CanvasDocumentCheck {

  /**
   * @return the violations, each as {@code "<JSON Pointer> <message>"}; empty if {@code document}
   *     is a valid document of the board {@code boardId}
   */
  List<String> violations(JsonNode document, UUID boardId);
}
