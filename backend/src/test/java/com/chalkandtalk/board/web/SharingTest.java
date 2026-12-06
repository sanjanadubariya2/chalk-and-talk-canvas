package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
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
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** View links, viewer endpoints and Copy board (docs/api-contracts/sharing.md, A3-T9). */
@IntegrationTest
class SharingTest {

  private static final String ORIGIN = "http://localhost:5173";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  Session alice;
  Session bob;
  String boardId;

  /** Each test views from its own client IP, so the per-IP limit never leaks between tests. */
  String clientIp;

  @BeforeEach
  void setUp() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
    boardId = createBoard(alice, "Fractions");
    ThreadLocalRandom random = ThreadLocalRandom.current();
    clientIp = "10." + random.nextInt(256) + "." + random.nextInt(256) + "." + random.nextInt(256);
  }

  // ---- Owner endpoints ----

  @Test
  void createsALinkWhoseTokenIsShownOnceAndStoredOnlyAsAHash() throws Exception {
    MvcResult created =
        mvc.perform(alice.apply(post(links())))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.url").value(startsWith(ORIGIN + "/s/")))
            .andExpect(jsonPath("$.status").value("ACTIVE"))
            .andExpect(jsonPath("$.expiresAt").isEmpty())
            .andExpect(jsonPath("$.revokedAt").isEmpty())
            .andExpect(jsonPath("$.lastAccessedAt").isEmpty())
            .andExpect(jsonPath("$.createdAt").isNotEmpty())
            .andReturn();
    String body = created.getResponse().getContentAsString();
    String token = tokenOf(body);
    assertThat(token).hasSize(43);

    byte[] stored =
        jdbc.sql("SELECT token_hash FROM board_share_link WHERE id = :id")
            .param("id", UUID.fromString(JsonPath.read(body, "$.id")))
            .query(byte[].class)
            .single();
    assertThat(stored).isEqualTo(MessageDigest.getInstance("SHA-256").digest(token.getBytes()));

    String list =
        mvc.perform(alice.apply(get(links())))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(list).doesNotContain(token).doesNotContain("url").doesNotContain("token");
  }

  @Test
  void validatesExpiry() throws Exception {
    Instant now = Instant.now();
    createLink(alice, now.minusSeconds(60).toString())
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value("expiresAt"));
    createLink(alice, now.plus(366, ChronoUnit.DAYS).toString()).andExpect(status().isBadRequest());
    createLink(alice, "not a date").andExpect(status().isBadRequest());
    String expiry = now.plus(7, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();
    createLink(alice, expiry)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.expiresAt").value(expiry));
    mvc.perform(alice.apply(post(links())).contentType(MediaType.APPLICATION_JSON).content("{}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.expiresAt").isEmpty());
  }

  @Test
  void allowsAtMost20ActiveLinksPerBoard() throws Exception {
    String first = null;
    for (int i = 0; i < 20; i++) {
      String body =
          mvc.perform(alice.apply(post(links())))
              .andExpect(status().isCreated())
              .andReturn()
              .getResponse()
              .getContentAsString();
      first = first == null ? JsonPath.read(body, "$.id") : first;
    }
    mvc.perform(alice.apply(post(links())))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONFLICT"))
        .andExpect(jsonPath("$.reason").value("SHARE_LINK_LIMIT"));

    mvc.perform(alice.apply(delete(links() + "/" + first))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(post(links()))).andExpect(status().isCreated());
  }

  @Test
  void revokesOneOrAllLinks() throws Exception {
    String one = createdBody(alice);
    String two = createdBody(alice);
    String oneId = JsonPath.read(one, "$.id");

    mvc.perform(alice.apply(delete(links() + "/" + oneId))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(delete(links() + "/" + oneId)))
        .andExpect(status().isNoContent()); // no-op
    mvc.perform(alice.apply(delete(links() + "/" + UUID.randomUUID())))
        .andExpect(status().isNotFound());
    viewer(get(shared(tokenOf(one)))).andExpect(status().isNotFound());
    viewer(get(shared(tokenOf(two)))).andExpect(status().isOk());

    mvc.perform(alice.apply(get(links())))
        .andExpect(jsonPath("$[0].status").value("ACTIVE"))
        .andExpect(jsonPath("$[1].status").value("REVOKED"))
        .andExpect(jsonPath("$[1].revokedAt").isNotEmpty());

    mvc.perform(alice.apply(delete(links()))).andExpect(status().isNoContent());
    viewer(get(shared(tokenOf(two)))).andExpect(status().isNotFound());
  }

  @Test
  void ownerEndpointsAre404ForOtherUsers() throws Exception {
    String linkId = JsonPath.read(createdBody(alice), "$.id");
    mvc.perform(bob.apply(post(links()))).andExpect(status().isNotFound());
    mvc.perform(bob.apply(get(links()))).andExpect(status().isNotFound());
    mvc.perform(bob.apply(delete(links() + "/" + linkId))).andExpect(status().isNotFound());
    mvc.perform(bob.apply(delete(links()))).andExpect(status().isNotFound());
    mvc.perform(get(links())).andExpect(status().isUnauthorized());
  }

  // ---- Viewer endpoints ----

  @Test
  void viewersReadTheBoardWithoutASession() throws Exception {
    String token = tokenOf(createdBody(alice));

    String body =
        viewer(get(shared(token)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("Fractions"))
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.updatedAt").isNotEmpty())
            .andExpect(header().string("Cache-Control", "private, no-store"))
            .andExpect(header().string("Referrer-Policy", "no-referrer"))
            .andExpect(header().string("X-Robots-Tag", "noindex, nofollow"))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().doesNotExist("Set-Cookie"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(CanvasFixtures.JSON.readTree(body).propertyNames())
        .as("no owner identity")
        .containsExactlyInAnyOrder("title", "revision", "updatedAt");

    viewer(get(shared(token) + "/document"))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"1\""))
        .andExpect(header().string("Cache-Control", "private, no-store"))
        .andExpect(jsonPath("$.boardId").value(boardId));
    // Read-only: there is no PUT, even for a signed-in caller.
    mvc.perform(
            alice
                .apply(put(shared(token) + "/document"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isMethodNotAllowed());

    assertThat(
            jdbc.sql("SELECT last_accessed_at FROM board_share_link WHERE board_id = :b")
                .param("b", UUID.fromString(boardId))
                .query(java.time.OffsetDateTime.class)
                .single())
        .isNotNull();
  }

  @Test
  void everyUnusableTokenGetsTheSame404() throws Exception {
    String revoked = createdBody(alice);
    mvc.perform(alice.apply(delete(links() + "/" + JsonPath.read(revoked, "$.id"))));
    String expired = createdBody(alice);
    jdbc.sql(
            "UPDATE board_share_link SET created_at = now() - interval '2 days',"
                + " expires_at = now() - interval '1 day' WHERE id = :id")
        .param("id", UUID.fromString(JsonPath.read(expired, "$.id")))
        .update();
    String deletedBoard = createBoard(alice, "Deleted");
    String onDeleted = tokenOf(createdBody(alice, deletedBoard));
    mvc.perform(alice.apply(delete("/api/v1/boards/" + deletedBoard)))
        .andExpect(status().isNoContent());

    String[] tokens = {
      tokenOf(revoked), tokenOf(expired), onDeleted, "A".repeat(43), "short", "x".repeat(200)
    };
    String reference = null;
    for (String token : tokens) {
      String problem =
          viewer(get(shared(token)))
              .andExpect(status().isNotFound())
              .andExpect(jsonPath("$.code").value("NOT_FOUND"))
              .andExpect(header().string("Cache-Control", "private, no-store"))
              .andReturn()
              .getResponse()
              .getContentAsString();
      assertThat(problem).doesNotContain(token);
      Map<String, Object> comparable = JsonPath.read(problem, "$");
      comparable.remove("requestId");
      String normalised = comparable.toString();
      reference = reference == null ? normalised : reference;
      assertThat(normalised).as(token).isEqualTo(reference);
    }
    assertThat(
            jdbc.sql(
                    "SELECT count(*) FROM board_share_link l JOIN board b ON b.id = l.board_id"
                        + " WHERE b.id = :b AND l.revoked_at IS NULL")
                .param("b", UUID.fromString(deletedBoard))
                .query(Long.class)
                .single())
        .as("soft delete revokes the board's links")
        .isZero();
  }

  @Test
  void streamsOnlyAssetsTheCurrentDocumentReferences() throws Exception {
    byte[] png = AssetFixtures.png(8, 8);
    UUID image = upload(alice, png);
    UUID pdf = upload(alice, AssetFixtures.pdf(1));
    UUID unreferenced = upload(alice, AssetFixtures.png(2, 2));
    UUID foreign = upload(bob, AssetFixtures.png(3, 3));
    ObjectNode doc = documentReferencing(image, pdf);
    addImage(doc, "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9eff", "z9", foreign);
    saveDocument(doc, 1);
    String token = tokenOf(createdBody(alice));

    viewer(get(sharedAsset(token, image)))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "private, max-age=300"))
        .andExpect(header().string("Referrer-Policy", "no-referrer"))
        .andExpect(header().string("Content-Type", "image/png"))
        .andExpect(content().bytes(png));
    viewer(get(sharedAsset(token, image)).header("Range", "bytes=0-3"))
        .andExpect(status().isPartialContent())
        .andExpect(content().bytes(Arrays.copyOf(png, 4)));
    viewer(get(sharedAsset(token, pdf))).andExpect(status().isOk());

    viewer(get(sharedAsset(token, unreferenced))).andExpect(status().isNotFound());
    // Referenced, but not the board owner's asset.
    viewer(get(sharedAsset(token, foreign))).andExpect(status().isNotFound());

    // Removing the image from the document makes it unreachable through the link.
    ((ObjectNode) doc.get("elements")).remove(CanvasFixtures.ELEMENTS.get("image"));
    saveDocument(doc, 2);
    viewer(get(sharedAsset(token, image))).andExpect(status().isNotFound());
  }

  // ---- Copy board ----

  @Test
  void copiesTheSharedBoardForTheSignedInCaller() throws Exception {
    byte[] png = AssetFixtures.png(5, 5);
    UUID image = upload(alice, png);
    UUID pdf = upload(alice, AssetFixtures.pdf(2));
    saveDocument(documentReferencing(image, pdf), 1);
    String token = tokenOf(createdBody(alice));

    viewer(post(shared(token) + "/copy").with(csrf().asHeader()))
        .andExpect(status().isUnauthorized());
    mvc.perform(bob.apply(post(shared(token) + "/copy")).with(this::fromClientIp))
        .andExpect(status().isCreated());

    String body =
        mvc.perform(bob.apply(post(shared(token) + "/copy")).with(this::fromClientIp))
            .andExpect(status().isCreated())
            .andExpect(header().string("Location", startsWith("/api/v1/boards/")))
            .andExpect(jsonPath("$.title").value("Copy of Fractions"))
            .andExpect(jsonPath("$.revision").value(1))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String copy = JsonPath.read(body, "$.id");

    JsonNode copied =
        CanvasFixtures.JSON.readTree(
            mvc.perform(bob.apply(get("/api/v1/boards/" + copy + "/document")))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(copied.get("boardId").asString()).isEqualTo(copy);
    UUID bobsImage =
        UUID.fromString(CanvasFixtures.element(copied, "image").get("assetId").asString());
    assertThat(bobsImage).isNotEqualTo(image);
    mvc.perform(bob.apply(get("/api/v1/assets/" + bobsImage + "/content")))
        .andExpect(status().isOk())
        .andExpect(content().bytes(png));
    mvc.perform(alice.apply(get("/api/v1/boards/" + copy))).andExpect(status().isNotFound());
    mvc.perform(bob.apply(get("/api/v1/boards/" + copy + "/share-links")))
        .andExpect(jsonPath("$.length()").value(0));

    // Copying your own board through its own link works like Duplicate.
    mvc.perform(alice.apply(post(shared(token) + "/copy")).with(this::fromClientIp))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.title").value("Copy of Fractions"));
  }

  @Test
  void limitsCopiesPerUserPerHour() throws Exception {
    String token = tokenOf(createdBody(alice));
    Session carol = TestUsers.register(mvc);
    for (int i = 0; i < 10; i++) {
      mvc.perform(carol.apply(post(shared(token) + "/copy")).with(this::fromClientIp))
          .andExpect(status().isCreated());
    }
    mvc.perform(carol.apply(post(shared(token) + "/copy")).with(this::fromClientIp))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
        .andExpect(jsonPath("$.limit").value(10))
        .andExpect(jsonPath("$.retryAfterSeconds").isNumber())
        .andExpect(jsonPath("$.resetsAt").isNotEmpty())
        .andExpect(header().exists("Retry-After"));
  }

  @Test
  void limitsViewerRequestsPerClientIp() throws Exception {
    String token = tokenOf(createdBody(alice));
    for (int i = 0; i < 120; i++) {
      viewer(get(shared(token))).andExpect(status().isOk());
    }
    viewer(get(shared(token)))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
        .andExpect(jsonPath("$.limit").value(120))
        .andExpect(header().exists("Retry-After"))
        .andExpect(header().string("Cache-Control", "private, no-store"))
        .andExpect(header().string("X-Robots-Tag", "noindex, nofollow"));
    // Unknown tokens count too, and another IP is unaffected.
    clientIp = "10.255.255.254";
    viewer(get(shared(token))).andExpect(status().isOk());
  }

  @Test
  void forwardedForCannotDodgeTheViewerLimitByDefault() throws Exception {
    String token = tokenOf(createdBody(alice));
    for (int i = 0; i < 120; i++) {
      viewer(get(shared(token)).header("X-Forwarded-For", "203.0.113." + (i % 250 + 1)))
          .andExpect(status().isOk());
    }
    viewer(get(shared(token)).header("X-Forwarded-For", "198.51.100.1"))
        .andExpect(status().isTooManyRequests());
  }

  // ---- Helpers ----

  private org.springframework.mock.web.MockHttpServletRequest fromClientIp(
      org.springframework.mock.web.MockHttpServletRequest request) {
    request.setRemoteAddr(clientIp);
    return request;
  }

  private ResultActions viewer(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request.with(this::fromClientIp));
  }

  private ResultActions createLink(Session session, String expiresAt) throws Exception {
    return mvc.perform(
        session
            .apply(post(links()))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"expiresAt\":\"" + expiresAt + "\"}"));
  }

  private String createdBody(Session session) throws Exception {
    return createdBody(session, boardId);
  }

  private String createdBody(Session session, String board) throws Exception {
    return mvc.perform(session.apply(post("/api/v1/boards/" + board + "/share-links")))
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static String tokenOf(String createdBody) {
    String url = JsonPath.read(createdBody, "$.url");
    return url.substring(url.lastIndexOf('/') + 1);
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

  private ObjectNode documentReferencing(UUID image, UUID pdf) {
    ObjectNode doc = CanvasFixtures.forBoard(CanvasFixtures.everyElementType(), boardId);
    CanvasFixtures.element(doc, "image").put("assetId", image.toString());
    ((ObjectNode) CanvasFixtures.element(doc, "custom").get("data")).put("assetId", pdf.toString());
    return doc;
  }

  private static void addImage(ObjectNode doc, String id, String index, UUID assetId) {
    ObjectNode image = CanvasFixtures.element(doc, "image").deepCopy();
    image.put("id", id).put("index", index).put("assetId", assetId.toString());
    ((ObjectNode) doc.get("elements")).set(id, image);
  }

  private void saveDocument(ObjectNode doc, long expectedRevision) throws Exception {
    mvc.perform(
            alice
                .apply(put("/api/v1/boards/" + boardId + "/document"))
                .header("If-Match", "\"" + expectedRevision + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(CanvasFixtures.json(doc)))
        .andExpect(status().isOk());
  }

  private UUID upload(Session session, byte[] bytes) throws Exception {
    String body =
        mvc.perform(
                multipart("/api/v1/assets")
                    .file(new MockMultipartFile("file", "f.bin", "application/octet-stream", bytes))
                    .cookie(session.sessionCookie())
                    .with(csrf().asHeader()))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(JsonPath.read(body, "$.id"));
  }

  private String links() {
    return "/api/v1/boards/" + boardId + "/share-links";
  }

  private static String shared(String token) {
    return "/api/v1/shared/" + token;
  }

  private static String sharedAsset(String token, UUID assetId) {
    return shared(token) + "/assets/" + assetId + "/content";
  }
}
