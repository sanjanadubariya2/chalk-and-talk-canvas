package com.chalkandtalk.ai.internal;

import tools.jackson.databind.JsonNode;

/**
 * Approximate geometry for placing proposals (AI contract section 7.3 rule 4; section 15 Q9). The
 * server has no text renderer, so text height is estimated from the character count; lines and ink
 * use their points, other elements their width and height, and groups are skipped. Rotation is
 * ignored.
 */
final class Layout {

  /** Line height as a multiple of the font size. */
  static final double LINE_HEIGHT = 1.3;

  /** Average character width as a multiple of the font size. */
  static final double CHAR_WIDTH = 0.5;

  /** Average character width of a shape label, in world units. */
  static final double CELL_CHAR_WIDTH = 11;

  /** Text without a fixed width is assumed to be this wide. */
  static final double AUTO_TEXT_WIDTH = 200;

  private Layout() {}

  /** An axis-aligned box; {@link #EMPTY} contains nothing. */
  record Box(double minX, double minY, double maxX, double maxY) {

    static final Box EMPTY =
        new Box(
            Double.POSITIVE_INFINITY,
            Double.POSITIVE_INFINITY,
            Double.NEGATIVE_INFINITY,
            Double.NEGATIVE_INFINITY);

    boolean isEmpty() {
      return minX > maxX || minY > maxY;
    }

    Box union(Box other) {
      if (other.isEmpty()) {
        return this;
      }
      if (isEmpty()) {
        return other;
      }
      return new Box(
          Math.min(minX, other.minX),
          Math.min(minY, other.minY),
          Math.max(maxX, other.maxX),
          Math.max(maxY, other.maxY));
    }

    static Box of(double x, double y, double width, double height) {
      return new Box(x, y, x + width, y + height);
    }
  }

  /** The approximate bounds of one element; {@link Box#EMPTY} for groups and missing elements. */
  static Box bounds(JsonNode element) {
    if (element == null || !element.isObject()) {
      return Box.EMPTY;
    }
    String type = element.path("type").asString("");
    if (type.equals("group")) {
      return Box.EMPTY;
    }
    double x = number(element.path("x"), 0);
    double y = number(element.path("y"), 0);
    switch (type) {
      case "line", "stroke" -> {
        int stride = type.equals("line") ? 2 : 3;
        JsonNode points = element.path("points");
        Box box = Box.EMPTY;
        for (int i = 0; i + 1 < points.size(); i += stride) {
          double px = x + number(points.get(i), 0);
          double py = y + number(points.get(i + 1), 0);
          box = box.union(new Box(px, py, px, py));
        }
        return box.isEmpty() ? new Box(x, y, x, y) : box;
      }
      case "text" -> {
        double width = number(element.path("width"), AUTO_TEXT_WIDTH);
        return Box.of(x, y, width, textHeight(element));
      }
      default -> {
        return Box.of(x, y, number(element.path("width"), 0), number(element.path("height"), 0));
      }
    }
  }

  /** The estimated height of a text element: wrapped lines times the line height. */
  static double textHeight(JsonNode element) {
    double fontSize = number(element.path("fontSize"), 24);
    JsonNode widthNode = element.path("width");
    double width = widthNode.isNumber() ? widthNode.doubleValue() : Double.POSITIVE_INFINITY;
    int lines = 0;
    for (JsonNode paragraph : element.path("text").path("paragraphs")) {
      int characters = 0;
      for (JsonNode run : paragraph.path("runs")) {
        characters += run.path("text").asString("").length();
      }
      lines += Math.max(1, (int) Math.ceil(characters * fontSize * CHAR_WIDTH / width));
    }
    return Math.max(1, lines) * fontSize * LINE_HEIGHT;
  }

  /** The height of a table cell with a label of {@code characters} in a column {@code width}. */
  static double cellHeight(String text, double width) {
    int lines = 0;
    for (String line : text.split("\n", -1)) {
      lines += Math.max(1, (int) Math.ceil(line.length() * CELL_CHAR_WIDTH / (width - 16)));
    }
    return Math.max(48, lines * 26 + 22);
  }

  static final String WHITE = "#FFFFFF";
  static final String NEAR_BLACK = "#1A1A1A";

  /**
   * Section 7.3 rule 6 (API section 8, #124 review): whichever of {@link #WHITE} and {@link
   * #NEAR_BLACK} has the higher WCAG contrast ratio against {@code fill}; a tie goes to {@link
   * #NEAR_BLACK}.
   */
  static String textColourOn(String fill) {
    double background = relativeLuminance(fill);
    return contrastRatio(relativeLuminance(WHITE), background)
            > contrastRatio(relativeLuminance(NEAR_BLACK), background)
        ? WHITE
        : NEAR_BLACK;
  }

  /** WCAG 2.2 contrast ratio of two relative luminances, from 1 to 21. */
  static double contrastRatio(double a, double b) {
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  /** WCAG relative luminance of {@code #RRGGBB}; an unreadable value counts as white. */
  static double relativeLuminance(String colour) {
    if (colour == null || !colour.matches("^#[0-9A-Fa-f]{6}$")) {
      return 1;
    }
    double[] channels = new double[3];
    for (int i = 0; i < 3; i++) {
      double c = Integer.parseInt(colour.substring(1 + 2 * i, 3 + 2 * i), 16) / 255.0;
      channels[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  private static double number(JsonNode node, double fallback) {
    return node != null && node.isNumber() && Double.isFinite(node.doubleValue())
        ? node.doubleValue()
        : fallback;
  }
}
