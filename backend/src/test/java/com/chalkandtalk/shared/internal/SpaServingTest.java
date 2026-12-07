package com.chalkandtalk.shared.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The single-image deployment: the backend serves a built web app from {@code
 * chalkandtalk.spa.root} (system architecture, "Single-image deployment").
 */
@IntegrationTest
class SpaServingTest {

  static final String INDEX = "<!doctype html><title>Chalk-and-Talk test build</title>";
  static final String SCRIPT = "console.log('hashed bundle');";
  static final Path ROOT = webApp();

  @DynamicPropertySource
  static void webAppRoot(DynamicPropertyRegistry registry) {
    registry.add("chalkandtalk.spa.root", ROOT::toString);
  }

  @Autowired MockMvc mvc;

  @ParameterizedTest
  @ValueSource(strings = {"/", "/boards", "/boards/0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01", "/s/tok"})
  void appRoutesFallBackToIndexHtmlAnonymouslyAndAreNeverCached(String path) throws Exception {
    securityHeaders(mvc.perform(get(path)))
        .andExpect(status().isOk())
        .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML))
        .andExpect(content().string(INDEX))
        .andExpect(header().string("Cache-Control", "no-store"));
  }

  @Test
  void hashedAssetsAreCachedForAYear() throws Exception {
    securityHeaders(mvc.perform(get("/assets/index-Abc123.js")))
        .andExpect(status().isOk())
        .andExpect(content().string(SCRIPT))
        .andExpect(header().string("Cache-Control", "max-age=31536000, public, immutable"));
  }

  @Test
  void otherRootFilesAreServedUncached() throws Exception {
    mvc.perform(get("/favicon.svg"))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"/assets/missing.js", "/assets/no-extension", "/missing.png", "/boards/x.json"})
  void missingFilesAre404NotIndexHtml(String path) throws Exception {
    mvc.perform(get(path))
        .andExpect(status().isNotFound())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
  }

  @Test
  void unknownApiPathsStay404ProblemJsonAndNeverGetTheWebApp() throws Exception {
    Session user = TestUsers.register(mvc);
    for (String path : new String[] {"/api/v1/does-not-exist", "/api", "/actuator/nothing"}) {
      String body =
          mvc.perform(get(path).cookie(user.sessionCookie()))
              .andExpect(status().isNotFound())
              .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
              .andExpect(jsonPath("$.code").value("NOT_FOUND"))
              .andReturn()
              .getResponse()
              .getContentAsString();
      assertThat(body).as(path).doesNotContain("doctype");
    }
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"/api/v1/does-not-exist", "/api/v1/boards", "/actuator/env", "/v3/api-docs"})
  void serverPathsAreNotOnTheAnonymousAllowList(String path) throws Exception {
    mvc.perform(get(path))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
  }

  @Test
  void onlyGetIsAllowedAnonymously() throws Exception {
    mvc.perform(post("/boards").with(csrf().asHeader())).andExpect(status().isUnauthorized());
  }

  @Test
  void apiResponsesDoNotCarryTheWebAppPolicy() throws Exception {
    mvc.perform(get("/api/v1/system/capabilities"))
        .andExpect(status().isOk())
        .andExpect(header().doesNotExist("Content-Security-Policy"))
        .andExpect(header().string("Referrer-Policy", "no-referrer"));
  }

  private static ResultActions securityHeaders(ResultActions result) throws Exception {
    return result
        .andExpect(
            header()
                .string(
                    "Content-Security-Policy",
                    org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("default-src 'self'"),
                        org.hamcrest.Matchers.containsString("frame-ancestors 'none'"),
                        org.hamcrest.Matchers.containsString("object-src 'none'"))))
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andExpect(header().string("X-Frame-Options", "DENY"))
        .andExpect(header().string("Referrer-Policy", "no-referrer"));
  }

  private static Path webApp() {
    try {
      Path root = Files.createTempDirectory("chalkandtalk-spa-test");
      Files.writeString(root.resolve("index.html"), INDEX);
      Files.writeString(root.resolve("favicon.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
      Files.createDirectories(root.resolve("assets"));
      Files.writeString(root.resolve("assets/index-Abc123.js"), SCRIPT);
      return root;
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
