package com.chalkandtalk.shared.internal;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code chalkandtalk.spa.*}: the built web app served by this backend in the single-image
 * deployment (system architecture, "Single-image deployment").
 *
 * @param root the directory holding {@code index.html} and {@code assets/}; empty means the web app
 *     is not served (development: Vite serves it)
 * @param contentSecurityPolicy the {@code Content-Security-Policy} of web-app responses
 */
@ConfigurationProperties(prefix = "chalkandtalk.spa")
public record SpaProperties(String root, String contentSecurityPolicy) {

  /** Whether the web app is served by this backend. */
  public boolean enabled() {
    return root != null && !root.isBlank();
  }
}
