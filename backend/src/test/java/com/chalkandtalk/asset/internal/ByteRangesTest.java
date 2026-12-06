package com.chalkandtalk.asset.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.asset.internal.ByteRanges.Full;
import com.chalkandtalk.asset.internal.ByteRanges.Partial;
import com.chalkandtalk.asset.internal.ByteRanges.Unsatisfiable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class ByteRangesTest {

  private static final long SIZE = 1000;

  @Test
  void servesASingleClosedRange() {
    assertThat(ByteRanges.decide("bytes=0-99", SIZE)).isEqualTo(new Partial(0, 99));
    assertThat(ByteRanges.decide("bytes=500-500", SIZE)).isEqualTo(new Partial(500, 500));
    assertThat(ByteRanges.decide(" BYTES= 10 - 19 ", SIZE)).isEqualTo(new Partial(10, 19));
  }

  @Test
  void clampsTheEndToTheContent() {
    assertThat(ByteRanges.decide("bytes=900-5000", SIZE)).isEqualTo(new Partial(900, 999));
    assertThat(ByteRanges.decide("bytes=900-", SIZE)).isEqualTo(new Partial(900, 999));
    assertThat(ByteRanges.decide("bytes=0-99999999999999999999999", SIZE))
        .isEqualTo(new Partial(0, 999));
  }

  @Test
  void servesSuffixRanges() {
    assertThat(ByteRanges.decide("bytes=-100", SIZE)).isEqualTo(new Partial(900, 999));
    assertThat(ByteRanges.decide("bytes=-5000", SIZE)).isEqualTo(new Partial(0, 999));
  }

  @Test
  void reportsUnsatisfiableRanges() {
    assertThat(ByteRanges.decide("bytes=1000-", SIZE)).isInstanceOf(Unsatisfiable.class);
    assertThat(ByteRanges.decide("bytes=5000-6000", SIZE)).isInstanceOf(Unsatisfiable.class);
    assertThat(ByteRanges.decide("bytes=-0", SIZE)).isInstanceOf(Unsatisfiable.class);
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(
      strings = {
        "",
        "items=0-10",
        "bytes=0-10,20-30",
        "bytes=abc-def",
        "bytes=10-5",
        "bytes=-",
        "bytes=5",
        "bytes=+5-10",
        "bytes=-1-2"
      })
  void ignoresHeadersItDoesNotSupport(String header) {
    assertThat(ByteRanges.decide(header, SIZE)).isInstanceOf(Full.class);
  }

  @Test
  void partialLengthIsInclusive() {
    assertThat(new Partial(10, 19).length()).isEqualTo(10);
  }
}
