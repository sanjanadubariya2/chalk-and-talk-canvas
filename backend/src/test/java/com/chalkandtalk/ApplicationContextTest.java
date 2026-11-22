package com.chalkandtalk;

import static org.assertj.core.api.Assertions.assertThat;

import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.userdetails.UserDetailsService;

@IntegrationTest
class ApplicationContextTest {

  @Autowired ApplicationContext context;
  @Autowired DataSource dataSource;
  @Autowired Flyway flyway;

  @Test
  void contextLoadsAgainstPostgres17() {
    String version =
        new JdbcTemplate(dataSource).queryForObject("show server_version", String.class);
    assertThat(version).startsWith("17.");
  }

  @Test
  void flywayIsConfiguredForTheMigrationFolder() {
    assertThat(flyway.getConfiguration().getLocations())
        .extracting(Object::toString)
        .containsExactly("classpath:db/migration");
  }

  @Test
  void hasNoDefaultInMemoryUser() {
    assertThat(context.getBeanNamesForType(UserDetailsService.class)).isEmpty();
  }
}
