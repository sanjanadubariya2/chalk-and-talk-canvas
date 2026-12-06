package com.chalkandtalk.asset.internal;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class FilenameSanitizerTest {

  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "worksheet.pdf|worksheet.pdf",
        "C:\\Users\\teacher\\Desktop\\plan.png|plan.png",
        "/etc/passwd|passwd",
        "../../secret.png|secret.png",
        "..|upload",
        "' . '|upload",
        ".hidden.png|hidden.png",
        "name.png.|name.png",
        "a<b>c:d\"e?g*h;i.png|a_b_c_d_e_g_h_i.png",
        "Fotos von Müller.jpg|Fotos von Müller.jpg",
        "数学 第1課.pdf|数学 第1課.pdf"
      })
  void sanitises(String input, String expected) {
    assertThat(FilenameSanitizer.sanitize(input)).isEqualTo(expected);
  }

  @Test
  void fallsBackForMissingOrEmptyNames() {
    assertThat(FilenameSanitizer.sanitize(null)).isEqualTo("upload");
    assertThat(FilenameSanitizer.sanitize("")).isEqualTo("upload");
    assertThat(FilenameSanitizer.sanitize("dir/")).isEqualTo("upload");
  }

  @Test
  void dropsControlAndBidiCharacters() {
    // U+202E RIGHT-TO-LEFT OVERRIDE disguises "gnp.exe" as "exe.png".
    assertThat(FilenameSanitizer.sanitize("photo\u202Egnp.exe")).isEqualTo("photognp.exe");
    assertThat(FilenameSanitizer.sanitize("a\r\nX-Injected: 1|2.png"))
        .isEqualTo("aX-Injected_ 1_2.png");
    assertThat(FilenameSanitizer.sanitize("zero\u200Bwidth\u0000.png")).isEqualTo("zerowidth.png");
  }

  @Test
  void normalisesToNfc() {
    assertThat(FilenameSanitizer.sanitize("Mu\u0308ller.png")).isEqualTo("M\u00fcller.png");
  }

  @Test
  void truncatesTo255KeepingTheExtension() {
    String result = FilenameSanitizer.sanitize("x".repeat(400) + ".jpeg");
    assertThat(result).hasSize(255).endsWith("x.jpeg");
  }

  @Test
  void neverSplitsASurrogatePair() {
    String emoji = "\uD83D\uDE00"; // two UTF-16 units
    // "ab" puts a high surrogate exactly at the cut point.
    String result = FilenameSanitizer.sanitize("ab" + emoji.repeat(200) + ".png");
    assertThat(result).hasSize(254).endsWith(emoji + ".png");
    assertThat(result.codePoints().noneMatch(cp -> Character.getType(cp) == Character.SURROGATE))
        .isTrue();
  }
}
