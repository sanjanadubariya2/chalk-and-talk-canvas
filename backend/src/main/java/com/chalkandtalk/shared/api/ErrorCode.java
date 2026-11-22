package com.chalkandtalk.shared.api;

import org.springframework.http.HttpStatus;

/**
 * Stable machine-readable error codes returned in the {@code code} member of every problem response
 * that has one (API contract section 1). Clients branch on these, never on titles.
 *
 * <p>Each code has an explicit problem {@code type} slug under {@link ProblemTypes#BASE_URI}
 * (CR-A3-2). Slugs are part of the contract: they are listed, not derived from the code name.
 */
public enum ErrorCode {
  VALIDATION_FAILED(HttpStatus.BAD_REQUEST, "validation", "Validation failed"),
  UNAUTHENTICATED(HttpStatus.UNAUTHORIZED, "unauthenticated", "Authentication required"),
  /** Missing or mismatched CSRF token on a state-changing request (CR-A3-1). */
  CSRF_INVALID(HttpStatus.FORBIDDEN, "csrf-invalid", "Invalid CSRF token"),
  NOT_FOUND(HttpStatus.NOT_FOUND, "not-found", "Not found"),
  /** The HTTP method is not supported on this path (CR-A3-3). */
  METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "method-not-allowed", "Method not allowed"),
  CONFLICT(HttpStatus.CONFLICT, "conflict", "Conflict"),
  REVISION_MISMATCH(HttpStatus.PRECONDITION_FAILED, "revision-mismatch", "Revision mismatch"),
  PAYLOAD_TOO_LARGE(HttpStatus.CONTENT_TOO_LARGE, "payload-too-large", "Payload too large"),
  UNSUPPORTED_MEDIA_TYPE(
      HttpStatus.UNSUPPORTED_MEDIA_TYPE, "unsupported-media-type", "Unsupported media type"),
  /** A required precondition header, for example {@code If-Match}, is missing (CR-A3-3). */
  PRECONDITION_REQUIRED(
      HttpStatus.PRECONDITION_REQUIRED, "precondition-required", "Precondition required"),
  RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "rate-limited", "Too many requests"),
  FEATURE_DISABLED(HttpStatus.SERVICE_UNAVAILABLE, "feature-disabled", "Feature disabled"),
  INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "internal", "Internal server error");

  private final HttpStatus status;
  private final String typeSlug;
  private final String title;

  ErrorCode(HttpStatus status, String typeSlug, String title) {
    this.status = status;
    this.typeSlug = typeSlug;
    this.title = title;
  }

  /** Default HTTP status for this code. */
  public HttpStatus status() {
    return status;
  }

  /** Default human-readable title. */
  public String title() {
    return title;
  }

  /** Problem {@code type} URI, for example {@code https://chalkandtalk.app/problems/validation}. */
  public String typeUri() {
    return ProblemTypes.BASE_URI + typeSlug;
  }
}
