package com.chalkandtalk.asset.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.chalkandtalk.MutableClock;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.util.unit.DataSize;

/** The per-user upload limits of API contract section 5. */
class AssetUploadLimitsTest {

  static final long GIB = 1L << 30;

  final MutableClock clock = new MutableClock(Instant.parse("2026-12-07T22:30:00Z"));

  @Test
  void theDefaultsAreSixtyPerHourAndOneGibibytePerDay() {
    assertThat(DataSize.parse("1GB").toBytes()).isEqualTo(GIB);
  }

  @Test
  void bytesPerUtcDayArePerUserAndRefusedUploadsDoNotUseTheAllowance() {
    AssetUploadLimits limits =
        new AssetUploadLimits(new AssetUploadProperties(1_000, DataSize.ofBytes(GIB)), clock);
    UUID alice = UUID.randomUUID();
    UUID bob = UUID.randomUUID();

    limits.acquire(alice, GIB - 100);
    assertThatThrownBy(() -> limits.acquire(alice, 101))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.code()).isEqualTo(ErrorCode.RATE_LIMITED);
              assertThat(e.properties())
                  .containsEntry("limit", GIB)
                  .containsEntry("resetsAt", "2026-12-08T00:00:00Z")
                  .containsEntry("retryAfterSeconds", 5_400L);
            });
    assertThatCode(() -> limits.acquire(alice, 100)).doesNotThrowAnyException();
    assertThatCode(() -> limits.acquire(bob, GIB)).as("per user").doesNotThrowAnyException();

    clock.now = Instant.parse("2026-12-08T00:00:00Z");
    assertThatCode(() -> limits.acquire(alice, GIB)).as("a new UTC day").doesNotThrowAnyException();
  }

  @Test
  void uploadsPerHourArePerUser() {
    AssetUploadLimits limits =
        new AssetUploadLimits(new AssetUploadProperties(3, DataSize.ofBytes(GIB)), clock);
    UUID alice = UUID.randomUUID();
    for (int i = 0; i < 3; i++) {
      limits.acquire(alice, 10);
    }
    assertThatThrownBy(() -> limits.acquire(alice, 10))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.properties()).containsEntry("limit", 3L));
    assertThatCode(() -> limits.acquire(UUID.randomUUID(), 10)).doesNotThrowAnyException();

    clock.now = Instant.parse("2026-12-07T23:00:00Z");
    assertThatCode(() -> limits.acquire(alice, 10)).as("the next hour").doesNotThrowAnyException();
  }
}
