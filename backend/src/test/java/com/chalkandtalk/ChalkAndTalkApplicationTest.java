package com.chalkandtalk;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;

/** Which profiles {@code main} adds from the environment. */
class ChalkAndTalkApplicationTest {

  @Test
  void theMetricsProfileFollowsManagementPort() {
    assertThat(ChalkAndTalkApplication.additionalProfiles(Map.of())).isEmpty();
    assertThat(ChalkAndTalkApplication.additionalProfiles(Map.of("MANAGEMENT_PORT", " ")))
        .isEmpty();
    assertThat(ChalkAndTalkApplication.additionalProfiles(Map.of("MANAGEMENT_PORT", "9090")))
        .containsExactly("metrics");
  }
}
