package com.chalkandtalk.ops;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * Flyway checks (operations.md "Database migrations"): migrations are named {@code
 * V<nnn>__<module>_<description>.sql}, numbered without gaps, and never edited once released. The
 * last rule is enforced by checksums in {@code src/test/resources/db/migration-checksums.txt}; at
 * startup Flyway also refuses a database whose applied checksums differ ({@code
 * validate-on-migrate}).
 */
class MigrationFilesTest {

  static final Path MIGRATIONS = Path.of("src/main/resources/db/migration");
  static final Path CHECKSUMS = Path.of("src/test/resources/db/migration-checksums.txt");
  static final Pattern NAME =
      Pattern.compile("V(\\d{3})__(identity|board|asset|curriculum|ai|system)_[a-z0-9_]+\\.sql");

  @Test
  void namesFollowTheConventionAndVersionsHaveNoGaps() throws IOException {
    List<String> names = migrationNames();
    assertThat(names).isNotEmpty();
    int expected = 1;
    for (String name : names) {
      Matcher matcher = NAME.matcher(name);
      assertThat(matcher.matches()).as("%s must match %s", name, NAME.pattern()).isTrue();
      assertThat(Integer.parseInt(matcher.group(1))).as(name).isEqualTo(expected++);
    }
  }

  @Test
  void releasedMigrationsAreUnchangedAndEveryMigrationIsListed() throws Exception {
    Map<String, String> locked = new LinkedHashMap<>();
    for (String line : Files.readAllLines(CHECKSUMS, StandardCharsets.UTF_8)) {
      if (!line.isBlank() && !line.startsWith("#")) {
        String[] parts = line.trim().split("\\s+");
        locked.put(parts[0], parts[1]);
      }
    }
    Map<String, String> actual = new TreeMap<>();
    for (String name : migrationNames()) {
      actual.put(name, sha256(MIGRATIONS.resolve(name)));
    }
    assertThat(actual.keySet())
        .as("every migration is listed in %s, and no listed migration was removed", CHECKSUMS)
        .containsExactlyElementsOf(locked.keySet());
    actual.forEach((name, checksum) ->
        assertThat(checksum)
            .as("%s changed after release: write a new migration instead", name)
            .isEqualTo(locked.get(name)));
  }

  private static List<String> migrationNames() throws IOException {
    try (Stream<Path> files = Files.list(MIGRATIONS)) {
      return files.map(p -> p.getFileName().toString()).sorted().toList();
    }
  }

  /** SHA-256 with CRLF normalised to LF, so a Windows checkout gives the same value. */
  static String sha256(Path file) throws IOException, NoSuchAlgorithmException {
    String text = Files.readString(file, StandardCharsets.UTF_8).replace("\r\n", "\n");
    return HexFormat.of()
        .formatHex(
            MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
  }
}
