package com.chalkandtalk.asset.internal;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class EntityTagsTest {

  private static final String ETAG = "\"abc\"";

  @Test
  void ifNoneMatchUsesWeakComparison() {
    assertThat(EntityTags.anyMatchWeak("\"abc\"", ETAG)).isTrue();
    assertThat(EntityTags.anyMatchWeak("W/\"abc\"", ETAG)).isTrue();
    assertThat(EntityTags.anyMatchWeak("\"x\", \"abc\"", ETAG)).isTrue();
    assertThat(EntityTags.anyMatchWeak("*", ETAG)).isTrue();
    assertThat(EntityTags.anyMatchWeak("\"abd\"", ETAG)).isFalse();
    assertThat(EntityTags.anyMatchWeak("abc", ETAG)).isFalse();
  }

  @Test
  void ifRangeUsesStrongComparisonAndNeverMatchesADate() {
    assertThat(EntityTags.strongMatch("\"abc\"", ETAG)).isTrue();
    assertThat(EntityTags.strongMatch(" \"abc\" ", ETAG)).isTrue();
    assertThat(EntityTags.strongMatch("W/\"abc\"", ETAG)).isFalse();
    assertThat(EntityTags.strongMatch("Wed, 21 Oct 2026 07:28:00 GMT", ETAG)).isFalse();
  }
}
