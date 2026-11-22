package com.chalkandtalk.shared.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Pins the explicit problem {@code type} slug of every stable code (CR-A3-2). A change here is a
 * contract change and must match API contract section 1.
 */
class ErrorCodeTest {

  private static final Map<ErrorCode, String> CONTRACT_SLUGS =
      Map.ofEntries(
          Map.entry(ErrorCode.VALIDATION_FAILED, "validation"),
          Map.entry(ErrorCode.UNAUTHENTICATED, "unauthenticated"),
          Map.entry(ErrorCode.CSRF_INVALID, "csrf-invalid"),
          Map.entry(ErrorCode.NOT_FOUND, "not-found"),
          Map.entry(ErrorCode.METHOD_NOT_ALLOWED, "method-not-allowed"),
          Map.entry(ErrorCode.CONFLICT, "conflict"),
          Map.entry(ErrorCode.REVISION_MISMATCH, "revision-mismatch"),
          Map.entry(ErrorCode.PAYLOAD_TOO_LARGE, "payload-too-large"),
          Map.entry(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "unsupported-media-type"),
          Map.entry(ErrorCode.PRECONDITION_REQUIRED, "precondition-required"),
          Map.entry(ErrorCode.RATE_LIMITED, "rate-limited"),
          Map.entry(ErrorCode.FEATURE_DISABLED, "feature-disabled"),
          Map.entry(ErrorCode.INTERNAL_ERROR, "internal"));

  @Test
  void everyCodeHasItsExplicitContractSlug() {
    Map<ErrorCode, String> actual =
        Arrays.stream(ErrorCode.values())
            .collect(
                Collectors.toMap(
                    code -> code,
                    code -> code.typeUri().substring(ProblemTypes.BASE_URI.length())));
    assertThat(actual).isEqualTo(CONTRACT_SLUGS);
  }

  @Test
  void crA33CodesHaveTheirContractStatuses() {
    assertThat(ErrorCode.METHOD_NOT_ALLOWED.status().value()).isEqualTo(405);
    assertThat(ErrorCode.PRECONDITION_REQUIRED.status().value()).isEqualTo(428);
  }

  @Test
  void csrfInvalidIsForbidden() {
    assertThat(ErrorCode.CSRF_INVALID.status().value()).isEqualTo(403);
    assertThat(ErrorCode.CSRF_INVALID.typeUri())
        .isEqualTo("https://chalkandtalk.app/problems/csrf-invalid");
  }
}
