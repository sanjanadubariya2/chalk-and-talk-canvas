package com.chalkandtalk.identity.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.CsrfTestSupport;
import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import jakarta.servlet.http.Cookie;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@IntegrationTest
class AuthControllerTest {

  /** Each failing-login test uses its own client IPs so per-IP counters do not interfere. */
  private static final AtomicInteger NEXT_IP = new AtomicInteger(1);

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CsrfTokenRepository csrfTokenRepository;

  @Test
  void registerReturnsTheUserAndStartsASession() throws Exception {
    String email = TestUsers.randomEmail();
    MvcResult result =
        mvc.perform(
                post("/api/v1/auth/register")
                    .with(csrf().asHeader())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        registerJson(
                            "  " + email.toUpperCase() + " ", "a-long-password", "  Ms Ada  ")))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").isNotEmpty())
            .andExpect(jsonPath("$.email").value(email))
            .andExpect(jsonPath("$.displayName").value("Ms Ada"))
            .andExpect(jsonPath("$.role").value("TEACHER"))
            .andExpect(jsonPath("$.createdAt").isNotEmpty())
            .andExpect(jsonPath("$.password").doesNotExist())
            .andExpect(jsonPath("$.passwordHash").doesNotExist())
            .andExpect(cookie().httpOnly("SESSION", true))
            .andReturn();

    // Secure defaults to true; SESSION_COOKIE_SECURE=false is for plain-HTTP localhost only.
    assertThat(result.getResponse().getHeaders("Set-Cookie"))
        .anySatisfy(header ->
            assertThat(header)
                .startsWith("SESSION=")
                .contains("HttpOnly", "Secure", "SameSite=Lax"));

    Cookie session = result.getResponse().getCookie("SESSION");
    mvc.perform(get("/api/v1/auth/me").cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value(email));
  }

  @Test
  void passwordIsStoredAsArgon2id() throws Exception {
    Session user = TestUsers.register(mvc);
    String hash =
        jdbc.sql("SELECT password_hash FROM app_user WHERE id = :id")
            .param("id", user.userId())
            .query(String.class)
            .single();
    assertThat(hash).startsWith("{argon2}$argon2id$").doesNotContain(user.password());
  }

  @Test
  void duplicateEmailIsConflictRegardlessOfCase() throws Exception {
    Session existing = TestUsers.register(mvc);
    mvc.perform(
            post("/api/v1/auth/register")
                .with(csrf().asHeader())
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerJson(existing.email().toUpperCase(), "another-password", "X")))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONFLICT"));
  }

  @ParameterizedTest
  @CsvSource({
    "not-an-email, a-long-password, Name, email",
    "ok@example.test, short, Name, password",
    "ok@example.test, a-long-password, '   ', displayName"
  })
  void registerValidatesInput(String email, String password, String name, String field)
      throws Exception {
    mvc.perform(
            post("/api/v1/auth/register")
                .with(csrf().asHeader())
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerJson(email, password, name)))
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value(field));
  }

  @Test
  void passwordLongerThan128IsRejected() throws Exception {
    mvc.perform(
            post("/api/v1/auth/register")
                .with(csrf().asHeader())
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerJson(TestUsers.randomEmail(), "x".repeat(129), "Name")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("password"));
  }

  @Test
  void loginRotatesTheSessionId() throws Exception {
    Session user = TestUsers.register(mvc);
    Cookie before = user.sessionCookie();

    MvcResult login =
        mvc.perform(login(user.email(), user.password()).cookie(before))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(user.userId().toString()))
            .andReturn();
    Cookie after = login.getResponse().getCookie("SESSION");

    assertThat(after).isNotNull();
    assertThat(after.getValue()).isNotEqualTo(before.getValue());
    mvc.perform(get("/api/v1/auth/me").cookie(after)).andExpect(status().isOk());
    // The pre-login session ID no longer identifies a session (fixation protection).
    mvc.perform(get("/api/v1/auth/me").cookie(before)).andExpect(status().isUnauthorized());
  }

  @Test
  void loginRotatesTheCsrfToken() throws Exception {
    Session user = TestUsers.register(mvc);
    MvcResult login =
        mvc.perform(
                post("/api/v1/auth/login")
                    .with(CsrfTestSupport.realCsrf(csrfTokenRepository))
                    .cookie(new Cookie("XSRF-TOKEN", "pre-login-token"))
                    .header("X-XSRF-TOKEN", "pre-login-token")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(loginJson(user.email(), user.password())))
            .andExpect(status().isOk())
            .andReturn();
    assertThat(login.getResponse().getHeaders("Set-Cookie"))
        .anySatisfy(header ->
            assertThat(header)
                .startsWith("XSRF-TOKEN=")
                .doesNotStartWith("XSRF-TOKEN=pre-login-token")
                .doesNotStartWith("XSRF-TOKEN=;"));
  }

  @Test
  void wrongPasswordAndUnknownEmailGetTheSameGeneric401() throws Exception {
    Session user = TestUsers.register(mvc);
    RequestPostProcessor ip = uniqueIp();
    mvc.perform(login(user.email(), "wrong-password-123").with(ip))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"))
        .andExpect(jsonPath("$.detail").value(AuthController.LOGIN_FAILED));
    mvc.perform(login(TestUsers.randomEmail(), "wrong-password-123").with(ip))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.detail").value(AuthController.LOGIN_FAILED));
  }

  @Test
  void tenFailuresForOneEmailAreRateLimitedEvenWithTheRightPassword() throws Exception {
    Session user = TestUsers.register(mvc);
    for (int i = 0; i < 10; i++) {
      mvc.perform(login(user.email(), "wrong-password-123").with(uniqueIp()))
          .andExpect(status().isUnauthorized());
    }
    mvc.perform(login(user.email(), user.password()).with(uniqueIp()))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
  }

  @Test
  void tenFailuresFromOneIpAreRateLimited() throws Exception {
    Session user = TestUsers.register(mvc);
    RequestPostProcessor ip = uniqueIp();
    for (int i = 0; i < 10; i++) {
      mvc.perform(login(TestUsers.randomEmail(), "wrong-password-123").with(ip))
          .andExpect(status().isUnauthorized());
    }
    mvc.perform(login(user.email(), user.password()).with(ip))
        .andExpect(status().isTooManyRequests());
  }

  @Test
  void forwardedForIsIgnoredByDefault() throws Exception {
    // No trusted proxies are configured, so a client cannot dodge the per-IP limit by sending a
    // different X-Forwarded-For with each attempt.
    Session user = TestUsers.register(mvc);
    RequestPostProcessor ip = uniqueIp();
    for (int i = 0; i < 10; i++) {
      mvc.perform(
              login(TestUsers.randomEmail(), "wrong-password-123")
                  .with(ip)
                  .header("X-Forwarded-For", "203.0.113." + (i + 1)))
          .andExpect(status().isUnauthorized());
    }
    mvc.perform(
            login(user.email(), user.password()).with(ip).header("X-Forwarded-For", "203.0.113.99"))
        .andExpect(status().isTooManyRequests());
  }

  @Test
  void registrationIsLimitedPerClientIpAndEveryAttemptCounts() throws Exception {
    // API section 3: 50 attempts per hour per client IP by default; 409s and 400s count too.
    RequestPostProcessor ip = uniqueIp();
    String email = TestUsers.randomEmail();
    mvc.perform(register(email).with(ip)).andExpect(status().isCreated());
    for (int i = 0; i < 44; i++) {
      mvc.perform(register(email).with(ip)).andExpect(status().isConflict());
    }
    for (int i = 0; i < 5; i++) {
      mvc.perform(
              post("/api/v1/auth/register")
                  .with(ip)
                  .with(csrf().asHeader())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(registerJson("not-an-email", "short", "")))
          .andExpect(status().isBadRequest());
    }

    mvc.perform(register(TestUsers.randomEmail()).with(ip))
        .andExpect(status().isTooManyRequests())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
        .andExpect(jsonPath("$.limit").value(50))
        .andExpect(jsonPath("$.retryAfterSeconds").isNumber())
        .andExpect(jsonPath("$.resetsAt").isString())
        .andExpect(header().exists("Retry-After"));

    // Another client IP is counted separately.
    mvc.perform(register(TestUsers.randomEmail()).with(uniqueIp())).andExpect(status().isCreated());
  }

  @Test
  void meWithoutSessionIs401() throws Exception {
    mvc.perform(get("/api/v1/auth/me"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
  }

  @Test
  void logoutInvalidatesTheSession() throws Exception {
    Session user = TestUsers.register(mvc);
    mvc.perform(user.apply(post("/api/v1/auth/logout"))).andExpect(status().isNoContent());
    mvc.perform(get("/api/v1/auth/me").cookie(user.sessionCookie()))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void logoutWithoutCsrfTokenIsRejected() throws Exception {
    Session user = TestUsers.register(mvc);
    mvc.perform(post("/api/v1/auth/logout").cookie(user.sessionCookie()))
        .andExpect(status().isForbidden());
  }

  @Test
  void csrfEndpointPrimesTheCookieAndTheRealCookieHeaderFlowWorks() throws Exception {
    MvcResult primed =
        mvc.perform(get("/api/v1/auth/csrf").with(CsrfTestSupport.realCsrf(csrfTokenRepository)))
            .andExpect(status().isNoContent())
            .andExpect(cookie().exists("XSRF-TOKEN"))
            .andExpect(cookie().httpOnly("XSRF-TOKEN", false))
            .andReturn();
    Cookie xsrf = primed.getResponse().getCookie("XSRF-TOKEN");

    mvc.perform(
            post("/api/v1/auth/register")
                .with(CsrfTestSupport.realCsrf(csrfTokenRepository))
                .cookie(xsrf)
                .header("X-XSRF-TOKEN", xsrf.getValue())
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerJson(TestUsers.randomEmail(), "a-long-password", "Real Flow")))
        .andExpect(status().isCreated());
  }

  private static MockHttpServletRequestBuilder login(String email, String password) {
    return post("/api/v1/auth/login")
        .with(csrf().asHeader())
        .contentType(MediaType.APPLICATION_JSON)
        .content(loginJson(email, password));
  }

  private static RequestPostProcessor uniqueIp() {
    String ip = "10.77." + (NEXT_IP.get() / 250) + "." + (NEXT_IP.getAndIncrement() % 250 + 1);
    return request -> {
      request.setRemoteAddr(ip);
      return request;
    };
  }

  private static MockHttpServletRequestBuilder register(String email) {
    return post("/api/v1/auth/register")
        .with(csrf().asHeader())
        .contentType(MediaType.APPLICATION_JSON)
        .content(registerJson(email, "a-long-password", "Ms Ada"));
  }

  private static String registerJson(String email, String password, String displayName) {
    return """
    {"email":"%s","password":"%s","displayName":"%s"}
    """
        .formatted(email, password, displayName);
  }

  private static String loginJson(String email, String password) {
    return """
    {"email":"%s","password":"%s"}
    """
        .formatted(email, password);
  }
}
