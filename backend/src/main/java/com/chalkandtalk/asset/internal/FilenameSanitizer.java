package com.chalkandtalk.asset.internal;

import java.text.Normalizer;

/**
 * Makes a client-supplied file name safe to store and to echo in {@code Content-Disposition}
 * (database design 3.3: {@code original_filename} is sanitised). The result is only ever used as a
 * display name; storage keys never derive from it.
 */
final class FilenameSanitizer {

  static final int MAX_LENGTH = 255;
  static final String FALLBACK = "upload";

  private static final int MAX_EXTENSION_LENGTH = 16;

  private FilenameSanitizer() {}

  static String sanitize(String name) {
    if (name == null) {
      return FALLBACK;
    }
    // Keep the last path segment only (some clients send a full path).
    String base = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
    base = Normalizer.normalize(base, Normalizer.Form.NFC);
    StringBuilder out = new StringBuilder(base.length());
    base.codePoints()
        .forEach(cp -> {
          if (isDropped(cp)) {
            return;
          }
          out.appendCodePoint(isReplaced(cp) ? '_' : cp);
        });
    String cleaned = strip(out.toString());
    if (cleaned.isEmpty()) {
      return FALLBACK;
    }
    return truncate(cleaned);
  }

  /**
   * Control, format (including bidi overrides), private-use, unassigned and surrogate code points.
   */
  private static boolean isDropped(int cp) {
    return switch (Character.getType(cp)) {
      case Character.CONTROL,
          Character.FORMAT,
          Character.PRIVATE_USE,
          Character.SURROGATE,
          Character.UNASSIGNED,
          Character.LINE_SEPARATOR,
          Character.PARAGRAPH_SEPARATOR ->
          true;
      default -> false;
    };
  }

  /** Characters with meaning in paths, shells or header parameters. */
  private static boolean isReplaced(int cp) {
    return cp == '<'
        || cp == '>'
        || cp == ':'
        || cp == '"'
        || cp == '/'
        || cp == '\\'
        || cp == '|'
        || cp == '?'
        || cp == '*'
        || cp == ';'
        || Character.isWhitespace(cp) && cp != ' ';
  }

  /** Trims spaces and dots at both ends ({@code ..} and {@code .hidden} lose their dots). */
  private static String strip(String value) {
    int start = 0;
    int end = value.length();
    while (start < end && (value.charAt(start) == ' ' || value.charAt(start) == '.')) {
      start++;
    }
    while (end > start && (value.charAt(end - 1) == ' ' || value.charAt(end - 1) == '.')) {
      end--;
    }
    return value.substring(start, end);
  }

  /** At most {@link #MAX_LENGTH} UTF-16 units, keeping a short extension; never splits a pair. */
  private static String truncate(String value) {
    if (value.length() <= MAX_LENGTH) {
      return value;
    }
    int dot = value.lastIndexOf('.');
    String extension =
        dot > 0 && value.length() - dot <= MAX_EXTENSION_LENGTH ? value.substring(dot) : "";
    int keep = MAX_LENGTH - extension.length();
    if (Character.isHighSurrogate(value.charAt(keep - 1))) {
      keep--;
    }
    return value.substring(0, keep) + extension;
  }
}
