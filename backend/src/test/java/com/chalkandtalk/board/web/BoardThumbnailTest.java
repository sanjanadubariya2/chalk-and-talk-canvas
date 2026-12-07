package com.chalkandtalk.board.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.matchesRegex;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.asset.AssetFixtures;
import com.jayway.jsonpath.JsonPath;
import java.util.Arrays;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;

/** {@code PUT/DELETE /boards/{id}/thumbnail} (API contract section 4 "Thumbnails", A3-T8). */
@IntegrationTest
class BoardThumbnailTest {

  private static final String CONTENT_URL = "^/api/v1/assets/[0-9a-f-]{36}/content$";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  Session alice;
  Session bob;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
  }

  @Test
  void storesAPngAsAnImageAssetAndReturnsTheBoardWithItsUrl() throws Exception {
    String board = createBoard(alice, "Fractions");
    byte[] png = AssetFixtures.png(320, 200);

    String body =
        upload(alice, board, png, "1")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(board))
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.pageCount").value(1))
            .andExpect(jsonPath("$.thumbnailUrl").value(matchesRegex(CONTENT_URL)))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String url = JsonPath.read(body, "$.thumbnailUrl");

    mvc.perform(alice.apply(get(url)))
        .andExpect(status().isOk())
        .andExpect(content().contentType("image/png"))
        .andExpect(content().bytes(png));
    mvc.perform(alice.apply(get(url.replace("/content", ""))))
        .andExpect(jsonPath("$.kind").value("IMAGE"))
        .andExpect(jsonPath("$.width").value(320))
        .andExpect(jsonPath("$.height").value(200));
    // The URL is owner-checked like every asset.
    mvc.perform(bob.apply(get(url))).andExpect(status().isNotFound());

    mvc.perform(alice.apply(get("/api/v1/boards/" + board)))
        .andExpect(jsonPath("$.thumbnailUrl").value(url));
    mvc.perform(alice.apply(get("/api/v1/boards")))
        .andExpect(jsonPath("$.items[0].id").value(board))
        .andExpect(jsonPath("$.items[0].thumbnailUrl").value(url));
  }

  @Test
  void acceptsWebpAtTheLimits() throws Exception {
    String board = createBoard(alice, "WebP");
    upload(alice, board, AssetFixtures.webpLossy(640, 640), "1")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.thumbnailUrl").isString());
  }

  @Test
  void replacingSoftDeletesThePreviousThumbnailAsset() throws Exception {
    String board = createBoard(alice, "Replace");
    String first = thumbnailUrl(upload(alice, board, AssetFixtures.png(10, 10), "1"));
    // The same revision may be uploaded again (a re-render).
    String second = thumbnailUrl(upload(alice, board, AssetFixtures.png(20, 20), "1"));

    assertThat(second).isNotEqualTo(first);
    mvc.perform(alice.apply(get(first))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(get(second))).andExpect(status().isOk());
    assertThat(assetStatus(first)).isEqualTo("DELETED");
  }

  @Test
  void anOlderRevisionNeverReplacesANewerThumbnail() throws Exception {
    String board = createBoard(alice, "Stale");
    bumpRevision(alice, board, 1);
    bumpRevision(alice, board, 2);
    String newer = thumbnailUrl(upload(alice, board, AssetFixtures.png(10, 10), "3"));
    long assets = assetCount(alice);

    upload(alice, board, AssetFixtures.png(10, 10), "2")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONFLICT"))
        .andExpect(jsonPath("$.reason").value("STALE_THUMBNAIL"));

    // Nothing was stored for the rejected upload, and the newer thumbnail stays.
    assertThat(assetCount(alice)).isEqualTo(assets);
    mvc.perform(alice.apply(get("/api/v1/boards/" + board)))
        .andExpect(jsonPath("$.thumbnailUrl").value(newer));
  }

  @Test
  void rejectsARevisionTheBoardHasNotReached() throws Exception {
    String board = createBoard(alice, "Future");
    upload(alice, board, AssetFixtures.png(10, 10), "2")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value("revision"));
    upload(alice, board, AssetFixtures.png(10, 10), "0")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    upload(alice, board, AssetFixtures.png(10, 10), "abc")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    upload(alice, board, AssetFixtures.png(10, 10), null)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    assertThat(assetCount(alice)).isZero();
  }

  @Test
  void requiresTheFilePart() throws Exception {
    String board = createBoard(alice, "No file");
    mvc.perform(
            multipart(HttpMethod.PUT, thumbnail(board))
                .param("revision", "1")
                .cookie(alice.sessionCookie())
                .with(csrf().asHeader()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  @Test
  void rejectsOtherTypesWith415() throws Exception {
    String board = createBoard(alice, "Types");
    for (byte[] bytes :
        new byte[][] {
          AssetFixtures.jpeg(10, 10),
          AssetFixtures.gif(10, 10),
          AssetFixtures.pdf(1),
          AssetFixtures.ascii("not an image")
        }) {
      upload(alice, board, bytes, "1")
          .andExpect(status().isUnsupportedMediaType())
          .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
    }
    assertThat(assetCount(alice)).isZero();
  }

  @Test
  void rejectsLargeFilesAndDimensionsWith413() throws Exception {
    String board = createBoard(alice, "Large");
    byte[] png = AssetFixtures.png(10, 10);
    byte[] oversized = Arrays.copyOf(png, 256 * 1024 + 1);
    upload(alice, board, oversized, "1")
        .andExpect(status().isContentTooLarge())
        .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
    upload(alice, board, AssetFixtures.png(641, 10), "1")
        .andExpect(status().isContentTooLarge())
        .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
    upload(alice, board, AssetFixtures.webpLossy(10, 641), "1")
        .andExpect(status().isContentTooLarge());
    assertThat(assetCount(alice)).isZero();
  }

  @Test
  void anotherUsersBoardIsNotFound() throws Exception {
    String board = createBoard(alice, "Private");
    upload(bob, board, AssetFixtures.png(10, 10), "1")
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    mvc.perform(bob.apply(delete(thumbnail(board)))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(delete(thumbnail(UUID.randomUUID().toString()))))
        .andExpect(status().isNotFound());
    assertThat(assetCount(bob)).isZero();
  }

  @Test
  void aDeletedBoardIsNotFound() throws Exception {
    String board = createBoard(alice, "Gone");
    mvc.perform(alice.apply(delete("/api/v1/boards/" + board))).andExpect(status().isNoContent());
    upload(alice, board, AssetFixtures.png(10, 10), "1").andExpect(status().isNotFound());
  }

  @Test
  void deleteRemovesTheThumbnailAndIsIdempotent() throws Exception {
    String board = createBoard(alice, "Delete");
    String url = thumbnailUrl(upload(alice, board, AssetFixtures.png(10, 10), "1"));

    mvc.perform(alice.apply(delete(thumbnail(board)))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(get("/api/v1/boards/" + board)))
        .andExpect(jsonPath("$.thumbnailUrl").value(nullValue()));
    assertThat(assetStatus(url)).isEqualTo("DELETED");
    mvc.perform(alice.apply(delete(thumbnail(board)))).andExpect(status().isNoContent());

    // After a delete, any revision the board has reached may be uploaded again.
    upload(alice, board, AssetFixtures.png(10, 10), "1").andExpect(status().isOk());
  }

  @Test
  void deletingTheAssetDirectlyClearsTheUrl() throws Exception {
    String board = createBoard(alice, "Asset deleted");
    String url = thumbnailUrl(upload(alice, board, AssetFixtures.png(10, 10), "1"));

    mvc.perform(alice.apply(delete(url.replace("/content", "")))).andExpect(status().isNoContent());

    mvc.perform(alice.apply(get("/api/v1/boards/" + board)))
        .andExpect(jsonPath("$.thumbnailUrl").value(nullValue()));
    mvc.perform(alice.apply(get("/api/v1/boards")))
        .andExpect(jsonPath("$.items[0].thumbnailUrl").value(nullValue()));
  }

  @Test
  void duplicateDoesNotCopyTheThumbnail() throws Exception {
    String board = createBoard(alice, "Original");
    upload(alice, board, AssetFixtures.png(10, 10), "1").andExpect(status().isOk());

    mvc.perform(alice.apply(post("/api/v1/boards/" + board + "/duplicate")))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.thumbnailUrl").value(nullValue()));
  }

  @Test
  void savingTheDocumentOrRenamingKeepsTheThumbnail() throws Exception {
    String board = createBoard(alice, "Keep");
    String url = thumbnailUrl(upload(alice, board, AssetFixtures.png(10, 10), "1"));

    bumpRevision(alice, board, 1);
    mvc.perform(
            alice
                .apply(patch("/api/v1/boards/" + board))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Renamed\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.thumbnailUrl").value(url));
    mvc.perform(alice.apply(get("/api/v1/boards/" + board)))
        .andExpect(jsonPath("$.revision").value(2))
        .andExpect(jsonPath("$.thumbnailUrl").value(url));
  }

  @Test
  void requiresAuthenticationAndCsrf() throws Exception {
    String board = createBoard(alice, "Auth");
    MockMultipartFile file =
        new MockMultipartFile("file", "t.png", "image/png", AssetFixtures.png(10, 10));
    mvc.perform(multipart(HttpMethod.PUT, thumbnail(board)).file(file).param("revision", "1"))
        .andExpect(status().isForbidden());
    mvc.perform(
            multipart(HttpMethod.PUT, thumbnail(board))
                .file(file)
                .param("revision", "1")
                .with(csrf().asHeader()))
        .andExpect(status().isUnauthorized());
  }

  private ResultActions upload(Session session, String board, byte[] bytes, String revision)
      throws Exception {
    MockMultipartHttpServletRequestBuilder request =
        multipart(HttpMethod.PUT, thumbnail(board))
            .file(new MockMultipartFile("file", "thumbnail.png", "image/png", bytes));
    if (revision != null) {
      request.param("revision", revision);
    }
    return mvc.perform(request.cookie(session.sessionCookie()).with(csrf().asHeader()));
  }

  private static String thumbnailUrl(ResultActions result) throws Exception {
    return JsonPath.read(
        result.andExpect(status().isOk()).andReturn().getResponse().getContentAsString(),
        "$.thumbnailUrl");
  }

  private String assetStatus(String contentUrl) {
    UUID id = UUID.fromString(contentUrl.split("/")[4]);
    return jdbc.sql("SELECT status FROM asset WHERE id = :id")
        .param("id", id)
        .query(String.class)
        .single();
  }

  private long assetCount(Session session) {
    return jdbc.sql("SELECT count(*) FROM asset WHERE owner_id = :owner")
        .param("owner", session.userId())
        .query(Long.class)
        .single();
  }

  /** Saves the current document unchanged, which creates revision {@code current + 1}. */
  private void bumpRevision(Session session, String board, long current) throws Exception {
    String document =
        mvc.perform(session.apply(get("/api/v1/boards/" + board + "/document")))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    mvc.perform(
            session
                .apply(put("/api/v1/boards/" + board + "/document"))
                .header("If-Match", "\"" + current + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(document))
        .andExpect(status().isOk());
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

  private static String thumbnail(String board) {
    return "/api/v1/boards/" + board + "/thumbnail";
  }
}
