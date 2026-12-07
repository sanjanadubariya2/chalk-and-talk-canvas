package com.chalkandtalk.e2e;

import java.io.IOException;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * A cookie-keeping HTTP client for the E2E backend that sends the CSRF header like the SPA does
 * ({@code XSRF-TOKEN} cookie echoed as {@code X-XSRF-TOKEN}).
 */
final class E2eHttp {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final String base;
  private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
  private final HttpClient http;

  E2eHttp(String base) {
    this.base = base;
    this.http =
        HttpClient.newBuilder()
            .cookieHandler(cookies)
            .connectTimeout(Duration.ofSeconds(10))
            .build();
  }

  JsonNode call(String method, String path, Object body, int expected, String... headers)
      throws IOException, InterruptedException {
    HttpResponse<String> response = send(method, path, body, headers);
    if (response.statusCode() != expected) {
      throw new IllegalStateException(
          "E2E: "
              + method
              + " "
              + path
              + " returned "
              + response.statusCode()
              + " (expected "
              + expected
              + "): "
              + response.body());
    }
    return response.body().isEmpty() ? JSON.createObjectNode() : JSON.readTree(response.body());
  }

  HttpResponse<String> raw(String method, String path) throws IOException, InterruptedException {
    HttpResponse<String> response = send(method, path, null);
    if (response.statusCode() != 200) {
      throw new IllegalStateException(
          "E2E: " + method + " " + path + " returned " + response.statusCode());
    }
    return response;
  }

  HttpResponse<String> send(String method, String path, Object body, String... headers)
      throws IOException, InterruptedException {
    HttpRequest.Builder request =
        HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(30));
    if (body != null) {
      request.header("Content-Type", "application/json");
      request.method(method, HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)));
    } else {
      request.method(method, HttpRequest.BodyPublishers.noBody());
    }
    String csrf = csrfToken();
    if (csrf != null) {
      request.header("X-XSRF-TOKEN", csrf);
    }
    for (int i = 0; i + 1 < headers.length; i += 2) {
      request.header(headers[i], headers[i + 1]);
    }
    return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  private String csrfToken() {
    return cookies.getCookieStore().getCookies().stream()
        .filter(cookie -> cookie.getName().equals("XSRF-TOKEN"))
        .map(HttpCookie::getValue)
        .reduce((first, second) -> second)
        .orElse(null);
  }
}
