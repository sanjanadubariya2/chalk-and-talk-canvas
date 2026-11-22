package com.chalkandtalk.identity.internal;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * Security baseline (ADR-006, architecture section 6, task A3-T1).
 *
 * <ul>
 *   <li>CSRF uses {@link CookieCsrfTokenRepository}: an {@code XSRF-TOKEN} cookie readable by the
 *       SPA and an {@code X-XSRF-TOKEN} request header carrying the raw cookie value.
 *   <li>Only {@link #PUBLIC_GET_PATHS} are reachable anonymously. Everything else requires
 *       authentication.
 *   <li>Authentication and access-denied failures are delegated to the MVC exception resolvers, so
 *       they are rendered as {@code application/problem+json} by the shared problem-details advice.
 * </ul>
 *
 * <p>There are deliberately no users, login mechanism, HTTP Basic, form login, JWT or CORS here.
 * Session-based login arrives with task A3-T2.
 */
@Configuration(proxyBeanMethods = false)
@EnableWebSecurity
class SecurityConfiguration {

  /** The complete anonymous allow-list. Adding to it is a security decision. */
  static final String[] PUBLIC_GET_PATHS = {
    "/actuator/health", "/actuator/info", "/api/v1/system/capabilities"
  };

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      CsrfTokenRepository csrfTokenRepository,
      @Qualifier("handlerExceptionResolver") HandlerExceptionResolver exceptionResolver)
      throws Exception {
    http.authorizeHttpRequests(authorize ->
            authorize
                .requestMatchers(HttpMethod.GET, PUBLIC_GET_PATHS)
                .permitAll()
                .anyRequest()
                .authenticated())
        .csrf(csrf ->
            csrf.csrfTokenRepository(csrfTokenRepository)
                // The SPA echoes the raw XSRF-TOKEN cookie value in X-XSRF-TOKEN.
                .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
        .requestCache(cache -> cache.requestCache(new NullRequestCache()))
        .exceptionHandling(exceptions ->
            exceptions
                .authenticationEntryPoint((request, response, ex) ->
                    exceptionResolver.resolveException(request, response, null, ex))
                .accessDeniedHandler((request, response, ex) ->
                    exceptionResolver.resolveException(request, response, null, ex)))
        .httpBasic(basic -> basic.disable())
        .formLogin(form -> form.disable())
        .logout(logout -> logout.disable());
    return http.build();
  }

  @Bean
  CsrfTokenRepository csrfTokenRepository() {
    CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
    repository.setCookiePath("/");
    repository.setCookieCustomizer(cookie -> cookie.sameSite("Lax"));
    return repository;
  }
}
