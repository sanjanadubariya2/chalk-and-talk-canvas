package com.chalkandtalk.asset.internal;

/** Entity-tag comparison for conditional requests (RFC 9110 section 8.8.3.2). */
final class EntityTags {

  private EntityTags() {}

  /** {@code If-None-Match}: {@code *} or any listed tag equal under weak comparison. */
  static boolean anyMatchWeak(String header, String etag) {
    String opaque = stripWeak(etag);
    for (String candidate : header.split(",")) {
      String tag = candidate.trim();
      if (tag.equals("*") || stripWeak(tag).equals(opaque)) {
        return true;
      }
    }
    return false;
  }

  /**
   * {@code If-Range}: an entity tag equal under strong comparison. A date never matches, because
   * these responses carry no {@code Last-Modified}.
   */
  static boolean strongMatch(String header, String etag) {
    String tag = header.trim();
    return !tag.startsWith("W/") && tag.equals(etag);
  }

  private static String stripWeak(String tag) {
    return tag.startsWith("W/") ? tag.substring(2) : tag;
  }
}
