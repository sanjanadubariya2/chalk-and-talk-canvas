package com.chalkandtalk.shared.api;

/** Constants shared by every RFC 9457 problem response. */
public final class ProblemTypes {

  /** Base of every problem {@code type} URI. */
  public static final String BASE_URI = "https://chalkandtalk.app/problems/";

  /** Extension member holding the stable {@link ErrorCode}. */
  public static final String CODE = "code";

  /** Extension member holding the request ID of the failed request. */
  public static final String REQUEST_ID = "requestId";

  /** Extension member holding field-level validation errors. */
  public static final String ERRORS = "errors";

  private ProblemTypes() {}
}
