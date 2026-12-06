package com.chalkandtalk.board.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/**
 * The backend validates with a build-time copy of {@code
 * contracts/canvas/canvas-document.schema.json} (AR-T2). This test fails if that copy differs from
 * the contract by a single byte, so the schema is never forked.
 */
class CanvasSchemaCopyTest {

  @Test
  void classpathSchemaIsByteForByteTheContractFile() throws IOException {
    String contractFile = System.getProperty("canvasSchema.contractFile");
    assertThat(contractFile).as("canvasSchema.contractFile (set by build.gradle.kts)").isNotNull();
    Path contract = Path.of(contractFile);
    assertThat(contract).isRegularFile();

    byte[] copy;
    try (InputStream in =
        getClass().getClassLoader().getResourceAsStream(CanvasJsonSchema.RESOURCE)) {
      assertThat(in).as(CanvasJsonSchema.RESOURCE + " on the classpath").isNotNull();
      copy = in.readAllBytes();
    }
    assertThat(copy).isEqualTo(Files.readAllBytes(contract));
  }
}
