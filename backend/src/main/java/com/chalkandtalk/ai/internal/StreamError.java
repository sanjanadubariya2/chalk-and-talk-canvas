package com.chalkandtalk.ai.internal;

/**
 * The stream {@code error} event codes and their fixed user-facing messages (AI contract section
 * 10.2). Provider text is never sent to the client.
 */
enum StreamError {
  AI_PROVIDER_UNAVAILABLE(
      true, "The AI service is not responding right now. Please try again in a minute."),
  /** {@code AI_PROVIDER_UNAVAILABLE} for a configuration error: same code, different message. */
  AI_PROVIDER_MISCONFIGURED(
      false, "The AI assistant is not working right now. Please tell your administrator."),
  AI_TIMEOUT(true, "The answer took too long. Try a shorter or simpler request."),
  AI_CONTENT_BLOCKED(false, "The assistant can't help with this request. Try rephrasing it."),
  AI_OUTPUT_INVALID(true, "The assistant's answer couldn't be used. Please try again."),
  INTERNAL_ERROR(true, "Something went wrong. Please try again.");

  private final boolean retryable;
  private final String message;

  StreamError(boolean retryable, String message) {
    this.retryable = retryable;
    this.message = message;
  }

  /** The wire code. */
  String code() {
    return this == AI_PROVIDER_MISCONFIGURED ? AI_PROVIDER_UNAVAILABLE.name() : name();
  }

  boolean retryable() {
    return retryable;
  }

  String message() {
    return message;
  }

  /** The wire code for a stored error name; unknown names are {@code INTERNAL_ERROR}. */
  static String codeFor(String stored) {
    for (StreamError error : values()) {
      if (error.name().equals(stored)) {
        return error.code();
      }
    }
    return INTERNAL_ERROR.name();
  }

  /** The message for a stored error code; unknown codes get the generic message. */
  static String messageFor(String code) {
    if (code != null) {
      for (StreamError error : values()) {
        if (error.name().equals(code)) {
          return error.message;
        }
      }
    }
    return INTERNAL_ERROR.message;
  }
}
