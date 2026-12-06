package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.asset.AssetFixtures;
import com.chalkandtalk.board.CanvasFixtures;
import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** {@code POST /boards/{id}/duplicate} (API contract section 4, sharing section 6, A3-T6). */
@IntegrationTest
class BoardDuplicateTest {

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired TransactionTemplate transactions;

  Session alice;
  Session bob;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
  }

  @Test
  void copiesTheCurrentDocumentIntoANewBoardAtRevision1() throws Exception {
    String source = createBoard(alice, "Fractions");
    saveDocument(alice, source, documentReferencing(source, UUID.randomUUID(), UUID.randomUUID()));

    String body =
        mvc.perform(alice.apply(post(boards(source) + "/duplicate")))
            .andExpect(status().isCreated())
            .andExpect(
                header().string("Location", org.hamcrest.Matchers.startsWith("/api/v1/boards/")))
            .andExpect(jsonPath("$.title").value("Copy of Fractions"))
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.pageCount").value(2))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String copy = JsonPath.read(body, "$.id");
    assertThat(copy).isNotEqualTo(source);

    JsonNode original = document(alice, source);
    JsonNode duplicate = document(alice, copy);
    assertThat(duplicate.get("boardId").asString()).isEqualTo(copy);
    assertThat(duplicate.get("pageOrder")).isEqualTo(original.get("pageOrder"));
    assertThat(duplicate.get("elements").propertyNames())
        .containsExactlyInAnyOrderElementsOf(original.get("elements").propertyNames());
    assertThat(CanvasFixtures.element(duplicate, "polygon"))
        .isEqualTo(CanvasFixtures.element(original, "polygon"));

    // The copy is independent: saving it leaves the source alone.
    mvc.perform(
            alice
                .apply(put(boards(copy) + "/document"))
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(CanvasFixtures.json(duplicate)))
        .andExpect(status().isOk());
    mvc.perform(alice.apply(get(boards(source) + "/document")))
        .andExpect(header().string("ETag", "\"2\""));
  }

  @Test
  void acceptsATitleAndValidatesIt() throws Exception {
    String source = createBoard(alice, "Source");
    mvc.perform(
            alice
                .apply(post(boards(source) + "/duplicate"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"  Week 4  \"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.title").value("Week 4"));
    mvc.perform(
            alice
                .apply(post(boards(source) + "/duplicate"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"   \"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    mvc.perform(
            alice
                .apply(post(boards(source) + "/duplicate"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.title").value("Copy of Source"));
  }

  @Test
  void reissuesOwnAssetsAndLeavesForeignReferencesAlone() throws Exception {
    byte[] png = AssetFixtures.png(6, 4);
    UUID image = upload(alice, "photo.png", png);
    UUID pdf = upload(alice, "sheet.pdf", AssetFixtures.pdf(2));
    UUID foreign = upload(bob, "bob.png", AssetFixtures.png(1, 1));

    String source = createBoard(alice, "With assets");
    ObjectNode doc = documentReferencing(source, image, pdf);
    // A third element referencing Bob's asset must not give Alice a copy of it.
    ObjectNode stolen = CanvasFixtures.element(doc, "image").deepCopy();
    stolen.put("id", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9eff").put("index", "z9");
    stolen.put("assetId", foreign.toString());
    ((ObjectNode) doc.get("elements")).set(stolen.get("id").asString(), stolen);
    saveDocument(alice, source, doc);

    String copy =
        JsonPath.read(
            mvc.perform(alice.apply(post(boards(source) + "/duplicate")))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString(),
            "$.id");
    JsonNode duplicate = document(alice, copy);
    UUID newImage =
        UUID.fromString(CanvasFixtures.element(duplicate, "image").get("assetId").asString());
    UUID newPdf =
        UUID.fromString(
            CanvasFixtures.element(duplicate, "custom").get("data").get("assetId").asString());
    assertThat(newImage).isNotIn(image, pdf);
    assertThat(newPdf).isNotIn(image, pdf, newImage);
    assertThat(duplicate.get("elements").get(stolen.get("id").asString()).get("assetId").asString())
        .isEqualTo(foreign.toString());
    assertThat(assetsOwnedBy(alice)).isEqualTo(4); // 2 uploads + 2 re-issued
    assertThat(storageKey(newImage)).isEqualTo(storageKey(image));
    assertThat(storageKey(newPdf)).isEqualTo(storageKey(pdf));

    mvc.perform(alice.apply(get("/api/v1/assets/" + newPdf)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.pageCount").value(2))
        .andExpect(jsonPath("$.originalFilename").value("sheet.pdf"));

    // Deleting the original asset keeps the shared bytes for the copy.
    mvc.perform(alice.apply(delete("/api/v1/assets/" + image))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(get("/api/v1/assets/" + newImage + "/content")))
        .andExpect(status().isOk())
        .andExpect(content().bytes(png));
  }

  @Test
  void skipsDeletedAssets() throws Exception {
    UUID image = upload(alice, "gone.png", AssetFixtures.png(2, 2));
    UUID pdf = upload(alice, "sheet.pdf", AssetFixtures.pdf(1));
    String source = createBoard(alice, "Deleted asset");
    saveDocument(alice, source, documentReferencing(source, image, pdf));
    mvc.perform(alice.apply(delete("/api/v1/assets/" + image))).andExpect(status().isNoContent());

    String copy =
        JsonPath.read(
            mvc.perform(alice.apply(post(boards(source) + "/duplicate")))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString(),
            "$.id");
    assertThat(CanvasFixtures.element(document(alice, copy), "image").get("assetId").asString())
        .isEqualTo(image.toString());
    assertThat(assetsOwnedBy(alice)).isEqualTo(3); // 2 uploads + the PDF re-issued
  }

  @Test
  void waitsForTheAssetDeleteLock() throws Exception {
    UUID image = upload(alice, "locked.png", AssetFixtures.png(3, 3));
    UUID pdf = upload(alice, "locked.pdf", AssetFixtures.pdf(1));
    String source = createBoard(alice, "Locked");
    saveDocument(alice, source, documentReferencing(source, image, pdf));
    String key = storageKey(image);

    CountDownLatch locked = new CountDownLatch(1);
    CountDownLatch release = new CountDownLatch(1);
    Future<?> holder =
        Executors.newVirtualThreadPerTaskExecutor()
            .submit(() ->
                transactions.executeWithoutResult(status -> {
                  jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
                      .param("key", key)
                      .query((rs, row) -> 1)
                      .single();
                  locked.countDown();
                  try {
                    release.await(10, TimeUnit.SECONDS);
                  } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                  }
                }));
    assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

    Future<?> duplicate =
        Executors.newVirtualThreadPerTaskExecutor()
            .submit(() -> {
              mvc.perform(alice.apply(post(boards(source) + "/duplicate")))
                  .andExpect(status().isCreated());
              return null;
            });
    Thread.sleep(500);
    assertThat(duplicate).as("blocked on the storage-key lock").isNotDone();
    release.countDown();
    holder.get(10, TimeUnit.SECONDS);
    duplicate.get(30, TimeUnit.SECONDS);
  }

  @Test
  void otherUsersAndDeletedBoardsGet404() throws Exception {
    String source = createBoard(alice, "Private");
    mvc.perform(bob.apply(post(boards(source) + "/duplicate")))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    mvc.perform(alice.apply(delete(boards(source)))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(post(boards(source) + "/duplicate"))).andExpect(status().isNotFound());
    mvc.perform(post(boards(source) + "/duplicate").with(csrf().asHeader()))
        .andExpect(status().isUnauthorized());
  }

  /**
   * The every-element-type fixture for {@code boardId}, its image and PDF page pointing at assets.
   */
  private static ObjectNode documentReferencing(String boardId, UUID image, UUID pdf) {
    ObjectNode doc = CanvasFixtures.forBoard(CanvasFixtures.everyElementType(), boardId);
    CanvasFixtures.element(doc, "image").put("assetId", image.toString());
    ((ObjectNode) CanvasFixtures.element(doc, "custom").get("data")).put("assetId", pdf.toString());
    return doc;
  }

  private String createBoard(Session session, String title) throws Exception {
    return JsonPath.read(
        mvc.perform(
                session
                    .apply(post("/api/v1/boards"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"" + title + "\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(),
        "$.id");
  }

  private void saveDocument(Session session, String boardId, ObjectNode doc) throws Exception {
    mvc.perform(
            session
                .apply(put(boards(boardId) + "/document"))
                .header("If-Match", "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(CanvasFixtures.json(doc)))
        .andExpect(status().isOk());
  }

  private JsonNode document(Session session, String boardId) throws Exception {
    return CanvasFixtures.JSON.readTree(
        mvc.perform(session.apply(get(boards(boardId) + "/document")))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private UUID upload(Session session, String filename, byte[] bytes) throws Exception {
    String body =
        mvc.perform(
                multipart("/api/v1/assets")
                    .file(
                        new MockMultipartFile("file", filename, "application/octet-stream", bytes))
                    .cookie(session.sessionCookie())
                    .with(csrf().asHeader()))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(JsonPath.read(body, "$.id"));
  }

  private String storageKey(UUID assetId) {
    return jdbc.sql("SELECT storage_key FROM asset WHERE id = :id")
        .param("id", assetId)
        .query(String.class)
        .single();
  }

  private long assetsOwnedBy(Session session) {
    return jdbc.sql("SELECT count(*) FROM asset WHERE owner_id = :owner")
        .param("owner", session.userId())
        .query(Long.class)
        .single();
  }

  private static String boards(String id) {
    return "/api/v1/boards/" + id;
  }
}
