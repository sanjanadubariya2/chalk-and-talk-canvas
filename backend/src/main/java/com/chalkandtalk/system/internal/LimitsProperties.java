package com.chalkandtalk.system.internal;

import jakarta.validation.constraints.Positive;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Size limits reported by the capabilities endpoint ({@code chalkandtalk.limits.*}). Defaults are
 * the contract values (API contract section 2, database design section 3).
 */
@ConfigurationProperties(prefix = "chalkandtalk.limits")
@Validated
public record LimitsProperties(
    @DefaultValue("5242880") @Positive long maxDocumentBytes,
    @DefaultValue("20971520") @Positive long maxImageBytes,
    @DefaultValue("52428800") @Positive long maxPdfBytes) {}
