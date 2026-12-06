package com.chalkandtalk.shared.api;

import java.util.regex.Pattern;

/** Request paths that are safe to log or echo (sharing section 7). */
public final class RequestPaths {

  /** The segment after {@code /shared/} is a share-link token, which is a bearer secret. */
  private static final Pattern SHARE_TOKEN = Pattern.compile("(/shared/)[^/?#]+");

  /** Stands in for a token; valid in a URI, so it can also be a problem's {@code instance}. */
  public static final String REDACTED = "redacted";

  private RequestPaths() {}

  /** {@code path} with every share-link token replaced by {@link #REDACTED}. */
  public static String redact(String path) {
    return path == null ? null : SHARE_TOKEN.matcher(path).replaceAll("$1" + REDACTED);
  }
}
