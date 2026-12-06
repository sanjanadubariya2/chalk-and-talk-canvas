package com.chalkandtalk.asset.internal;

import com.chalkandtalk.asset.api.AssetResponse;

/** Maps {@link AssetView} to the contract's {@code Asset} type. */
public final class AssetResponses {

  private AssetResponses() {}

  public static AssetResponse of(AssetView view) {
    return new AssetResponse(
        view.id(),
        view.kind().name(),
        view.mimeType(),
        view.byteSize(),
        view.originalFilename(),
        view.status().name(),
        view.width(),
        view.height(),
        view.pageCount(),
        AssetResponse.contentUrlOf(view.id()),
        view.createdAt());
  }
}
