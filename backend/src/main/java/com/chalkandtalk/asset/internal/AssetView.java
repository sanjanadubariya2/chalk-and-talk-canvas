package com.chalkandtalk.asset.internal;

import java.time.Instant;
import java.util.UUID;

/** An asset row as the module sees it. {@code sha256} is the lowercase hex digest. */
public record AssetView(
    UUID id,
    UUID ownerId,
    AssetKind kind,
    String mimeType,
    long byteSize,
    String sha256,
    String storageKey,
    String originalFilename,
    AssetStatus status,
    Integer width,
    Integer height,
    Integer pageCount,
    Instant createdAt) {}
