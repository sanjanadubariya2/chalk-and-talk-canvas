package com.chalkandtalk.asset.internal.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.chalkandtalk.asset.internal.storage.ObjectStorage.StoredObject;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Behaviour every {@link ObjectStorage} adapter must have (ADR-007: adapters are swappable). */
abstract class ObjectStorageContractTest {

  @TempDir Path scratch;

  abstract ObjectStorage storage();

  static String newKey() {
    return "assets/" + UUID.randomUUID();
  }

  Path file(byte[] content) throws IOException {
    Path file = Files.createTempFile(scratch, "source", ".bin");
    Files.write(file, content);
    return file;
  }

  static byte[] randomBytes(int size) {
    byte[] bytes = new byte[size];
    new Random(size).nextBytes(bytes);
    return bytes;
  }

  static byte[] readAll(InputStream in) throws IOException {
    try (in) {
      return in.readAllBytes();
    }
  }

  @Test
  void storesAndReadsBack() throws IOException {
    byte[] content = randomBytes(300_000);
    String key = newKey();
    storage().put(key, file(content), "application/pdf");

    assertThat(storage().exists(key)).isTrue();
    assertThat(readAll(storage().open(key, 0, content.length))).isEqualTo(content);
  }

  @Test
  void readsAByteRange() throws IOException {
    byte[] content = randomBytes(10_000);
    String key = newKey();
    storage().put(key, file(content), "image/png");

    assertThat(readAll(storage().open(key, 1234, 100)))
        .isEqualTo(Arrays.copyOfRange(content, 1234, 1334));
    assertThat(readAll(storage().open(key, 9_999, 1))).containsExactly(content[9_999]);
  }

  @Test
  void replacesAnExistingObject() throws IOException {
    String key = newKey();
    storage().put(key, file(randomBytes(50)), "image/png");
    byte[] second = randomBytes(70);
    storage().put(key, file(second), "image/png");
    assertThat(readAll(storage().open(key, 0, 70))).isEqualTo(second);
  }

  @Test
  void deletesAndToleratesMissingObjects() throws IOException {
    String key = newKey();
    storage().put(key, file(randomBytes(10)), "image/gif");
    storage().delete(key);

    assertThat(storage().exists(key)).isFalse();
    storage().delete(key);
    assertThatThrownBy(() -> storage().open(key, 0, 10))
        .isInstanceOf(ObjectStorage.ObjectNotFoundException.class);
  }

  @Test
  void listsKeysUnderAPrefixInOrderAndInPages() throws IOException {
    String prefix = "list-" + UUID.randomUUID() + "/";
    for (String name : new String[] {"c", "a", "b", "d", "e"}) {
      storage().put(prefix + name, file(randomBytes(4)), "image/png");
    }
    storage().put(newKey(), file(randomBytes(4)), "image/png"); // another prefix

    assertThat(keys(storage().list(prefix, null, 10)))
        .containsExactly(prefix + "a", prefix + "b", prefix + "c", prefix + "d", prefix + "e");
    assertThat(keys(storage().list(prefix, null, 2))).containsExactly(prefix + "a", prefix + "b");
    assertThat(keys(storage().list(prefix, prefix + "b", 2)))
        .containsExactly(prefix + "c", prefix + "d");
    assertThat(storage().list(prefix, prefix + "e", 2)).isEmpty();
    assertThat(storage().list("list-" + UUID.randomUUID() + "/", null, 10)).isEmpty();
  }

  @Test
  void listingReportsWhenEachObjectWasWritten() throws IOException {
    String prefix = "listed-at-" + UUID.randomUUID() + "/";
    Instant before = Instant.now().minus(Duration.ofMinutes(5)); // allows for storage clock skew
    storage().put(prefix + "a", file(randomBytes(4)), "image/png");
    Instant after = Instant.now().plus(Duration.ofMinutes(5));

    List<StoredObject> listed = storage().list(prefix, null, 10);

    assertThat(listed).hasSize(1);
    assertThat(listed.getFirst().key()).isEqualTo(prefix + "a");
    assertThat(listed.getFirst().lastModified()).isBetween(before, after);
  }

  private static List<String> keys(List<StoredObject> objects) {
    return objects.stream().map(StoredObject::key).toList();
  }

  @Test
  void rejectsKeysOutsideThePattern() {
    for (String key :
        new String[] {"../escape", "assets/../../x", "/absolute", "Upper", "a//b", "a/", ""}) {
      assertThatThrownBy(() -> storage().exists(key))
          .as(key)
          .isInstanceOf(IllegalArgumentException.class);
    }
  }
}
