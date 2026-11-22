package com.chalkandtalk.shared.api;

import org.slf4j.MDC;

/** Access to the per-request correlation ID assigned by the request ID filter. */
public final class RequestIds {

  /** HTTP header carrying the request ID, inbound (optional) and outbound (always). */
  public static final String HEADER = "X-Request-Id";

  /** MDC key under which the request ID is logged. */
  public static final String MDC_KEY = "requestId";

  private RequestIds() {}

  /** The current request ID, or {@code null} outside a request. */
  public static String current() {
    return MDC.get(MDC_KEY);
  }
}
