package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.chalkandtalk.shared.api.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;

class IfMatchParsingTest {

  @Test
  void parsesStrongAndWeakRevisionTags() {
    assertThat(BoardDocumentController.parseIfMatch("\"12\"")).isEqualTo(12);
    assertThat(BoardDocumentController.parseIfMatch(" W/\"3\" ")).isEqualTo(3);
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "   "})
  void missingIsPreconditionRequired(String value) {
    ApiException ex =
        catchThrowableOfType(ApiException.class, () -> BoardDocumentController.parseIfMatch(value));
    assertThat(ex.status()).isEqualTo(HttpStatus.PRECONDITION_REQUIRED);
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"*", "12", "\"abc\"", "\"1\", \"2\"", "\"-1\"", "\"99999999999999999999\""})
  void malformedIsBadRequest(String value) {
    ApiException ex =
        catchThrowableOfType(ApiException.class, () -> BoardDocumentController.parseIfMatch(value));
    assertThat(ex.status()).isEqualTo(HttpStatus.BAD_REQUEST);
  }
}
