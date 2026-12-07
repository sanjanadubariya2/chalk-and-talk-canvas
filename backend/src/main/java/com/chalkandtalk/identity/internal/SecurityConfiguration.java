package com.chalkandtalk.identity.internal;

import com.chalkandtalk.shared.api.SpaPaths;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * Security configuration (ADR-006, architecture section 6, tasks A3-T1 and A3-T2).
 *
 * <ul>
 *   <li>Authentication is a server-side session (Spring Session JDBC, {@code SESSION} cookie),
 *       started by the JSON login and register endpoints through {@link SessionAuthenticator}.
 *   <li>CSRF uses {@link CookieCsrfTokenRepository}: an {@code XSRF-TOKEN} cookie readable by the
 *       SPA and an {@code X-XSRF-TOKEN} request header. It applies to every state-changing request,
 *       including login and register.
 *   <li>Only {@link #PUBLIC_GET_PATHS} and {@link #PUBLIC_POST_PATHS} are reachable anonymously,
 *       plus two conditional sets: GETs of the web app ({@link SpaPaths}) when this backend serves
 *       it ({@code chalkandtalk.spa.root} set), and GETs of {@code health} and {@code prometheus}
 *       on the separate management port when one is configured ({@code MANAGEMENT_PORT}, which the
 *       deployment does not publish). Everything else requires authentication.
 *   <li>Authentication and access-denied failures are delegated to the MVC exception resolvers, so
 *       they are rendered as {@code application/problem+json} by the shared problem-details advice.
 * </ul>
 *
 * <p>There is deliberately no HTTP Basic, form login, JWT, CORS or in-memory user.
 */
@Configuration(proxyBeanMethods = false)
@EnableWebSecurity
class SecurityConfiguration {

  /** Anonymous GET allow-list. Adding to it is a security decision. */
  static final String[] PUBLIC_GET_PATHS = {
    "/actuator/health",
    "/actuator/info",
    "/api/v1/system/capabilities",
    "/api/v1/auth/csrf",
    // View links (sharing section 4): the token is the credential. Copy board is a POST and
    // still requires a session.
    "/api/v1/shared/**"
  };

  /** Anonymous POST allow-list (still CSRF-protected). Adding to it is a security decision. */
  static final String[] PUBLIC_POST_PATHS = {"/api/v1/auth/register", "/api/v1/auth/login"};

  /** The actuator endpoints the management port exposes (system architecture, "Metrics"). */
  static final String[] MANAGEMENT_PORT_PATHS = {"/actuator/health", "/actuator/prometheus"};

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      Environment environment,
      CsrfTokenRepository csrfTokenRepository,
      SecurityContextRepository securityContextRepository,
      @Qualifier("handlerExceptionResolver") HandlerExceptionResolver exceptionResolver)
      throws Exception {
    http.authorizeHttpRequests(authorize ->
            authorize
                .requestMatchers(HttpMethod.GET, PUBLIC_GET_PATHS)
                .permitAll()
                .requestMatchers(HttpMethod.POST, PUBLIC_POST_PATHS)
                .permitAll()
                .requestMatchers(webAppRequests(environment))
                .permitAll()
                .requestMatchers(managementPortRequests(environment))
                .permitAll()
                .anyRequest()
                .authenticated())
        // nosniff and X-Frame-Options: DENY are Spring Security defaults. No Referer leaves the
        // app, so share-link tokens in /s/<token> URLs cannot leak to other sites.
        .headers(headers ->
            headers.referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.NO_REFERRER)))
        .csrf(csrf ->
            csrf.csrfTokenRepository(csrfTokenRepository)
                // The SPA echoes the raw XSRF-TOKEN cookie value in X-XSRF-TOKEN.
                .csrfTokenRequestHandler(new HeaderOnlyCsrfTokenRequestHandler()))
        .securityContext(context -> context.securityContextRepository(securityContextRepository))
        .requestCache(cache -> cache.requestCache(new NullRequestCache()))
        .exceptionHandling(exceptions ->
            exceptions
                .authenticationEntryPoint((request, response, ex) ->
                    exceptionResolver.resolveException(request, response, null, ex))
                .accessDeniedHandler((request, response, ex) ->
                    exceptionResolver.resolveException(request, response, null, ex)))
        .httpBasic(basic -> basic.disable())
        .formLogin(form -> form.disable())
        // POST /api/v1/auth/logout is an ordinary authenticated endpoint (AuthController).
        .logout(logout -> logout.disable());
    return http.build();
  }

  /**
   * Anonymous GETs of the web app, only while this backend serves it (system architecture,
   * "Single-image deployment"): never {@code /api/**}, {@code /actuator/**} or {@code /v3/**}.
   */
  static RequestMatcher webAppRequests(Environment environment) {
    boolean served = !environment.getProperty("chalkandtalk.spa.root", "").isBlank();
    return request ->
        served && "GET".equals(request.getMethod()) && SpaPaths.isWebAppRequest(request);
  }

  /**
   * GETs of {@link #MANAGEMENT_PORT_PATHS} that arrive on the separate management port. The port is
   * read per request ({@code local.management.port} is known only once the server started); without
   * a separate port nothing matches.
   */
  static RequestMatcher managementPortRequests(Environment environment) {
    return request -> {
      String port = environment.getProperty("local.management.port");
      if (port == null || !"GET".equals(request.getMethod())) {
        return false;
      }
      String path = request.getRequestURI().substring(request.getContextPath().length());
      return String.valueOf(request.getLocalPort()).equals(port)
          && (path.equals(MANAGEMENT_PORT_PATHS[0])
              || path.startsWith(MANAGEMENT_PORT_PATHS[0] + "/")
              || path.equals(MANAGEMENT_PORT_PATHS[1]));
    };
  }

  /**
   * Reads the CSRF token from the {@code X-XSRF-TOKEN} header only. The default handler falls back
   * to the {@code _csrf} request parameter, and reading a parameter makes the servlet container
   * parse (and spool) a multipart body before the request is authenticated (A3-T4).
   */
  static final class HeaderOnlyCsrfTokenRequestHandler extends CsrfTokenRequestAttributeHandler {
    @Override
    public String resolveCsrfTokenValue(HttpServletRequest request, CsrfToken csrfToken) {
      return request.getHeader(csrfToken.getHeaderName());
    }
  }

  @Bean
  CsrfTokenRepository csrfTokenRepository() {
    CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
    repository.setCookiePath("/");
    repository.setCookieCustomizer(cookie -> cookie.sameSite("Lax"));
    return repository;
  }

  /**
   * The {@code SESSION} cookie of Spring Session (API contract section 1): HttpOnly, SameSite=Lax,
   * and Secure unless {@code SESSION_COOKIE_SECURE=false} (plain-HTTP localhost only).
   */
  @Bean
  CookieSerializer sessionCookieSerializer(AuthProperties properties) {
    DefaultCookieSerializer serializer = new DefaultCookieSerializer();
    serializer.setCookieName("SESSION");
    serializer.setCookiePath("/");
    serializer.setUseHttpOnlyCookie(true);
    serializer.setSameSite("Lax");
    serializer.setUseSecureCookie(properties.sessionCookieSecure());
    return serializer;
  }

  @Bean
  SecurityContextRepository securityContextRepository() {
    return new HttpSessionSecurityContextRepository();
  }

  /**
   * Argon2id for new hashes (architecture section 6). The delegating format ({@code {argon2}...})
   * lets the algorithm or its parameters change later; old hashes are upgraded on login.
   */
  @Bean
  PasswordEncoder passwordEncoder() {
    String defaultId = "argon2";
    return new DelegatingPasswordEncoder(
        defaultId, Map.of(defaultId, Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8()));
  }
}
