package com.chalkandtalk.asset.internal;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.util.unit.DataSize;
import org.springframework.validation.annotation.Validated;

/**
 * {@code chalkandtalk.assets.uploads.*}: the per-user limits on {@code POST /assets} (API contract
 * section 5).
 *
 * @param perHour uploads per user per hour ({@code ASSET_UPLOADS_PER_HOUR}, default 60)
 * @param bytesPerDay uploaded bytes per user per UTC day ({@code ASSET_UPLOAD_BYTES_PER_DAY},
 *     default 1 GiB; a plain number is bytes, and units such as {@code 1GB} are binary)
 */
@ConfigurationProperties(prefix = "chalkandtalk.assets.uploads")
@Validated
record AssetUploadProperties(
    @DefaultValue("60") @Positive int perHour,
    @DefaultValue("1GB") @NotNull DataSize bytesPerDay) {}
