package com.chalkandtalk.shared.api;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Which requests belong to the web app when this backend serves it: everything outside {@code
 * /api/**}, {@code /actuator/**} and {@code /v3/**} (system architecture, "Single-image
 * deployment"). Shared by the security allow-list and the web-app resource handling, so the two
 * cannot drift apart.
 */
public final class SpaPaths {

  private static final String[] SERVER_PREFIXES = {"/api", "/actuator", "/v3"};

  private SpaPaths() {}

  /** Whether {@code path} (without the context path) is a web-app path. */
  public static boolean isWebAppPath(String path) {
    for (String prefix : SERVER_PREFIXES) {
      if (path.equals(prefix) || path.startsWith(prefix + "/")) {
        return false;
      }
    }
    return true;
  }

  /** As {@link #isWebAppPath(String)}, for a request. */
  public static boolean isWebAppRequest(HttpServletRequest request) {
    return isWebAppPath(request.getRequestURI().substring(request.getContextPath().length()));
  }
}
