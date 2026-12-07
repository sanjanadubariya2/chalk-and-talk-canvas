package com.chalkandtalk.board.web;

import com.chalkandtalk.board.internal.ShareLinkService;
import com.chalkandtalk.board.internal.SharingProperties;
import com.chalkandtalk.shared.api.ClientAddresses;
import com.chalkandtalk.shared.api.FixedWindowRateLimiter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * Applies the sharing section 4 rules to every {@code /shared/**} response, including errors and
 * responses produced by the security chain: the privacy headers, and the per-client-IP limit of
 * requests per minute (in memory, per instance). Registered ahead of Spring Security by {@link
 * SharingWebConfiguration}.
 */
class SharedResponseFilter extends OncePerRequestFilter {

  private final FixedWindowRateLimiter limiter;
  private final ClientAddresses clientAddresses;
  private final HandlerExceptionResolver exceptionResolver;

  SharedResponseFilter(
      SharingProperties properties,
      Clock clock,
      ClientAddresses clientAddresses,
      HandlerExceptionResolver exceptionResolver) {
    this.limiter =
        new FixedWindowRateLimiter(
            properties.viewerRequestsPerMinute(), Duration.ofMinutes(1), clock);
    this.clientAddresses = clientAddresses;
    this.exceptionResolver = exceptionResolver;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    String path = request.getRequestURI().substring(request.getContextPath().length());
    return !path.startsWith(SharedBoardController.BASE_PATH + "/");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    // Asset content replaces Cache-Control with "private, max-age=300".
    response.setHeader(HttpHeaders.CACHE_CONTROL, "private, no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Robots-Tag", "noindex, nofollow");
    response.setHeader("X-Content-Type-Options", "nosniff");

    FixedWindowRateLimiter.Decision decision = limiter.tryAcquire(clientAddresses.resolve(request));
    if (!decision.allowed()) {
      exceptionResolver.resolveException(
          request,
          response,
          null,
          ShareLinkService.rateLimited(decision, "Too many requests. Try again later."));
      return;
    }
    chain.doFilter(request, response);
  }
}
