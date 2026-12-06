package com.chalkandtalk.asset.internal;

import static com.chalkandtalk.asset.AssetFixtures.ascii;
import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.asset.AssetFixtures;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ContentSnifferTest {

  private static Optional<DetectedType> sniff(byte[] file) {
    return ContentSniffer.sniff(
        Arrays.copyOf(file, Math.min(file.length, ContentSniffer.HEAD_BYTES)), file.length);
  }

  @Test
  void recognisesEveryAllowListedType() {
    assertThat(sniff(AssetFixtures.png(3, 2))).contains(DetectedType.PNG);
    assertThat(sniff(AssetFixtures.jpeg(3, 2))).contains(DetectedType.JPEG);
    assertThat(sniff(AssetFixtures.gif(3, 2))).contains(DetectedType.GIF);
    assertThat(sniff(AssetFixtures.webpLossy(3, 2))).contains(DetectedType.WEBP);
    assertThat(sniff(AssetFixtures.webpLossless(3, 2))).contains(DetectedType.WEBP);
    assertThat(sniff(AssetFixtures.pdf(1))).contains(DetectedType.PDF);
    assertThat(sniff(AssetFixtures.glb())).contains(DetectedType.GLB);
  }

  @Test
  void typesMapToTheDatabaseAllowList() {
    assertThat(DetectedType.PNG.mimeType()).isEqualTo("image/png");
    assertThat(DetectedType.JPEG.mimeType()).isEqualTo("image/jpeg");
    assertThat(DetectedType.GIF.mimeType()).isEqualTo("image/gif");
    assertThat(DetectedType.WEBP.mimeType()).isEqualTo("image/webp");
    assertThat(DetectedType.PDF).isEqualTo(new DetectedType(AssetKind.PDF, "application/pdf"));
    assertThat(DetectedType.GLB)
        .isEqualTo(new DetectedType(AssetKind.MODEL_3D, "model/gltf-binary"));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>",
        "<?xml version=\"1.0\"?><svg/>",
        "<!DOCTYPE html><html><body>hi</body></html>",
        "PK\u0003\u0004 zip archive",
        "plain text that claims to be an image",
        "",
        "%PD",
        "GIF8",
        "RIFF\u0000\u0000\u0000\u0000WAVEfmt "
      })
  void rejectsEverythingElse(String content) {
    assertThat(sniff(ascii(content))).isEmpty();
  }

  @Test
  void rejectsAGlbWhoseHeaderDisagreesWithTheFile() {
    byte[] glb = AssetFixtures.glb();

    byte[] wrongVersion = glb.clone();
    ByteBuffer.wrap(wrongVersion).order(ByteOrder.LITTLE_ENDIAN).putInt(4, 1);
    assertThat(sniff(wrongVersion)).isEmpty();

    byte[] truncated = Arrays.copyOf(glb, glb.length - 1);
    assertThat(sniff(truncated)).as("declared length != file size").isEmpty();

    byte[] binFirst = glb.clone();
    ByteBuffer.wrap(binFirst).order(ByteOrder.LITTLE_ENDIAN).putInt(16, 0x004E4942);
    assertThat(sniff(binFirst)).as("first chunk must be JSON").isEmpty();

    byte[] oversizedChunk = glb.clone();
    ByteBuffer.wrap(oversizedChunk).order(ByteOrder.LITTLE_ENDIAN).putInt(12, Integer.MAX_VALUE);
    assertThat(sniff(oversizedChunk)).isEmpty();
  }

  @Test
  void aPngSignatureWinsOverWhatFollows() {
    byte[] png = AssetFixtures.png(1, 1);
    assertThat(sniff(png)).contains(DetectedType.PNG);
    byte[] corrupted = png.clone();
    corrupted[1] = 'X';
    assertThat(sniff(corrupted)).isEmpty();
  }
}
