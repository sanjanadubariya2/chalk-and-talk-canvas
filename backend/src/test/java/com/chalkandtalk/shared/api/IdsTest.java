package com.chalkandtalk.shared.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class IdsTest {

  @Test
  void generatesRfc9562Version7Uuids() {
    UUID id = Ids.newId();
    assertThat(id.version()).isEqualTo(7);
    assertThat(id.variant()).isEqualTo(2);
  }

  @Test
  void embedsTheClockTimestampInTheTop48Bits() {
    Instant at = Instant.parse("2026-11-21T10:00:00.123Z");
    UUID id = Ids.newId(Clock.fixed(at, ZoneOffset.UTC));
    assertThat(id.getMostSignificantBits() >>> 16).isEqualTo(at.toEpochMilli());
  }

  @Test
  void laterIdsSortAfterEarlierOnes() {
    UUID early = Ids.newId(Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC));
    UUID late = Ids.newId(Clock.fixed(Instant.parse("2026-01-01T00:00:01Z"), ZoneOffset.UTC));
    assertThat(early.toString()).isLessThan(late.toString());
  }

  @Test
  void idsAreUnique() {
    Set<UUID> ids = new HashSet<>();
    for (int i = 0; i < 10_000; i++) {
      ids.add(Ids.newId());
    }
    assertThat(ids).hasSize(10_000);
  }
}
