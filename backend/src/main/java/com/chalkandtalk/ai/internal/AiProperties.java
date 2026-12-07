package com.chalkandtalk.ai.internal;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import java.util.Locale;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * AI assistant configuration ({@code chalkandtalk.ai.*}, AI contract section 13). Every value comes
 * from an environment variable; none of them is a secret except {@code apiKey}, which has no
 * default and is never logged.
 *
 * @param provider {@code AI_PROVIDER}: the provider adapter's identifier. Empty: AI is disabled.
 *     There is no default provider (ADR-009).
 * @param model {@code AI_MODEL}: the provider's model ID. Empty: AI is disabled.
 * @param apiKey {@code AI_API_KEY}: the provider credential. Empty: AI is disabled (for adapters
 *     that need one).
 * @param maxOutputTokens {@code AI_MAX_OUTPUT_TOKENS}: output tokens per reply
 * @param rateLimitPerMinute {@code AI_RATE_LIMIT_PER_MINUTE}: accepted messages per user per
 *     sliding minute
 * @param maxConcurrentStreams {@code AI_MAX_CONCURRENT_STREAMS}: open streams per user
 * @param dailyTokenQuota {@code AI_DAILY_TOKEN_QUOTA}: input plus output tokens per user per UTC
 *     day
 * @param serviceDailyTokenQuota {@code AI_SERVICE_DAILY_TOKEN_QUOTA}: all users' tokens per UTC
 *     day; {@code null} means no cap
 * @param conversationsPerHour {@code AI_CONVERSATIONS_PER_HOUR}: conversations created per user per
 *     sliding hour
 * @param requestTimeoutSeconds {@code AI_REQUEST_TIMEOUT_SECONDS}: total generation time
 * @param providerIdleTimeoutSeconds {@code AI_PROVIDER_IDLE_TIMEOUT_SECONDS}: longest gap in
 *     provider output
 * @param conversationRetentionDays {@code AI_CONVERSATION_RETENTION_DAYS}: conversations not
 *     updated for this many days are purged; {@code null} means never
 * @param heartbeatInterval idle time before a {@code : keep-alive} comment (contract: 15 s)
 */
@ConfigurationProperties(prefix = "chalkandtalk.ai")
@Validated
public record AiProperties(
    String provider,
    String model,
    String apiKey,
    @DefaultValue("4000") @Min(1) int maxOutputTokens,
    @DefaultValue("10") @Min(1) int rateLimitPerMinute,
    @DefaultValue("2") @Min(1) int maxConcurrentStreams,
    @DefaultValue("300000") @Min(1) long dailyTokenQuota,
    @Min(1) Long serviceDailyTokenQuota,
    @DefaultValue("30") @Min(1) int conversationsPerHour,
    @DefaultValue("120") @Min(1) int requestTimeoutSeconds,
    @DefaultValue("30") @Min(1) int providerIdleTimeoutSeconds,
    @Min(1) Integer conversationRetentionDays,
    @DefaultValue("15s") @NotNull Duration heartbeatInterval) {

  /** The provider identifier, trimmed and lower-case, or {@code ""} when unset. */
  public String providerId() {
    return provider == null ? "" : provider.trim().toLowerCase(Locale.ROOT);
  }

  public boolean hasModel() {
    return model != null && !model.isBlank();
  }

  public boolean hasApiKey() {
    return apiKey != null && !apiKey.isBlank();
  }

  public Duration requestTimeout() {
    return Duration.ofSeconds(requestTimeoutSeconds);
  }

  public Duration providerIdleTimeout() {
    return Duration.ofSeconds(providerIdleTimeoutSeconds);
  }

  /** Redacts the key: records print every component by default. */
  @Override
  public String toString() {
    return "AiProperties[provider="
        + providerId()
        + ", model="
        + model
        + ", apiKey="
        + (hasApiKey() ? "<set>" : "<unset>")
        + "]";
  }
}
