package com.chalkandtalk.identity.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.CsrfTestSupport;
import com.chalkandtalk.IntegrationTest;
import jakarta.servlet.http.Cookie;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@IntegrationTest
class SecurityBaselineTest {

  @Autowired MockMvc mvc;
  @Autowired CsrfTokenRepository csrfTokenRepository;

  @Test
  void allowListIsExactlyTheContractPublicEndpoints() {
    assertThat(SecurityConfiguration.PUBLIC_GET_PATHS)
        .containsExactlyInAnyOrder(
            "/actuator/health",
            "/actuator/info",
            "/api/v1/system/capabilities",
            "/api/v1/auth/csrf",
            "/api/v1/shared/**"); // view links, sharing section 4
    assertThat(SecurityConfiguration.PUBLIC_POST_PATHS)
        .containsExactlyInAnyOrder("/api/v1/auth/register", "/api/v1/auth/login");
  }

  @ParameterizedTest
  @ValueSource(strings = {"/actuator/health", "/actuator/info", "/api/v1/system/capabilities"})
  void publicPathsAreReachableAnonymously(String path) throws Exception {
    mvc.perform(get(path)).andExpect(status().isOk());
  }

  @Test
  void publicPostPathsStillRequireCsrf() throws Exception {
    mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void healthReportsOnlyTheStatusAnonymously() throws Exception {
    mvc.perform(get("/actuator/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("UP"))
        .andExpect(jsonPath("$.components").doesNotExist());
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "/api/v1/boards",
        "/api/v1/auth/me",
        "/api/v1/does-not-exist",
        "/actuator/env",
        "/actuator/metrics",
        "/v3/api-docs",
        "/"
      })
  void everyOtherPathReturnsProblemJson401(String path) throws Exception {
    mvc.perform(get(path).header("X-Request-Id", "sec-test-1"))
        .andExpect(status().isUnauthorized())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(401))
        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"))
        .andExpect(jsonPath("$.type").value("https://chalkandtalk.app/problems/unauthenticated"))
        .andExpect(jsonPath("$.instance").value(path))
        .andExpect(jsonPath("$.requestId").value("sec-test-1"));
  }

  static Stream<MockHttpServletRequestBuilder> stateChangingRequests() {
    return Stream.of(
        post("/api/v1/boards"),
        put("/api/v1/boards/x/document"),
        patch("/api/v1/boards/x"),
        delete("/api/v1/boards/x"),
        // A public path does not exempt a state-changing request from CSRF.
        post("/api/v1/system/capabilities"));
  }

  @ParameterizedTest
  @MethodSource("stateChangingRequests")
  void stateChangingRequestWithoutCsrfTokenIsRejected(MockHttpServletRequestBuilder request)
      throws Exception {
    mvc.perform(request)
        .andExpect(status().isForbidden())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(403))
        .andExpect(jsonPath("$.code").value("CSRF_INVALID"))
        .andExpect(jsonPath("$.type").value("https://chalkandtalk.app/problems/csrf-invalid"));
  }

  @Test
  void stateChangingRequestWithMismatchedCsrfTokenIsRejected() throws Exception {
    mvc.perform(
            post("/api/v1/boards")
                .with(CsrfTestSupport.realCsrf(csrfTokenRepository))
                .cookie(new Cookie("XSRF-TOKEN", "token-in-cookie"))
                .header("X-XSRF-TOKEN", "a-different-token"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("CSRF_INVALID"));
  }

  @Test
  void matchingCsrfCookieAndHeaderPassCsrfAndThenRequireAuthentication() throws Exception {
    // Proves the XSRF-TOKEN cookie / X-XSRF-TOKEN header pair is what the CSRF filter checks.
    mvc.perform(
            post("/api/v1/boards")
                .with(CsrfTestSupport.realCsrf(csrfTokenRepository))
                .cookie(new Cookie("XSRF-TOKEN", "same-token"))
                .header("X-XSRF-TOKEN", "same-token"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
  }

  @Test
  void noHttpBasicChallenge() throws Exception {
    mvc.perform(get("/api/v1/boards"))
        .andExpect(status().isUnauthorized())
        .andExpect(
            result -> assertThat(result.getResponse().getHeader("WWW-Authenticate")).isNull());
  }
}
