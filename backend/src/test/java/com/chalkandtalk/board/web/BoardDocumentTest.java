package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.board.internal.BoardService;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@IntegrationTest
class BoardDocumentTest {

  @Autowired MockMvc mvc;
  @Autowired BoardService boardService;
  @Autowired JdbcClient jdbc;

  Session alice;
  String boardId;
  String pageId;

  @BeforeEach
  void board() throws Exception {
    alice = TestUsers.register(mvc);
    boardId = BoardControllerTest.createBoard(mvc, alice, "Doc board");
    pageId = UUID.randomUUID().toString();
  }

  /** A valid v1 document with one page and no elements. */
  static String minimalDocument(String boardId, String pageId) {
    return document(boardId, pageId, "{}");
  }

  static String document(String boardId, String pageId, String elements) {
    return """
    {"schemaVersion":1,"boardId":"%s",
     "pages":{"%s":{"id":"%s","title":"","background":{"color":"#1F3B2D","pattern":"grid"}}},
     "pageOrder":["%s"],"elements":%s,
     "meta":{"createdAt":"2026-11-21T10:00:00Z","updatedAt":"2026-11-21T10:05:00Z"}}
    """
        .formatted(boardId, pageId, pageId, pageId, elements);
  }

  private String stroke(String id, String page) {
    return """
    "%s":{"id":"%s","type":"stroke","pageId":"%s","index":"a0","x":120,"y":80,
          "rotation":0,"opacity":1,"locked":false,"tool":"pen","points":[0,0,0.5],
          "color":"#FFFFFF","size":4,"smoothing":0.5,"isComplete":true}
    """
        .formatted(id, id, page);
  }

  private ResultActions save(String ifMatch, String body) throws Exception {
    var request =
        put("/api/v1/boards/" + boardId + "/document")
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
    if (ifMatch != null) {
      request.header("If-Match", ifMatch);
    }
    return mvc.perform(alice.apply(request));
  }

  @Test
  void saveThenLoadRoundTripsAndIncrementsRevision() throws Exception {
    String elementId = UUID.randomUUID().toString();
    String doc = document(boardId, pageId, "{" + stroke(elementId, pageId) + "}");

    save("\"1\"", doc)
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"2\""))
        .andExpect(jsonPath("$.revision").value(2))
        .andExpect(jsonPath("$.updatedAt").isNotEmpty());

    mvc.perform(alice.apply(get("/api/v1/boards/" + boardId + "/document")))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"2\""))
        .andExpect(content().json(doc));

    mvc.perform(alice.apply(get("/api/v1/boards/" + boardId)))
        .andExpect(jsonPath("$.revision").value(2))
        .andExpect(jsonPath("$.pageCount").value(1));

    Integer bytes =
        jdbc.sql("SELECT content_bytes FROM board_document WHERE board_id = :id")
            .param("id", UUID.fromString(boardId))
            .query(Integer.class)
            .single();
    assertThat(bytes).isEqualTo(doc.getBytes(StandardCharsets.UTF_8).length);
  }

  @Test
  void weakEtagIsAccepted() throws Exception {
    save("W/\"1\"", minimalDocument(boardId, pageId)).andExpect(status().isOk());
  }

  @Test
  void staleRevisionIs412WithCurrentRevision() throws Exception {
    save("\"1\"", minimalDocument(boardId, pageId)).andExpect(status().isOk());
    save("\"1\"", minimalDocument(boardId, pageId))
        .andExpect(status().isPreconditionFailed())
        .andExpect(jsonPath("$.code").value("REVISION_MISMATCH"))
        .andExpect(jsonPath("$.currentRevision").value(2));
  }

  @Test
  void missingIfMatchIs428() throws Exception {
    save(null, minimalDocument(boardId, pageId))
        .andExpect(status().isPreconditionRequired())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
  }

  @Test
  void malformedIfMatchIs400() throws Exception {
    save("*", minimalDocument(boardId, pageId))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  @Test
  void unsupportedSchemaVersionIs422() throws Exception {
    save(
            "\"1\"",
            minimalDocument(boardId, pageId).replace("\"schemaVersion\":1", "\"schemaVersion\":2"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.supportedSchemaVersion").value(1));
  }

  @Test
  void invalidDocumentIs400WithFieldErrorsAndIsNotSaved() throws Exception {
    String elementId = UUID.randomUUID().toString();
    String orphan =
        document(boardId, pageId, "{" + stroke(elementId, UUID.randomUUID().toString()) + "}");
    save("\"1\"", orphan)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value("/elements/" + elementId + "/pageId"));

    mvc.perform(alice.apply(get("/api/v1/boards/" + boardId)))
        .andExpect(jsonPath("$.revision").value(1));
  }

  @Test
  void documentForAnotherBoardIdIs400() throws Exception {
    save("\"1\"", minimalDocument(UUID.randomUUID().toString(), pageId))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("/boardId"));
  }

  @Test
  void invalidJsonIs400() throws Exception {
    save("\"1\"", "{\"schemaVersion\":1,").andExpect(status().isBadRequest());
  }

  @Test
  void nonJsonContentTypeIs415() throws Exception {
    mvc.perform(
            alice
                .apply(put("/api/v1/boards/" + boardId + "/document"))
                .header("If-Match", "\"1\"")
                .contentType(MediaType.TEXT_PLAIN)
                .content("hello"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
  }

  @Test
  void documentOverFiveMegabytesIs413() throws Exception {
    String base = minimalDocument(boardId, pageId).trim();
    // Pad with insignificant whitespace to exactly MAX + 1 bytes: still valid JSON.
    int padding =
        CanvasSchema.MAX_DOCUMENT_BYTES + 1 - base.getBytes(StandardCharsets.UTF_8).length;
    String oversized = base.substring(0, base.length() - 1) + " ".repeat(padding) + "}";
    assertThat(oversized.getBytes(StandardCharsets.UTF_8))
        .hasSize(CanvasSchema.MAX_DOCUMENT_BYTES + 1);

    save("\"1\"", oversized)
        .andExpect(status().isContentTooLarge())
        .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));

    String atLimit = base.substring(0, base.length() - 1) + " ".repeat(padding - 1) + "}";
    save("\"1\"", atLimit).andExpect(status().isOk());
  }

  @Test
  void concurrentSavesWithTheSameRevisionExactlyOneWins() throws Exception {
    UUID owner = alice.userId();
    UUID board = UUID.fromString(boardId);
    byte[] body = minimalDocument(boardId, pageId).getBytes(StandardCharsets.UTF_8);
    int writers = 8;
    CountDownLatch start = new CountDownLatch(1);
    List<Callable<Boolean>> tasks = new ArrayList<>();
    for (int i = 0; i < writers; i++) {
      tasks.add(() -> {
        start.await();
        try {
          boardService.saveDocument(owner, board, 1, body);
          return true;
        } catch (ApiException e) {
          assertThat(e.code()).isEqualTo(ErrorCode.REVISION_MISMATCH);
          assertThat(e.properties()).containsEntry("currentRevision", 2L);
          return false;
        }
      });
    }
    try (ExecutorService pool = Executors.newFixedThreadPool(writers)) {
      List<Future<Boolean>> futures = new ArrayList<>();
      for (Callable<Boolean> task : tasks) {
        futures.add(pool.submit(task));
      }
      start.countDown();
      int successes = 0;
      for (Future<Boolean> future : futures) {
        successes += future.get() ? 1 : 0;
      }
      assertThat(successes).isEqualTo(1);
    }
    assertThat(boardService.getDocument(owner, board).revision()).isEqualTo(2);
  }

  @Test
  void serviceRejectsOtherOwnerWithNotFound() {
    ApiException ex =
        catchThrowableOfType(
            ApiException.class,
            () ->
                boardService.saveDocument(
                    UUID.randomUUID(),
                    UUID.fromString(boardId),
                    1,
                    minimalDocument(boardId, pageId).getBytes(StandardCharsets.UTF_8)));
    assertThat(ex.code()).isEqualTo(ErrorCode.NOT_FOUND);
  }
}
