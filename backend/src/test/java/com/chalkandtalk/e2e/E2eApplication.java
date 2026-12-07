package com.chalkandtalk.e2e;

import com.chalkandtalk.ChalkAndTalkApplication;
import com.chalkandtalk.TestcontainersConfiguration;
import org.springframework.boot.SpringApplication;

/**
 * The backend for Playwright against the real API (AR-T9, A6-T4): the normal application with the
 * {@code test} and {@code e2e} profiles, a throwaway PostgreSQL 17 from Testcontainers, the
 * test-only stub AI provider with deterministic replies ({@link E2eAiResponder}) and a seeded
 * teacher ({@link E2eSeeder}).
 *
 * <p>It lives in the test sources, so none of it is in the application jar. Start it with {@code
 * ./gradlew bootTestRun} (see {@code docs/modules/backend/e2e.md}). Never point it at a real
 * database: it always uses its own container.
 */
public final class E2eApplication {

  private E2eApplication() {}

  public static void main(String[] args) {
    SpringApplication.from(ChalkAndTalkApplication::main)
        .with(TestcontainersConfiguration.class)
        .withAdditionalProfiles("test", "e2e")
        .run(args);
  }
}
