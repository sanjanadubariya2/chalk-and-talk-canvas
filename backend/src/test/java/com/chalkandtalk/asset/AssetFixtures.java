package com.chalkandtalk.asset;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;

/**
 * Test-only file fixtures, generated in memory: real PNG, JPEG and GIF files (ImageIO), real PDFs
 * (PDFBox), and minimal WebP and GLB files built byte by byte from their specifications.
 */
public final class AssetFixtures {

  private AssetFixtures() {}

  public static byte[] png(int width, int height) {
    return imageIo("png", width, height, BufferedImage.TYPE_INT_ARGB);
  }

  public static byte[] jpeg(int width, int height) {
    return imageIo("jpeg", width, height, BufferedImage.TYPE_INT_RGB);
  }

  public static byte[] gif(int width, int height) {
    return imageIo("gif", width, height, BufferedImage.TYPE_INT_RGB);
  }

  /** A lossy WebP header (VP8 chunk) with the given dimensions. */
  public static byte[] webpLossy(int width, int height) {
    ByteBuffer payload = le(10);
    payload.put(new byte[] {0x30, 0x01, 0x00}); // frame tag (key frame)
    payload.put(new byte[] {(byte) 0x9d, 0x01, 0x2a}); // start code
    payload.putShort((short) width);
    payload.putShort((short) height);
    return riffWebp("VP8 ", payload.array());
  }

  /** A lossless WebP header (VP8L chunk) with the given dimensions. */
  public static byte[] webpLossless(int width, int height) {
    ByteBuffer payload = le(5);
    payload.put((byte) 0x2f);
    payload.putInt((width - 1) | (height - 1) << 14);
    return riffWebp("VP8L", payload.array());
  }

  /** An extended WebP header (VP8X chunk) with the given canvas size. */
  public static byte[] webpExtended(int width, int height) {
    ByteBuffer payload = le(10);
    payload.putInt(0); // flags and reserved
    putUint24(payload, width - 1);
    putUint24(payload, height - 1);
    return riffWebp("VP8X", payload.array());
  }

  /** A PDF with {@code pages} blank pages. */
  public static byte[] pdf(int pages) {
    try (PDDocument document = new PDDocument();
        ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      for (int i = 0; i < pages; i++) {
        document.addPage(new PDPage());
      }
      document.save(out);
      return out.toByteArray();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** A one-page PDF that needs a (random) user password to open. */
  public static byte[] passwordProtectedPdf() {
    try (PDDocument document = new PDDocument();
        ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      document.addPage(new PDPage());
      StandardProtectionPolicy policy =
          new StandardProtectionPolicy(
              UUID.randomUUID().toString(), UUID.randomUUID().toString(), new AccessPermission());
      policy.setEncryptionKeyLength(128);
      document.protect(policy);
      document.save(out);
      return out.toByteArray();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** A binary glTF 2.0 file with a minimal JSON chunk. */
  public static byte[] glb() {
    byte[] json = "{\"asset\":{\"version\":\"2.0\"}}  ".getBytes(StandardCharsets.US_ASCII);
    int length = 12 + 8 + json.length;
    ByteBuffer buffer = le(length);
    buffer.put("glTF".getBytes(StandardCharsets.US_ASCII));
    buffer.putInt(2);
    buffer.putInt(length);
    buffer.putInt(json.length);
    buffer.putInt(0x4E4F534A); // "JSON"
    buffer.put(json);
    return buffer.array();
  }

  public static byte[] ascii(String text) {
    return text.getBytes(StandardCharsets.US_ASCII);
  }

  private static byte[] imageIo(String format, int width, int height, int type) {
    BufferedImage image = new BufferedImage(width, height, type);
    try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      if (!ImageIO.write(image, format, out)) {
        throw new IllegalStateException("No ImageIO writer for " + format);
      }
      return out.toByteArray();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static byte[] riffWebp(String fourcc, byte[] payload) {
    int chunkSize = payload.length + (payload.length % 2);
    ByteBuffer buffer = le(12 + 8 + chunkSize);
    buffer.put("RIFF".getBytes(StandardCharsets.US_ASCII));
    buffer.putInt(4 + 8 + chunkSize);
    buffer.put("WEBP".getBytes(StandardCharsets.US_ASCII));
    buffer.put(fourcc.getBytes(StandardCharsets.US_ASCII));
    buffer.putInt(payload.length);
    buffer.put(payload);
    return buffer.array();
  }

  private static void putUint24(ByteBuffer buffer, int value) {
    buffer.put((byte) value).put((byte) (value >> 8)).put((byte) (value >> 16));
  }

  private static ByteBuffer le(int size) {
    return ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN);
  }
}
