package com.chalkandtalk.asset.internal;

import java.io.EOFException;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Optional;

/**
 * Reads image width and height from the file header only. Pixels are never decoded, so a hostile
 * file cannot cause a decompression bomb here. Every read is bounds-checked against the file size
 * and the JPEG segment walk is capped.
 */
final class ImageDimensions {

  /** Width and height in pixels, both positive. */
  record Size(int width, int height) {}

  /** A JPEG with more segments than this before its frame header is rejected. */
  static final int MAX_JPEG_SEGMENTS = 4096;

  private ImageDimensions() {}

  /**
   * @return the dimensions, or empty if the header is truncated, malformed or declares a zero size
   */
  static Optional<Size> read(Path file, DetectedType type) throws IOException {
    try (FileChannel channel = FileChannel.open(file, StandardOpenOption.READ)) {
      Reader reader = new Reader(channel);
      Size size =
          switch (type.mimeType()) {
            case "image/png" -> png(reader);
            case "image/gif" -> gif(reader);
            case "image/webp" -> webp(reader);
            case "image/jpeg" -> jpeg(reader);
            default -> throw new IllegalArgumentException("Not an image: " + type.mimeType());
          };
      return Optional.ofNullable(size).filter(s -> s.width() > 0 && s.height() > 0);
    } catch (EOFException | MalformedImageException e) {
      return Optional.empty();
    }
  }

  /** IHDR must be the first chunk: big-endian width and height at offsets 16 and 20. */
  private static Size png(Reader reader) throws IOException {
    ByteBuffer header = reader.read(8, 16, ByteOrder.BIG_ENDIAN);
    if (header.getInt(0) != 13 || !ascii(header, 4, 4).equals("IHDR")) {
      throw new MalformedImageException();
    }
    return new Size(header.getInt(8), header.getInt(12));
  }

  /** Logical screen width and height, little-endian, at offsets 6 and 8. */
  private static Size gif(Reader reader) throws IOException {
    ByteBuffer header = reader.read(6, 4, ByteOrder.LITTLE_ENDIAN);
    return new Size(
        Short.toUnsignedInt(header.getShort(0)), Short.toUnsignedInt(header.getShort(2)));
  }

  /** The first chunk after the RIFF header is VP8 (lossy), VP8L (lossless) or VP8X (extended). */
  private static Size webp(Reader reader) throws IOException {
    String fourcc = ascii(reader.read(12, 4, ByteOrder.LITTLE_ENDIAN), 0, 4);
    switch (fourcc) {
      case "VP8 " -> {
        // Frame tag (3 bytes), start code 9d 01 2a, then 14-bit width and height.
        ByteBuffer frame = reader.read(20, 10, ByteOrder.LITTLE_ENDIAN);
        if ((frame.get(3) & 0xff) != 0x9d
            || (frame.get(4) & 0xff) != 0x01
            || (frame.get(5) & 0xff) != 0x2a) {
          throw new MalformedImageException();
        }
        return new Size(frame.getShort(6) & 0x3fff, frame.getShort(8) & 0x3fff);
      }
      case "VP8L" -> {
        // Signature 0x2f, then 14-bit width-1 and 14-bit height-1.
        ByteBuffer header = reader.read(20, 5, ByteOrder.LITTLE_ENDIAN);
        if ((header.get(0) & 0xff) != 0x2f) {
          throw new MalformedImageException();
        }
        int bits = header.getInt(1);
        return new Size((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
      }
      case "VP8X" -> {
        // Flags (4 bytes), then 24-bit canvas width-1 and height-1.
        ByteBuffer canvas = reader.read(24, 6, ByteOrder.LITTLE_ENDIAN);
        return new Size(uint24(canvas, 0) + 1, uint24(canvas, 3) + 1);
      }
      default -> throw new MalformedImageException();
    }
  }

  /** Walks the marker segments up to the first SOFn frame header. */
  private static Size jpeg(Reader reader) throws IOException {
    long position = 2;
    for (int segments = 0; segments < MAX_JPEG_SEGMENTS; segments++) {
      if ((reader.read(position, 1, ByteOrder.BIG_ENDIAN).get(0) & 0xff) != 0xff) {
        throw new MalformedImageException();
      }
      position++;
      int marker;
      do {
        marker = reader.read(position++, 1, ByteOrder.BIG_ENDIAN).get(0) & 0xff;
      } while (marker == 0xff && position < reader.size);
      if (marker == 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        continue; // TEM, RSTn and SOI stand alone.
      }
      if (marker == 0xd9 || marker == 0xda) {
        throw new MalformedImageException(); // EOI or SOS before any frame header.
      }
      int length = Short.toUnsignedInt(reader.read(position, 2, ByteOrder.BIG_ENDIAN).getShort(0));
      if (length < 2) {
        throw new MalformedImageException();
      }
      if (isStartOfFrame(marker)) {
        ByteBuffer frame = reader.read(position + 2, 5, ByteOrder.BIG_ENDIAN);
        return new Size(
            Short.toUnsignedInt(frame.getShort(3)), Short.toUnsignedInt(frame.getShort(1)));
      }
      position += length;
    }
    throw new MalformedImageException();
  }

  private static boolean isStartOfFrame(int marker) {
    return marker >= 0xc0 && marker <= 0xcf && marker != 0xc4 && marker != 0xc8 && marker != 0xcc;
  }

  private static int uint24(ByteBuffer buffer, int offset) {
    return (buffer.get(offset) & 0xff)
        | (buffer.get(offset + 1) & 0xff) << 8
        | (buffer.get(offset + 2) & 0xff) << 16;
  }

  private static String ascii(ByteBuffer buffer, int offset, int length) {
    byte[] bytes = new byte[length];
    buffer.get(offset, bytes);
    return new String(bytes, StandardCharsets.US_ASCII);
  }

  /** Positional, bounds-checked reads. */
  private static final class Reader {
    private final FileChannel channel;
    private final long size;

    Reader(FileChannel channel) throws IOException {
      this.channel = channel;
      this.size = channel.size();
    }

    ByteBuffer read(long position, int length, ByteOrder order) throws IOException {
      if (position < 0 || position + length > size) {
        throw new EOFException();
      }
      ByteBuffer buffer = ByteBuffer.allocate(length).order(order);
      while (buffer.hasRemaining()) {
        if (channel.read(buffer, position + buffer.position()) < 0) {
          throw new EOFException();
        }
      }
      return buffer.flip();
    }
  }

  private static final class MalformedImageException extends IOException {
    private static final long serialVersionUID = 1L;

    MalformedImageException() {
      super("Malformed image header");
    }
  }
}
