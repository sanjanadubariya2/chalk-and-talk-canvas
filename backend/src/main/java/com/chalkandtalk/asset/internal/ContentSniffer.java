package com.chalkandtalk.asset.internal;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;

/**
 * Recognises the allow-listed file types (database design 3.3) from their magic bytes. The client's
 * {@code Content-Type} and file name are never consulted. SVG, HTML and every other type are
 * rejected.
 */
final class ContentSniffer {

  /** How many leading bytes {@link #sniff} needs. */
  static final int HEAD_BYTES = 32;

  private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'};
  private static final byte[] JPEG = {(byte) 0xff, (byte) 0xd8, (byte) 0xff};
  private static final byte[] GIF87A = ascii("GIF87a");
  private static final byte[] GIF89A = ascii("GIF89a");
  private static final byte[] RIFF = ascii("RIFF");
  private static final byte[] WEBP = ascii("WEBP");
  private static final byte[] PDF = ascii("%PDF-");
  private static final byte[] GLTF = ascii("glTF");
  private static final int GLB_HEADER_BYTES = 12;
  private static final int GLB_CHUNK_HEADER_BYTES = 8;
  private static final int GLB_CHUNK_JSON = 0x4E4F534A;

  private ContentSniffer() {}

  /**
   * @param head the first bytes of the file (up to {@link #HEAD_BYTES}; fewer if the file is
   *     shorter)
   * @param fileSize the total size of the file in bytes
   * @return the detected type, or empty if the file is not an allow-listed type
   */
  static Optional<DetectedType> sniff(byte[] head, long fileSize) {
    if (startsWith(head, PNG)) {
      return Optional.of(DetectedType.PNG);
    }
    if (startsWith(head, JPEG)) {
      return Optional.of(DetectedType.JPEG);
    }
    if (startsWith(head, GIF87A) || startsWith(head, GIF89A)) {
      return Optional.of(DetectedType.GIF);
    }
    if (startsWith(head, RIFF) && regionEquals(head, 8, WEBP)) {
      return Optional.of(DetectedType.WEBP);
    }
    if (startsWith(head, PDF)) {
      return Optional.of(DetectedType.PDF);
    }
    if (startsWith(head, GLTF) && isGlb(head, fileSize)) {
      return Optional.of(DetectedType.GLB);
    }
    return Optional.empty();
  }

  /**
   * A binary glTF 2.0 header: version 2, a declared length equal to the file size, and a first
   * chunk of type JSON that fits in the file.
   */
  private static boolean isGlb(byte[] head, long fileSize) {
    if (head.length < GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES) {
      return false;
    }
    ByteBuffer buffer = ByteBuffer.wrap(head).order(ByteOrder.LITTLE_ENDIAN);
    long version = Integer.toUnsignedLong(buffer.getInt(4));
    long length = Integer.toUnsignedLong(buffer.getInt(8));
    long jsonLength = Integer.toUnsignedLong(buffer.getInt(12));
    int chunkType = buffer.getInt(16);
    return version == 2
        && length == fileSize
        && chunkType == GLB_CHUNK_JSON
        && jsonLength > 0
        && GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES + jsonLength <= fileSize;
  }

  private static boolean startsWith(byte[] data, byte[] prefix) {
    return regionEquals(data, 0, prefix);
  }

  private static boolean regionEquals(byte[] data, int offset, byte[] expected) {
    return data.length >= offset + expected.length
        && Arrays.equals(data, offset, offset + expected.length, expected, 0, expected.length);
  }

  private static byte[] ascii(String value) {
    return value.getBytes(StandardCharsets.US_ASCII);
  }
}
