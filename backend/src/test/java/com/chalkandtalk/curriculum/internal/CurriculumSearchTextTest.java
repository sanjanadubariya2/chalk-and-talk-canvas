package com.chalkandtalk.curriculum.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.chalkandtalk.shared.api.ApiException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** The query and excerpt rules of {@link CurriculumSearch}, without a database. */
class CurriculumSearchTextTest {

  @Test
  void queriesAreTrimmedSplitOnWhiteSpaceAndDeduplicated() {
    assertThat(CurriculumSearch.words("  plant\tcells \n plant "))
        .containsExactly("plant", "cells");
    assertThat(CurriculumSearch.words("ab")).containsExactly("ab");
    for (String bad : new String[] {null, "", " a ", "x".repeat(201)}) {
      assertThatThrownBy(() -> CurriculumSearch.words(bad))
          .isInstanceOf(ApiException.class)
          .satisfies(e -> assertThat(((ApiException) e).properties()).containsKey("errors"));
    }
  }

  @Test
  void likeWildcardsAndTheEscapeCharacterAreEscaped() {
    assertThat(CurriculumSearch.escapeLike("50%_a\\b")).isEqualTo("50\\%\\_a\\\\b");
  }

  @Test
  void shortTextIsKeptWholeWithWhiteSpaceCollapsed() {
    assertThat(CurriculumSearch.excerpt("  one\n\n two\tthree ", words("two")))
        .isEqualTo("one two three");
  }

  @Test
  void longTextIsCutAroundTheFirstMatchWithinTwoHundredCharacters() {
    String text = "a".repeat(500) + " needle " + "b".repeat(500);
    String excerpt = CurriculumSearch.excerpt(text, words("NEEDLE"));
    assertThat(excerpt).hasSizeLessThanOrEqualTo(200).startsWith("…").endsWith("…");
    assertThat(excerpt).contains("needle");

    String start = CurriculumSearch.excerpt("needle " + "c".repeat(400), words("needle"));
    assertThat(start).startsWith("needle").endsWith("…").hasSizeLessThanOrEqualTo(200);
  }

  @Test
  void aSurrogatePairIsNeverSplit() {
    String emoji = "😀";
    for (int shift = 0; shift < 4; shift++) {
      String text = "x".repeat(shift) + emoji.repeat(150) + " needle " + emoji.repeat(150);
      String excerpt = CurriculumSearch.excerpt(text, words("needle"));
      assertThat(excerpt).hasSizeLessThanOrEqualTo(200);
      String body = excerpt.replace("…", "");
      assertThat(Character.isLowSurrogate(body.charAt(0))).isFalse();
      assertThat(Character.isHighSurrogate(body.charAt(body.length() - 1))).isFalse();
    }
  }

  @Test
  void theMatchedFieldIsTheFirstHoldingEveryWordElseTheFirstHoldingAny() {
    Map<String, String> lesson = new LinkedHashMap<>();
    lesson.put("title", "Leaves");
    lesson.put("objectives", "Name the parts of a leaf");
    lesson.put("notes", "Leaf parts: stem, vein");
    assertThat(CurriculumSearch.matchedField(lesson, words("leaf", "vein"))).isEqualTo("notes");
    assertThat(CurriculumSearch.matchedField(lesson, words("parts"))).isEqualTo("objectives");
    assertThat(CurriculumSearch.matchedField(lesson, words("leaves", "vein"))).isEqualTo("title");
  }

  private static List<Pattern> words(String... words) {
    return List.of(words).stream()
        .map(w -> Pattern.compile(Pattern.quote(w), Pattern.CASE_INSENSITIVE))
        .toList();
  }
}
