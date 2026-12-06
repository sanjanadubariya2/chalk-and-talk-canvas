package com.chalkandtalk.asset.api;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;

/**
 * Streams an asset's bytes as an HTTP response: {@code Range} (single range, {@code 206}/{@code
 * 416}), {@code If-Range}, {@code If-None-Match} ({@code 304}), and the API contract section 5
 * headers. Used by {@code GET /assets/{id}/content} and by shared board views (sharing section 4),
 * which decide access first and then call this with the board owner's ID.
 */
public interface AssetContentStreamer {

  /**
   * @param ownerId the owner the asset must belong to; another owner's, a deleted or an unknown
   *     asset is a {@code 404 NOT_FOUND} {@code ApiException}, thrown before anything is written
   * @param cacheControl the {@code Cache-Control} value for the content
   */
  void stream(
      UUID ownerId,
      UUID assetId,
      String cacheControl,
      HttpServletRequest request,
      HttpServletResponse response)
      throws IOException;
}
