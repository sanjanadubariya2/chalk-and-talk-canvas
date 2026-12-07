package com.chalkandtalk.ai.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The port of {@code generateKeyBetween(a, null)} from the {@code fractional-indexing} package (AI
 * contract section 7.3 rule 3, section 15 Q7). Expected values are the package's own outputs.
 */
class FractionalIndexTest {

  @Test
  void startsAtA0OnAnEmptyPage() {
    assertThat(FractionalIndex.keyAfter(null)).isEqualTo("a0");
    assertThat(FractionalIndex.keysAfter(null, 3)).containsExactly("a0", "a1", "a2");
  }

  @Test
  void incrementsTheIntegerPartLikeThePackage() {
    assertThat(FractionalIndex.keyAfter("a0")).isEqualTo("a1");
    assertThat(FractionalIndex.keyAfter("a9")).isEqualTo("aA");
    assertThat(FractionalIndex.keyAfter("aZ")).isEqualTo("aa");
    assertThat(FractionalIndex.keyAfter("az")).isEqualTo("b00");
    assertThat(FractionalIndex.keyAfter("b0z")).isEqualTo("b10");
    assertThat(FractionalIndex.keyAfter("Zz")).isEqualTo("a0");
    assertThat(FractionalIndex.keyAfter("Yzz")).isEqualTo("Z0");
    // A fractional part is dropped: the next integer is already greater.
    assertThat(FractionalIndex.keyAfter("a1V")).isEqualTo("a2");
  }

  @Test
  void keysAreStrictlyIncreasingAsPlainStrings() {
    List<String> keys = FractionalIndex.keysAfter("a5", 200);
    assertThat(keys.getFirst()).isEqualTo("a6");
    for (int i = 1; i < keys.size(); i++) {
      assertThat(keys.get(i)).isGreaterThan(keys.get(i - 1));
    }
    assertThat(keys.getFirst()).isGreaterThan("a5");
  }

  @Test
  void rejectsKeysThePackageCouldNotHaveProduced() {
    assertThat(FractionalIndex.isValid("a0")).isTrue();
    assertThat(FractionalIndex.isValid("a1V")).isTrue();
    assertThat(FractionalIndex.isValid("")).isFalse();
    assertThat(FractionalIndex.isValid("a10")).isFalse(); // trailing zero in the fraction
    assertThat(FractionalIndex.isValid("z")).isFalse(); // integer part too short
    assertThat(FractionalIndex.isValid("a-")).isFalse();
    assertThat(FractionalIndex.isValid("0")).isFalse();
    assertThatThrownBy(() -> FractionalIndex.keyAfter("!"))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
