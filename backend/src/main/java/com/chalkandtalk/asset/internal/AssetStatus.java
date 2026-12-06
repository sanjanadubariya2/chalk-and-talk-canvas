package com.chalkandtalk.asset.internal;

/**
 * The {@code asset.status} values (database design 3.3). Uploads are validated synchronously, so
 * this implementation stores only {@code READY} and {@code DELETED}; {@code PENDING} and {@code
 * FAILED} are reserved for asynchronous processing.
 */
public enum AssetStatus {
  PENDING,
  READY,
  FAILED,
  DELETED
}
