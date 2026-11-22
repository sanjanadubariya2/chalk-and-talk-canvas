package com.chalkandtalk;

import java.time.ZoneOffset;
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
    SpringApplication.run(ChalkAndTalkApplication.class, args);
  }
}
