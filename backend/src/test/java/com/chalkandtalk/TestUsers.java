package com.chalkandtalk;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Registers users through the real API and returns their session, so integration tests exercise
 * Spring Session JDBC and the security chain end to end. Credentials are random per call.
 */
public final class TestUsers {

  private TestUsers() {}

  /** A logged-in test user. */
  public record Session(UUID userId, String email, String password, Cookie sessionCookie) {

    /** Adds the session cookie and a valid CSRF token in the X-XSRF-TOKEN header. */
    public MockHttpServletRequestBuilder apply(MockHttpServletRequestBuilder request) {
      return request.cookie(sessionCookie).with(csrf().asHeader());
    }
  }

  public static String randomEmail() {
    return "teacher-" + UUID.randomUUID() + "@example.test";
  }

  public static String randomPassword() {
    return "pw-" + UUID.randomUUID();
  }

  public static Session register(MockMvc mvc) throws Exception {
    String email = randomEmail();
    String password = randomPassword();
    MvcResult result =
        mvc.perform(
                post("/api/v1/auth/register")
                    .with(csrf().asHeader())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"email":"%s","password":"%s","displayName":"Test Teacher"}
                        """
                            .formatted(email, password)))
            .andExpect(status().isCreated())
            .andReturn();
    Cookie session = result.getResponse().getCookie("SESSION");
    assertThat(session).as("SESSION cookie").isNotNull();
    String id = JsonPath.read(result.getResponse().getContentAsString(), "$.id");
    return new Session(UUID.fromString(id), email, password, session);
  }
}
