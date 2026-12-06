package com.chalkandtalk.asset.internal.storage;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class FilesystemObjectStorageTest extends ObjectStorageContractTest {

  @TempDir Path root;

  private FilesystemObjectStorage storage;

  @BeforeEach
  void setUp() throws IOException {
    storage = new FilesystemObjectStorage(root.resolve("objects"));
  }

  @Override
  ObjectStorage storage() {
    return storage;
  }

  @Test
  void keepsObjectsUnderTheRootAndLeavesNoTemporaryFiles() throws IOException {
    String key = newKey();
    storage.put(key, file(randomBytes(64)), "image/png");

    assertThat(root.resolve("objects").resolve(key)).isRegularFile();
    try (Stream<Path> files = Files.walk(root.resolve("objects"))) {
      assertThat(files.filter(Files::isRegularFile)).hasSize(1);
    }
  }
}
