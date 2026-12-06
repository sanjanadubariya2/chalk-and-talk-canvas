package com.chalkandtalk.board.internal;

import java.util.Map;

/**
 * One reason a canvas document was rejected: {@code field} is an RFC 6901 JSON Pointer into the
 * document ({@code ""} is the whole document) and {@code message} says what is wrong there.
 */
record DocumentViolation(String field, String message) {

  /** The {@code errors[]} entry of the problem response (API contract section 1). */
  Map<String, String> toProblemEntry() {
    return Map.of("field", field, "message", message);
  }

  /** Appends {@code token} to {@code pointer}, escaping {@code ~} and {@code /} (RFC 6901). */
  static String pointer(String pointer, Object token) {
    return pointer + "/" + token.toString().replace("~", "~0").replace("/", "~1");
  }
}
