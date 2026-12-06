package com.chalkandtalk.board.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Base64;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

class ShareTokensTest {

  @Test
  void tokensAre256BitBase64UrlWithoutPadding() {
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < 1000; i++) {
      String token = ShareTokens.generate();
      assertThat(token).hasSize(43).matches("[A-Za-z0-9_-]{43}");
      assertThat(Base64.getUrlDecoder().decode(token)).hasSize(32);
      assertThat(ShareTokens.isWellFormed(token)).isTrue();
      assertThat(seen.add(token)).isTrue();
    }
  }

  @Test
  void onlyTheShapeOfATokenIsLookedUp() {
    assertThat(ShareTokens.isWellFormed(null)).isFalse();
    assertThat(ShareTokens.isWellFormed("")).isFalse();
    assertThat(ShareTokens.isWellFormed("a".repeat(42))).isFalse();
    assertThat(ShareTokens.isWellFormed("a".repeat(44))).isFalse();
    assertThat(ShareTokens.isWellFormed("a".repeat(42) + "=")).isFalse();
    assertThat(ShareTokens.isWellFormed("a".repeat(42) + "/")).isFalse();
  }

  @Test
  void theStoredValueIsTheSha256() {
    String token = ShareTokens.generate();
    assertThat(ShareTokens.hash(token)).hasSize(32).isEqualTo(ShareTokens.hash(token));
    assertThat(ShareTokens.hash(token)).isNotEqualTo(ShareTokens.hash(ShareTokens.generate()));
  }
}
