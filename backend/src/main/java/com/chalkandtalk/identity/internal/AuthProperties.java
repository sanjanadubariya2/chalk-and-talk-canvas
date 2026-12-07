package com.chalkandtalk.identity.internal;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * {@code chalkandtalk.auth.*}. Login limit defaults are the API contract values (section 3): at
 * most 10 failed logins per 15 minutes per email and per client IP. {@code registerPerHourPerIp}
 * limits registration attempts per client IP (section 3, default 50, so a school's staff can sign
 * up together from one network). {@code sessionCookieSecure} defaults to {@code true} and may be
 * {@code false} only for plain-HTTP local development.
 */
@ConfigurationProperties(prefix = "chalkandtalk.auth")
@Validated
public record AuthProperties(
    @DefaultValue("10") @Positive int loginMaxFailures,
    @DefaultValue("15m") @NotNull Duration loginFailureWindow,
    @DefaultValue("50") @Positive int registerPerHourPerIp,
    @DefaultValue("true") boolean sessionCookieSecure) {}
