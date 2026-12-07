package com.chalkandtalk.identity.internal;

import com.chalkandtalk.shared.api.FixedWindowRateLimiter;
import java.time.Clock;
import java.time.Duration;
import org.springframework.stereotype.Component;

/**
 * Registration attempts per client IP per hour (API contract section 3). Every attempt counts,
 * including ones that end in {@code 409} or {@code 400}, so probing for registered emails is
 * throttled too. In memory, per instance, like the login limiter.
 */
@Component
public class RegistrationRateLimiter {

  private final FixedWindowRateLimiter limiter;

  RegistrationRateLimiter(Clock clock, AuthProperties properties) {
    this.limiter =
        new FixedWindowRateLimiter(properties.registerPerHourPerIp(), Duration.ofHours(1), clock);
  }

  /** Counts one attempt from {@code clientIp}; refuses it with {@code 429} over the limit. */
  public void acquire(String clientIp) {
    FixedWindowRateLimiter.Decision decision = limiter.tryAcquire(clientIp);
    if (!decision.allowed()) {
      throw decision.rejection(
          "Too many registration attempts from this network. Try again later.");
    }
  }
}
