package com.chalkandtalk.asset.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.asset.AssetFixtures;
import com.chalkandtalk.asset.internal.ImageDimensions.Size;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ImageDimensionsTest {

  @TempDir Path dir;

  private Optional<Size> read(byte[] content, DetectedType type) throws IOException {
    Path file = Files.createTempFile(dir, "image", ".bin");
    Files.write(file, content);
    return ImageDimensions.read(file, type);
  }

  @Test
  void readsEveryFormatFromItsHeader() throws IOException {
    assertThat(read(AssetFixtures.png(640, 480), DetectedType.PNG)).contains(new Size(640, 480));
    assertThat(read(AssetFixtures.jpeg(31, 17), DetectedType.JPEG)).contains(new Size(31, 17));
    assertThat(read(AssetFixtures.gif(300, 2), DetectedType.GIF)).contains(new Size(300, 2));
    assertThat(read(AssetFixtures.webpLossy(1920, 1080), DetectedType.WEBP))
        .contains(new Size(1920, 1080));
    assertThat(read(AssetFixtures.webpLossless(16383, 1), DetectedType.WEBP))
        .contains(new Size(16383, 1));
    assertThat(read(AssetFixtures.webpExtended(16777216, 5), DetectedType.WEBP))
        .contains(new Size(16777216, 5));
  }

  @Test
  void skipsJpegSegmentsBeforeTheFrameHeader() throws IOException {
    byte[] jpeg = AssetFixtures.jpeg(40, 30);
    // Insert a 1000-byte APP1 segment straight after SOI.
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    out.write(jpeg, 0, 2);
    out.write(new byte[] {(byte) 0xff, (byte) 0xe1, 0x03, (byte) 0xea});
    out.write(new byte[1000]);
    out.write(jpeg, 2, jpeg.length - 2);
    assertThat(read(out.toByteArray(), DetectedType.JPEG)).contains(new Size(40, 30));
  }

  @Test
  void rejectsTruncatedHeaders() throws IOException {
    for (byte[] file :
        new byte[][] {
          AssetFixtures.png(10, 10), AssetFixtures.gif(10, 10), AssetFixtures.webpLossy(10, 10)
        }) {
      DetectedType type =
          file[0] == (byte) 0x89
              ? DetectedType.PNG
              : file[0] == 'G' ? DetectedType.GIF : DetectedType.WEBP;
      assertThat(read(Arrays.copyOf(file, 9), type)).as(type.mimeType()).isEmpty();
    }
    assertThat(read(new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff}, DetectedType.JPEG))
        .isEmpty();
  }

  @Test
  void rejectsZeroDimensions() throws IOException {
    byte[] png = AssetFixtures.png(4, 4);
    ByteBuffer.wrap(png).putInt(16, 0);
    assertThat(read(png, DetectedType.PNG)).isEmpty();

    byte[] negative = AssetFixtures.png(4, 4);
    ByteBuffer.wrap(negative).putInt(20, -1);
    assertThat(read(negative, DetectedType.PNG)).as("height >= 2^31").isEmpty();
  }

  @Test
  void rejectsAPngWhoseFirstChunkIsNotIhdr() throws IOException {
    byte[] png = AssetFixtures.png(4, 4);
    png[12] = 'X';
    assertThat(read(png, DetectedType.PNG)).isEmpty();
  }

  @Test
  void rejectsHostileJpegSegmentStructures() throws IOException {
    byte[] soi = {(byte) 0xff, (byte) 0xd8};

    // A segment length that points past the end of the file.
    assertThat(read(concat(soi, bytes(0xff, 0xe0, 0xff, 0xff, 0, 0)), DetectedType.JPEG)).isEmpty();
    // A length below the 2-byte minimum (would loop forever if trusted).
    assertThat(read(concat(soi, bytes(0xff, 0xe0, 0x00, 0x00)), DetectedType.JPEG)).isEmpty();
    // Start of scan before any frame header.
    assertThat(read(concat(soi, bytes(0xff, 0xda, 0x00, 0x02)), DetectedType.JPEG)).isEmpty();
    // A non-marker byte where a marker must be.
    assertThat(read(concat(soi, bytes(0x12, 0x34)), DetectedType.JPEG)).isEmpty();

    // More segments than the cap, each tiny: rejected without scanning the whole file.
    ByteArrayOutputStream many = new ByteArrayOutputStream();
    many.write(soi);
    for (int i = 0; i <= ImageDimensions.MAX_JPEG_SEGMENTS; i++) {
      many.write(bytes(0xff, 0xfe, 0x00, 0x02)); // empty COM segment
    }
    many.write(AssetFixtures.jpeg(2, 2), 2, 20);
    assertThat(read(many.toByteArray(), DetectedType.JPEG)).isEmpty();
  }

  @Test
  void rejectsAWebpWithAnUnknownChunkOrBadSignature() throws IOException {
    byte[] unknown = AssetFixtures.webpLossy(10, 10);
    unknown[15] = 'Z';
    assertThat(read(unknown, DetectedType.WEBP)).isEmpty();

    byte[] badStartCode = AssetFixtures.webpLossy(10, 10);
    badStartCode[23] = 0;
    assertThat(read(badStartCode, DetectedType.WEBP)).isEmpty();

    byte[] badSignature = AssetFixtures.webpLossless(10, 10);
    badSignature[20] = 0;
    assertThat(read(badSignature, DetectedType.WEBP)).isEmpty();
  }

  private static byte[] bytes(int... values) {
    byte[] out = new byte[values.length];
    for (int i = 0; i < values.length; i++) {
      out[i] = (byte) values[i];
    }
    return out;
  }

  private static byte[] concat(byte[] a, byte[] b) {
    byte[] out = Arrays.copyOf(a, a.length + b.length);
    System.arraycopy(b, 0, out, a.length, b.length);
    return out;
  }
}
