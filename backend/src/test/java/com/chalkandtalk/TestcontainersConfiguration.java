package com.chalkandtalk;

import java.util.UUID;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** PostgreSQL 17 for integration tests. Credentials are random per run; nothing is hardcoded. */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

  @Bean
  @ServiceConnection
  PostgreSQLContainer postgres() {
    return new PostgreSQLContainer("postgres:17")
        .withDatabaseName("chalkandtalk")
        .withUsername("cat_" + randomToken().substring(0, 8))
        .withPassword(randomToken());
  }

  private static String randomToken() {
    return UUID.randomUUID().toString().replace("-", "");
  }
}
