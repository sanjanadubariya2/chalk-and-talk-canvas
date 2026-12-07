package com.chalkandtalk.ops;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.jayway.jsonpath.JsonPath;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The backup and restore procedure of operations.md, run against the test PostgreSQL 17 with the
 * exact {@code pg_dump} and {@code pg_restore} options of {@code infrastructure/backup/backup.sh}
 * and {@code restore.sh}: a dump of a database with real data restores into an empty database that
 * has the same rows, the same migration history, and passes Flyway validation, so the application
 * starts on it without migrating.
 */
@IntegrationTest
class BackupRestoreTest {

  /** {@code infrastructure/backup/backup.sh}. */
  static final List<String> DUMP_OPTIONS =
      List.of("--format=custom", "--no-owner", "--no-privileges");

  /** {@code infrastructure/backup/restore.sh}. */
  static final List<String> RESTORE_OPTIONS =
      List.of("--no-owner", "--no-privileges", "--exit-on-error", "--single-transaction");

  static final String RESTORED = "chalkandtalk_restored";
  static final String DUMP = "/tmp/chalkandtalk-backup.dump";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired PostgreSQLContainer postgres;

  @AfterEach
  void dropRestoredDatabase() throws Exception {
    run("dropdb", "--if-exists", "--username=" + postgres.getUsername(), RESTORED);
    run("rm", "-f", DUMP);
  }

  @Test
  void aDumpRestoresIntoAnEmptyDatabaseThatPassesFlywayValidation() throws Exception {
    Session teacher = TestUsers.register(mvc);
    String boardId =
        JsonPath.read(
            mvc.perform(
                    teacher
                        .apply(post("/api/v1/boards"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Backed up\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString(),
            "$.id");

    List<String> dump = new ArrayList<>(List.of("pg_dump"));
    dump.addAll(DUMP_OPTIONS);
    dump.addAll(
        List.of(
            "--username=" + postgres.getUsername(),
            "--dbname=" + postgres.getDatabaseName(),
            "--file=" + DUMP));
    assertSucceeded(run(dump.toArray(String[]::new)));
    assertSucceeded(run("createdb", "--username=" + postgres.getUsername(), RESTORED));
    List<String> restore = new ArrayList<>(List.of("pg_restore"));
    restore.addAll(RESTORE_OPTIONS);
    restore.addAll(List.of("--username=" + postgres.getUsername(), "--dbname=" + RESTORED));
    // As in restore.sh, the dump arrives on stdin.
    assertSucceeded(run("sh", "-c", String.join(" ", restore) + " < " + DUMP));

    String url = postgres.getJdbcUrl().replace("/" + postgres.getDatabaseName(), "/" + RESTORED);
    try (Connection restored =
        DriverManager.getConnection(url, postgres.getUsername(), postgres.getPassword())) {
      assertThat(
              single(
                  restored, "SELECT count(*) FROM app_user WHERE id = '" + teacher.userId() + "'"))
          .isEqualTo("1");
      assertThat(
              single(
                  restored,
                  "SELECT content::text FROM board_document WHERE board_id = '"
                      + UUID.fromString(boardId)
                      + "'"))
          .isEqualTo(
              jdbc.sql("SELECT content::text FROM board_document WHERE board_id = :id")
                  .param("id", UUID.fromString(boardId))
                  .query(String.class)
                  .single());
      assertThat(
              single(
                  restored,
                  "SELECT string_agg(version || ':' || checksum, ',' ORDER BY installed_rank)"
                      + " FROM flyway_schema_history"))
          .isEqualTo(
              jdbc.sql(
                      "SELECT string_agg(version || ':' || checksum, ',' ORDER BY installed_rank)"
                          + " FROM flyway_schema_history")
                  .query(String.class)
                  .single());
    }

    Flyway flyway =
        Flyway.configure()
            .dataSource(url, postgres.getUsername(), postgres.getPassword())
            .locations("classpath:db/migration")
            .load();
    flyway.validate();
    MigrateResult migrate = flyway.migrate();
    assertThat(migrate.migrationsExecuted).as("nothing left to migrate").isZero();
  }

  private ExecResult run(String... command) throws Exception {
    return postgres.execInContainer(command);
  }

  private static void assertSucceeded(ExecResult result) {
    assertThat(result.getExitCode()).as(result.getStderr()).isZero();
  }

  private static String single(Connection connection, String sql) throws Exception {
    try (Statement statement = connection.createStatement();
        ResultSet rows = statement.executeQuery(sql)) {
      assertThat(rows.next()).isTrue();
      return rows.getString(1);
    }
  }
}
