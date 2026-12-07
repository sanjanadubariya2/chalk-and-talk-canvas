package com.chalkandtalk.ai.internal;

import tools.jackson.databind.JsonNode;

/** Text clean-up shared by context assembly and reply handling. */
final class Text {

  private Text() {}

  /**
   * Removes control characters other than newline and tab (contract section 7.6), and normalises
   * {@code \r\n} and {@code \r} to {@code \n}.
   */
  static String stripControl(String text) {
    String normalised = text.replace("\r\n", "\n").replace('\r', '\n');
    StringBuilder out = new StringBuilder(normalised.length());
    normalised
        .codePoints()
        .filter(c -> c == '\n' || c == '\t' || !Character.isISOControl(c))
        .forEach(out::appendCodePoint);
    return out.toString();
  }

  /**
   * Text for the canvas (contract section 7.3 rule 8): control characters other than newline are
   * removed, tabs included.
   */
  static String clean(String text) {
    return stripControl(text).replace("\t", "");
  }

  /** A proposal summary: plain text on one line, whitespace collapsed. */
  static String oneLineSummary(JsonNode summary) {
    return stripControl(summary.asString("")).replaceAll("\\s+", " ").trim();
  }

  /**
   * The default title (contract section 3.4): the first 80 characters of the first message, trimmed
   * to a word boundary.
   */
  static String titleFrom(String message) {
    String flat = stripControl(message).replaceAll("\\s+", " ").strip();
    if (flat.length() <= TITLE_CHARS) {
      return flat.isEmpty() ? DEFAULT_TITLE : flat;
    }
    int end = TITLE_CHARS;
    if (Character.isLowSurrogate(flat.charAt(end))) {
      end--;
    }
    int space = flat.lastIndexOf(' ', end);
    String title = (space > 0 ? flat.substring(0, space) : flat.substring(0, end)).strip();
    return title.isEmpty() ? DEFAULT_TITLE : title;
  }

  static final int TITLE_CHARS = 80;

  /** The title of a conversation that has no title and no message yet. */
  static final String DEFAULT_TITLE = "New conversation";
}
