package com.chalkandtalk.board.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
class RevisionRetentionJobTest {

  @Autowired MockMvc mvc;
  @Autowired BoardService boards;
  @Autowired RevisionRetentionJob job;
  @Autowired JdbcClient jdbc;

  @Test
  void keepsTheNewest50SnapshotsOfEachBoard() throws Exception {
    Session alice = TestUsers.register(mvc);
    UUID big = boards.create(alice.userId(), "Many snapshots").id();
    UUID small = boards.create(alice.userId(), "Few snapshots").id();
    insertSnapshots(big, 57);
    insertSnapshots(small, 3);

    assertThat(job.prune()).isGreaterThanOrEqualTo(7);

    List<Long> kept = revisions(big);
    assertThat(kept).hasSize(50);
    assertThat(kept.getFirst()).isEqualTo(57);
    assertThat(kept.getLast()).isEqualTo(8);
    assertThat(revisions(small)).hasSize(3);

    assertThat(job.prune()).as("idempotent").isZero();
  }

  private void insertSnapshots(UUID boardId, int count) {
    jdbc.sql(
            """
            INSERT INTO board_document_revision
              (board_id, revision, schema_version, content, created_at, created_by)
            SELECT d.board_id, n, d.schema_version, d.content, now(), NULL
              FROM board_document d, generate_series(1, :count) AS n
             WHERE d.board_id = :boardId
            """)
        .param("boardId", boardId)
        .param("count", count)
        .update();
  }

  private List<Long> revisions(UUID boardId) {
    return jdbc.sql(
            "SELECT revision FROM board_document_revision WHERE board_id = :id"
                + " ORDER BY revision DESC")
        .param("id", boardId)
        .query(Long.class)
        .list();
  }
}
