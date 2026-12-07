package com.chalkandtalk;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * With {@code TRUSTED_PROXIES} set, per-IP limits key on the client named in {@code
 * X-Forwarded-For}, but only for requests arriving from a trusted proxy. The default mode (header
 * ignored) is covered by {@code AuthControllerTest} and {@code SharingTest}.
 */
@IntegrationTest
@DirtiesContext // a context of its own; close it (and its database) once done, to save resources
@TestPropertySource(properties = "chalkandtalk.http.trusted-proxies=192.0.2.10, 198.51.100.0/24")
class TrustedProxiesTest {

  private static final String PROXY = "192.0.2.10";

  @Autowired MockMvc mvc;

  @Test
  void loginLimitsTheForwardedClientNotTheProxy() throws Exception {
    for (int i = 0; i < 10; i++) {
      mvc.perform(failedLogin().with(peer(PROXY)).header("X-Forwarded-For", "203.0.113.5"))
          .andExpect(status().isUnauthorized());
    }
    mvc.perform(failedLogin().with(peer(PROXY)).header("X-Forwarded-For", "203.0.113.5"))
        .andExpect(status().isTooManyRequests());
    // Another client behind the same proxy is unaffected.
    mvc.perform(failedLogin().with(peer("198.51.100.20")).header("X-Forwarded-For", "203.0.113.6"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void anUntrustedPeerCannotChooseItsAddress() throws Exception {
    String attacker = "203.0.113.200";
    for (int i = 0; i < 10; i++) {
      mvc.perform(
              failedLogin().with(peer(attacker)).header("X-Forwarded-For", "198.51.100." + (i + 1)))
          .andExpect(status().isUnauthorized());
    }
    mvc.perform(failedLogin().with(peer(attacker)).header("X-Forwarded-For", "198.51.100.99"))
        .andExpect(status().isTooManyRequests());
  }

  @Test
  void sharedViewerLimitUsesTheForwardedClient() throws Exception {
    // Unknown tokens count towards the viewer limit too, so no board is needed.
    String path = "/api/v1/shared/" + "a".repeat(43);
    for (int i = 0; i < 120; i++) {
      mvc.perform(get(path).with(peer(PROXY)).header("X-Forwarded-For", "203.0.113.50"))
          .andExpect(status().isNotFound());
    }
    mvc.perform(get(path).with(peer(PROXY)).header("X-Forwarded-For", "203.0.113.50"))
        .andExpect(status().isTooManyRequests());
    mvc.perform(get(path).with(peer(PROXY)).header("X-Forwarded-For", "203.0.113.51"))
        .andExpect(status().isNotFound());
  }

  private static MockHttpServletRequestBuilder failedLogin() {
    return post("/api/v1/auth/login")
        .with(csrf().asHeader())
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            """
            {"email":"%s","password":"wrong-password-123"}
            """
                .formatted("nobody-" + UUID.randomUUID() + "@example.test"));
  }

  private static org.springframework.test.web.servlet.request.RequestPostProcessor peer(
      String address) {
    return request -> {
      request.setRemoteAddr(address);
      return request;
    };
  }
}
