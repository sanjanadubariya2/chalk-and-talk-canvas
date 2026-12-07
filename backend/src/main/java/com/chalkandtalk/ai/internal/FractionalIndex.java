package com.chalkandtalk.ai.internal;

import java.util.ArrayList;
import java.util.List;

/**
 * The part of the {@code fractional-indexing} package (base-62 digits) that AI proposals need: keys
 * after the highest key on a page (AI contract section 7.3, rule 3; section 15 Q7). The keys are
 * the same strings that {@code generateNKeysBetween(a, null, n)} produces, so the client and the
 * server agree on order: keys compare as plain strings.
 */
final class FractionalIndex {

  static final String DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  private static final char ZERO = DIGITS.charAt(0);

  /** The smallest integer part; the package reserves it, so no valid key starts with it. */
  private static final String SMALLEST_INTEGER = "A" + String.valueOf(ZERO).repeat(26);

  private FractionalIndex() {}

  /**
   * {@code generateNKeysBetween(after, null, n)}: {@code n} increasing keys, all greater than
   * {@code after}.
   *
   * @param after the highest existing key, or {@code null} when there is none
   * @throws IllegalArgumentException if {@code after} is not a valid key
   */
  static List<String> keysAfter(String after, int n) {
    List<String> keys = new ArrayList<>(n);
    String current = after;
    for (int i = 0; i < n; i++) {
      current = keyAfter(current);
      keys.add(current);
    }
    return keys;
  }

  /** {@code generateKeyBetween(after, null)}. */
  static String keyAfter(String after) {
    if (after == null) {
      return "a" + ZERO;
    }
    validate(after);
    String integer = integerPart(after);
    String fraction = after.substring(integer.length());
    String next = incrementInteger(integer);
    return next != null ? next : integer + midpointAfter(fraction);
  }

  /** Whether {@code key} is a key that {@code fractional-indexing} could have produced. */
  static boolean isValid(String key) {
    try {
      validate(key);
      return true;
    } catch (IllegalArgumentException e) {
      return false;
    }
  }

  private static void validate(String key) {
    if (key.isEmpty() || key.equals(SMALLEST_INTEGER)) {
      throw new IllegalArgumentException("invalid order key: " + key);
    }
    for (int i = 0; i < key.length(); i++) {
      if (DIGITS.indexOf(key.charAt(i)) < 0) {
        throw new IllegalArgumentException("invalid order key: " + key);
      }
    }
    String integer = integerPart(key);
    String fraction = key.substring(integer.length());
    if (!fraction.isEmpty() && fraction.charAt(fraction.length() - 1) == ZERO) {
      throw new IllegalArgumentException("invalid order key: " + key);
    }
  }

  private static int integerLength(char head) {
    if (head >= 'a' && head <= 'z') {
      return head - 'a' + 2;
    }
    if (head >= 'A' && head <= 'Z') {
      return 'Z' - head + 2;
    }
    throw new IllegalArgumentException("invalid order key head: " + head);
  }

  private static String integerPart(String key) {
    int length = integerLength(key.charAt(0));
    if (length > key.length()) {
      throw new IllegalArgumentException("invalid order key: " + key);
    }
    return key.substring(0, length);
  }

  /** The next integer part, or {@code null} past the largest one ({@code z} followed by 25 z). */
  private static String incrementInteger(String integer) {
    char head = integer.charAt(0);
    StringBuilder digits = new StringBuilder(integer.substring(1));
    boolean carry = true;
    for (int i = digits.length() - 1; carry && i >= 0; i--) {
      int d = DIGITS.indexOf(digits.charAt(i)) + 1;
      if (d == DIGITS.length()) {
        digits.setCharAt(i, ZERO);
      } else {
        digits.setCharAt(i, DIGITS.charAt(d));
        carry = false;
      }
    }
    if (!carry) {
      return head + digits.toString();
    }
    if (head == 'Z') {
      return "a" + ZERO;
    }
    if (head == 'z') {
      return null;
    }
    char nextHead = (char) (head + 1);
    if (nextHead > 'a') {
      digits.append(ZERO);
    } else {
      digits.setLength(digits.length() - 1);
    }
    return nextHead + digits.toString();
  }

  /** {@code midpoint(a, null)}: a fraction greater than {@code a}. */
  private static String midpointAfter(String a) {
    int digitA = a.isEmpty() ? 0 : DIGITS.indexOf(a.charAt(0));
    int digitB = DIGITS.length();
    if (digitB - digitA > 1) {
      return String.valueOf(DIGITS.charAt((int) Math.round(0.5 * (digitA + digitB))));
    }
    return DIGITS.charAt(digitA) + midpointAfter(a.isEmpty() ? "" : a.substring(1));
  }
}
