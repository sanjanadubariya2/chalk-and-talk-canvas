package com.chalkandtalk.identity.web;

import com.chalkandtalk.identity.internal.RegistrationRateLimiter;
import com.chalkandtalk.shared.api.ClientAddresses;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Applies the registration limit before the request body is read or validated, so every attempt
 * that passes the CSRF check counts (API contract section 3).
 */
@Configuration(proxyBeanMethods = false)
class RegistrationLimitInterceptor implements HandlerInterceptor, WebMvcConfigurer {

  static final String PATH = "/api/v1/auth/register";

  private final RegistrationRateLimiter limiter;
  private final ClientAddresses clientAddresses;

  RegistrationLimitInterceptor(RegistrationRateLimiter limiter, ClientAddresses clientAddresses) {
    this.limiter = limiter;
    this.clientAddresses = clientAddresses;
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(this).addPathPatterns(PATH);
  }

  @Override
  public boolean preHandle(
      HttpServletRequest request, HttpServletResponse response, Object handler) {
    if ("POST".equals(request.getMethod())) {
      limiter.acquire(clientAddresses.resolve(request));
    }
    return true;
  }
}
