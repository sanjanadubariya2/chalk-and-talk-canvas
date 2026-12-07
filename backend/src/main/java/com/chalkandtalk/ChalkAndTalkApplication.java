package com.chalkandtalk;

import java.time.ZoneOffset;
import java.util.Map;
import java.util.TimeZone;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.modulith.Modulithic;

/** Chalk-and-Talk Canvas backend: a Spring Modulith modular monolith (ADR-001). */
@SpringBootApplication
@ConfigurationPropertiesScan
@Modulithic(sharedModules = "shared")
public class ChalkAndTalkApplication {

  public static void main(String[] args) {
    // All timestamps are UTC (database design section 1). This also stops the PostgreSQL driver
    // from sending a host zone the server may not accept (e.g. the legacy alias Asia/Calcutta).
    TimeZone.setDefault(TimeZone.getTimeZone(ZoneOffset.UTC));
    SpringApplication application = new SpringApplication(ChalkAndTalkApplication.class);
    application.setAdditionalProfiles(additionalProfiles(System.getenv()));
    application.run(args);
  }

  /**
   * {@code metrics} when {@code MANAGEMENT_PORT} is set (application-metrics.yml): Prometheus
   * metrics on that separate port. Otherwise none, and there is no metrics endpoint.
   */
  static String[] additionalProfiles(Map<String, String> environment) {
    String port = environment.get("MANAGEMENT_PORT");
    return port == null || port.isBlank() ? new String[0] : new String[] {"metrics"};
  }
}
