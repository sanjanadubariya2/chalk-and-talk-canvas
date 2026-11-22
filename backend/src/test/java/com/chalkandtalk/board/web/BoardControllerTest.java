package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.board.api.BoardDeleted;
import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@IntegrationTest
@RecordApplicationEvents
class BoardControllerTest {

  @Autowired MockMvc mvc;
  @Autowired ApplicationEvents events;

  Session alice;
  Session bob;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
  }

  @Test
  void createReturnsBoardWithInitialOnePageDocumentAtRevision1() throws Exception {
    String id = createBoard(alice, "Week 3 — Fractions");

    mvc.perform(alice.apply(get("/api/v1/boards/" + id)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("Week 3 — Fractions"))
        .andExpect(jsonPath("$.revision").value(1))
        .andExpect(jsonPath("$.pageCount").value(1))
        .andExpect(jsonPath("$.thumbnailUrl").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.createdAt").isNotEmpty())
        .andExpect(jsonPath("$.updatedAt").isNotEmpty());

    String doc =
        mvc.perform(alice.apply(get("/api/v1/boards/" + id + "/document")))
            .andExpect(status().isOk())
            .andExpect(header().string("ETag", "\"1\""))
            .andExpect(jsonPath("$.schemaVersion").value(1))
            .andExpect(jsonPath("$.boardId").value(id))
            .andExpect(jsonPath("$.pageOrder.length()").value(1))
            .andExpect(jsonPath("$.elements").isMap())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String pageId = JsonPath.read(doc, "$.pageOrder[0]");
    assertThat((String) JsonPath.read(doc, "$.pages['" + pageId + "'].id")).isEqualTo(pageId);
    assertThat((String) JsonPath.read(doc, "$.pages['" + pageId + "'].background.color"))
        .isEqualTo("#FFFFFF");
  }

  @Test
  void createSetsLocationHeader() throws Exception {
    mvc.perform(
            alice
                .apply(post("/api/v1/boards"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Located\"}"))
        .andExpect(status().isCreated())
        .andExpect(
            header().string("Location", org.hamcrest.Matchers.startsWith("/api/v1/boards/")));
  }

  @ParameterizedTest
  @ValueSource(strings = {"{\"title\":\"\"}", "{\"title\":\"   \"}", "{}"})
  void createRejectsBlankTitle(String body) throws Exception {
    mvc.perform(
            alice
                .apply(post("/api/v1/boards"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value("title"));
  }

  @Test
  void createRejectsTitleOver200Characters() throws Exception {
    mvc.perform(
            alice
                .apply(post("/api/v1/boards"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"" + "x".repeat(201) + "\"}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void listIsOwnerScopedNewestFirstPaginatedAndSearchable() throws Exception {
    createBoard(alice, "Algebra 1");
    createBoard(alice, "Geometry");
    String newest = createBoard(alice, "Algebra 2");
    createBoard(bob, "Bob's Algebra");

    mvc.perform(alice.apply(get("/api/v1/boards")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(3))
        .andExpect(jsonPath("$.page").value(0))
        .andExpect(jsonPath("$.size").value(20))
        .andExpect(jsonPath("$.items[0].id").value(newest))
        .andExpect(jsonPath("$.items[0].revision").value(1))
        .andExpect(jsonPath("$.items[0].pageCount").doesNotExist());

    mvc.perform(alice.apply(get("/api/v1/boards?size=2&page=1")))
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.totalItems").value(3));

    mvc.perform(alice.apply(get("/api/v1/boards?q=ALGEBRA")))
        .andExpect(jsonPath("$.totalItems").value(2));
  }

  @Test
  void searchTreatsLikeWildcardsLiterally() throws Exception {
    createBoard(alice, "100% done");
    createBoard(alice, "plain");
    mvc.perform(alice.apply(get("/api/v1/boards").param("q", "%")))
        .andExpect(jsonPath("$.totalItems").value(1));
    mvc.perform(alice.apply(get("/api/v1/boards").param("q", "_")))
        .andExpect(jsonPath("$.totalItems").value(0));
  }

  @ParameterizedTest
  @ValueSource(strings = {"size=0", "size=101", "page=-1", "size=abc"})
  void listRejectsInvalidPagination(String query) throws Exception {
    mvc.perform(alice.apply(get("/api/v1/boards?" + query)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  @Test
  void patchRenamesAndBumpsUpdatedAt() throws Exception {
    String id = createBoard(alice, "Old");
    mvc.perform(
            alice
                .apply(patch("/api/v1/boards/" + id))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"  New  \"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("New"))
        .andExpect(jsonPath("$.pageCount").value(1));

    mvc.perform(
            alice
                .apply(patch("/api/v1/boards/" + id))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("New"));

    mvc.perform(
            alice
                .apply(patch("/api/v1/boards/" + id))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\" \"}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void deleteSoftDeletesAndPublishesBoardDeleted() throws Exception {
    String id = createBoard(alice, "Doomed");
    mvc.perform(alice.apply(delete("/api/v1/boards/" + id))).andExpect(status().isNoContent());

    mvc.perform(alice.apply(get("/api/v1/boards/" + id))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(get("/api/v1/boards/" + id + "/document")))
        .andExpect(status().isNotFound());
    mvc.perform(alice.apply(delete("/api/v1/boards/" + id))).andExpect(status().isNotFound());

    assertThat(events.stream(BoardDeleted.class))
        .singleElement()
        .satisfies(event -> {
          assertThat(event.boardId()).isEqualTo(UUID.fromString(id));
          assertThat(event.ownerId()).isEqualTo(alice.userId());
        });
  }

  @Test
  void anotherUsersBoardIs404ForEveryVerb() throws Exception {
    String id = createBoard(alice, "Private");
    String path = "/api/v1/boards/" + id;
    MockHttpServletRequestBuilder[] requests = {
      get(path),
      patch(path).contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"Hacked\"}"),
      delete(path),
      get(path + "/document"),
      put(path + "/document")
          .header("If-Match", "\"1\"")
          .contentType(MediaType.APPLICATION_JSON)
          .content(BoardDocumentTest.minimalDocument(id, UUID.randomUUID().toString()))
    };
    for (MockHttpServletRequestBuilder request : requests) {
      mvc.perform(bob.apply(request))
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }
    // Still intact for the owner.
    mvc.perform(alice.apply(get(path)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("Private"))
        .andExpect(jsonPath("$.revision").value(1));
  }

  @Test
  void unknownAndMalformedIds() throws Exception {
    mvc.perform(alice.apply(get("/api/v1/boards/" + UUID.randomUUID())))
        .andExpect(status().isNotFound());
    mvc.perform(alice.apply(get("/api/v1/boards/not-a-uuid")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  static String createBoard(MockMvc mvc, Session user, String title) throws Exception {
    String body =
        mvc.perform(
                user.apply(post("/api/v1/boards"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"" + title + "\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JsonPath.read(body, "$.id");
  }

  private String createBoard(Session user, String title) throws Exception {
    return createBoard(mvc, user, title);
  }
}
