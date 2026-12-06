package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.board.CanvasFixtures;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** Revision snapshots, listing, reading and restore (API contract section 4, A3-T6). */
@IntegrationTest
class BoardRevisionTest {

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  Session alice;
  Session bob;
  String boardId;

  @BeforeEach
  void board() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
    String body =
        mvc.perform(
                alice
                    .apply(post("/api/v1/boards"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"Revisions\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    boardId = JsonPath.read(body, "$.id");
  }

  @Test
  void aSaveSnapshotsAtMostOncePerInterval() throws Exception {
    save(1, "first");
    assertThat(snapshotRevisions()).containsExactly(2L);

    save(2, "second"); // within 5 minutes: no snapshot
    save(3, "third");
    assertThat(snapshotRevisions()).containsExactly(2L);

    ageSnapshots();
    save(4, "fourth");
    assertThat(snapshotRevisions()).containsExactly(5L, 2L);
  }

  @Test
  void listsSnapshotsNewestFirstWithPaging() throws Exception {
    save(1, "a");
    ageSnapshots();
    save(2, "b");
    ageSnapshots();
    save(3, "c");

    mvc.perform(alice.apply(get(url("/revisions"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(3))
        .andExpect(jsonPath("$.items[0].revision").value(4))
        .andExpect(jsonPath("$.items[2].revision").value(2))
        .andExpect(jsonPath("$.items[0].createdAt").isNotEmpty())
        .andExpect(jsonPath("$.totalItems").value(3));
    mvc.perform(alice.apply(get(url("/revisions")).param("page", "1").param("size", "2")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].revision").value(2));
  }

  @Test
  void returnsASnapshotsDocument() throws Exception {
    save(1, "kept title");
    String doc =
        mvc.perform(alice.apply(get(url("/revisions/2"))))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Type", MediaType.APPLICATION_JSON_VALUE))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat((String) JsonPath.read(doc, "$.boardId")).isEqualTo(boardId);
    assertThat(doc).contains("kept title");

    mvc.perform(alice.apply(get(url("/revisions/3")))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(get(url("/revisions/0")))).andExpect(status().isBadRequest());
  }

  @Test
  void restoreMakesASnapshotCurrentAndSnapshotsWhatItReplaces() throws Exception {
    save(1, "original"); // revision 2, snapshotted
    save(2, "later edit"); // revision 3, not snapshotted (interval)

    mvc.perform(alice.apply(post(url("/revisions/2/restore"))))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"4\""))
        .andExpect(jsonPath("$.revision").value(4));

    String current =
        mvc.perform(alice.apply(get(url("/document"))))
            .andExpect(header().string("ETag", "\"4\""))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(current).contains("original").doesNotContain("later edit");
    assertThat(snapshotRevisions())
        .as("revision 3 is kept, so the restore can be undone")
        .containsExactly(3L, 2L);
    mvc.perform(alice.apply(get(url("/revisions/3"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.pages.*.title", org.hamcrest.Matchers.contains("later edit")));

    // The restored document saves normally on top of revision 4.
    save(4, "after restore");
  }

  @Test
  void otherUsersAndDeletedBoardsGet404() throws Exception {
    save(1, "secret");

    mvc.perform(bob.apply(get(url("/revisions")))).andExpect(status().isNotFound());
    mvc.perform(bob.apply(get(url("/revisions/2")))).andExpect(status().isNotFound());
    mvc.perform(bob.apply(post(url("/revisions/2/restore")))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(post(url("/revisions/9/restore")))).andExpect(status().isNotFound());

    mvc.perform(alice.apply(delete("/api/v1/boards/" + boardId))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(get(url("/revisions")))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(get(url("/revisions/2")))).andExpect(status().isNotFound());
  }

  private void save(long expectedRevision, String pageTitle) throws Exception {
    String current =
        mvc.perform(alice.apply(get(url("/document"))))
            .andReturn()
            .getResponse()
            .getContentAsString();
    ObjectNode doc = (ObjectNode) CanvasFixtures.JSON.readTree(current);
    for (JsonNode page : doc.get("pages").values()) {
      ((ObjectNode) page).put("title", pageTitle);
    }
    mvc.perform(
            alice
                .apply(put(url("/document")))
                .header("If-Match", "\"" + expectedRevision + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(CanvasFixtures.json(doc)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.revision").value(expectedRevision + 1));
  }

  /** Moves every snapshot of the board 6 minutes into the past, so the next save may take one. */
  private void ageSnapshots() {
    jdbc.sql(
            "UPDATE board_document_revision SET created_at = created_at - interval '6 minutes'"
                + " WHERE board_id = :id")
        .param("id", UUID.fromString(boardId))
        .update();
  }

  private List<Long> snapshotRevisions() {
    return jdbc.sql(
            "SELECT revision FROM board_document_revision WHERE board_id = :id"
                + " ORDER BY revision DESC")
        .param("id", UUID.fromString(boardId))
        .query(Long.class)
        .list();
  }

  private String url(String suffix) {
    return "/api/v1/boards/" + boardId + suffix;
  }
}
