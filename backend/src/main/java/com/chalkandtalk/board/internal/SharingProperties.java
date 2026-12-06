package com.chalkandtalk.board.internal;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Board sharing ({@code chalkandtalk.sharing.*}; docs/api-contracts/sharing.md).
 *
 * @param publicOrigin the web app's origin; link URLs are {@code <publicOrigin>/s/<token>}
 * @param maxActiveLinks active links allowed per board (contract: 20)
 * @param maxExpiry how far ahead {@code expiresAt} may be (contract: 365 days)
 * @param viewerRequestsPerMinute requests per client IP per minute across {@code /shared/**}
 * @param copiesPerHour copies per user per hour
 */
@ConfigurationProperties(prefix = "chalkandtalk.sharing")
@Validated
public record SharingProperties(
    @NotBlank String publicOrigin,
    @DefaultValue("20") @Min(1) int maxActiveLinks,
    @DefaultValue("365d") @NotNull Duration maxExpiry,
    @DefaultValue("120") @Min(1) int viewerRequestsPerMinute,
    @DefaultValue("10") @Min(1) int copiesPerHour) {

  /** The origin without a trailing slash. */
  public String origin() {
    return publicOrigin.endsWith("/")
        ? publicOrigin.substring(0, publicOrigin.length() - 1)
        : publicOrigin;
  }
}
