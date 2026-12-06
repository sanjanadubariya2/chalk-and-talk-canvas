package com.chalkandtalk.asset.internal;

import java.util.Locale;

/**
 * Interprets a {@code Range} request header for one representation (RFC 9110 section 14). Only a
 * single byte range is served; a header this server does not support (another unit, several ranges,
 * invalid syntax) is ignored, which RFC 9110 permits, and the full content is sent.
 */
final class ByteRanges {

  /** What to send. */
  sealed interface Decision permits Full, Partial, Unsatisfiable {}

  /** {@code 200} with the whole content. */
  record Full() implements Decision {}

  /** {@code 206} with bytes {@code first..last}, both inclusive. */
  record Partial(long first, long last) implements Decision {
    long length() {
      return last - first + 1;
    }
  }

  /** {@code 416}: the range starts at or past the end of the content. */
  record Unsatisfiable() implements Decision {}

  private static final String UNIT = "bytes=";

  private ByteRanges() {}

  static Decision decide(String header, long size) {
    if (header == null || size <= 0) {
      return new Full();
    }
    String value = header.trim();
    if (!value.toLowerCase(Locale.ROOT).startsWith(UNIT) || value.indexOf(',') >= 0) {
      return new Full();
    }
    String spec = value.substring(UNIT.length()).trim();
    int dash = spec.indexOf('-');
    if (dash < 0) {
      return new Full();
    }
    String firstText = spec.substring(0, dash).trim();
    String lastText = spec.substring(dash + 1).trim();
    if (firstText.isEmpty()) {
      // Suffix range: the last N bytes.
      long suffix = parse(lastText);
      if (suffix < 0) {
        return new Full();
      }
      if (suffix == 0) {
        return new Unsatisfiable();
      }
      return new Partial(Math.max(0, size - suffix), size - 1);
    }
    long first = parse(firstText);
    long last = lastText.isEmpty() ? Long.MAX_VALUE : parse(lastText);
    if (first < 0 || last < 0 || last < first) {
      return new Full();
    }
    if (first >= size) {
      return new Unsatisfiable();
    }
    return new Partial(first, Math.min(last, size - 1));
  }

  /** A non-negative decimal, or {@code -1} if invalid; values past {@code Long.MAX_VALUE} clamp. */
  private static long parse(String digits) {
    if (digits.isEmpty()) {
      return -1;
    }
    long value = 0;
    for (int i = 0; i < digits.length(); i++) {
      char c = digits.charAt(i);
      if (c < '0' || c > '9') {
        return -1;
      }
      if (value > (Long.MAX_VALUE - (c - '0')) / 10) {
        return Long.MAX_VALUE;
      }
      value = value * 10 + (c - '0');
    }
    return value;
  }
}
