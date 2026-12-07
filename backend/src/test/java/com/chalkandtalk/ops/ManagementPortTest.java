package com.chalkandtalk.ops;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

/**
 * System architecture "Metrics": with {@code MANAGEMENT_PORT} set (the {@code metrics} profile),
 * Prometheus metrics are served only on that separate port, which exposes {@code health} and {@code
 * prometheus} and nothing else; the public {@code /actuator/health} stays on the main port.
 */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
      "MANAGEMENT_PORT=0",
      "chalkandtalk.assets.storage.filesystem.root=${java.io.tmpdir}/chalkandtalk-test-assets"
    })
@ActiveProfiles("metrics")
@Import(TestcontainersConfiguration.class)
class ManagementPortTest {

  /** Endpoints that must never be reachable, on either port. */
  static final List<String> FORBIDDEN =
      List.of(
          "/actuator/env",
          "/actuator/heapdump",
          "/actuator/configprops",
          "/actuator/beans",
          "/actuator/mappings",
          "/actuator/loggers",
          "/actuator/threaddump",
          "/actuator/metrics",
          "/actuator/info",
          "/actuator");

  static final HttpClient HTTP = HttpClient.newHttpClient();

  @Value("${local.server.port}")
  int serverPort;

  @Value("${local.management.port}")
  int managementPort;

  @Test
  void theMainPortKeepsThePublicHealthAndNothingElse() throws Exception {
    assertThat(managementPort).isNotEqualTo(serverPort);
    HttpResponse<String> health = get(serverPort, "/actuator/health");
    assertThat(health.statusCode()).isEqualTo(200);
    assertThat(health.body()).isEqualTo("{\"status\":\"UP\"}");
    assertThat(get(serverPort, "/actuator/prometheus").statusCode()).isNotEqualTo(200);
    for (String path : FORBIDDEN) {
      assertThat(get(serverPort, path).statusCode()).as(path).isNotEqualTo(200);
    }
  }

  @Test
  void theManagementPortServesHealthAndPrometheusOnly() throws Exception {
    assertThat(get(managementPort, "/actuator/health").statusCode()).isEqualTo(200);
    HttpResponse<String> metrics = get(managementPort, "/actuator/prometheus");
    assertThat(metrics.statusCode()).isEqualTo(200);
    assertThat(metrics.body()).contains("jvm_memory_used_bytes", "hikaricp_connections");
    for (String path : FORBIDDEN) {
      assertThat(get(managementPort, path).statusCode()).as(path).isNotEqualTo(200);
    }
  }

  private static HttpResponse<String> get(int port, String path) throws Exception {
    return HTTP.send(
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).GET().build(),
        HttpResponse.BodyHandlers.ofString());
  }
}
