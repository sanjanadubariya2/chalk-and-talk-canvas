package com.chalkandtalk.asset.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.asset.AssetFixtures;
import com.chalkandtalk.asset.internal.storage.ObjectStorage;
import com.jayway.jsonpath.JsonPath;
import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;

@IntegrationTest
class AssetControllerTest {

  private static final String ASSETS = "/api/v1/assets";

  @Autowired MockMvc mvc;
  @Autowired ObjectStorage storage;
  @Autowired JdbcClient jdbc;

  Session alice;
  Session bob;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
  }

  static Stream<Arguments> allowListedFiles() {
    return Stream.of(
        Arguments.of("photo.png", AssetFixtures.png(64, 48), "IMAGE", "image/png", 64, 48, null),
        Arguments.of("photo.jpg", AssetFixtures.jpeg(33, 21), "IMAGE", "image/jpeg", 33, 21, null),
        Arguments.of("anim.gif", AssetFixtures.gif(5, 7), "IMAGE", "image/gif", 5, 7, null),
        Arguments.of(
            "pic.webp", AssetFixtures.webpLossy(800, 600), "IMAGE", "image/webp", 800, 600, null),
        Arguments.of(
            "worksheet.pdf", AssetFixtures.pdf(3), "PDF", "application/pdf", null, null, 3),
        Arguments.of(
            "cube.glb", AssetFixtures.glb(), "MODEL_3D", "model/gltf-binary", null, null, null));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("allowListedFiles")
  void uploadsEveryAllowListedType(
      String filename,
      byte[] bytes,
      String kind,
      String mimeType,
      Integer width,
      Integer height,
      Integer pageCount)
      throws Exception {
    String body =
        upload(alice, filename, "application/octet-stream", bytes)
            .andExpect(status().isCreated())
            .andExpect(header().string("Location", startsWith(ASSETS + "/")))
            .andExpect(jsonPath("$.kind").value(kind))
            .andExpect(jsonPath("$.mimeType").value(mimeType))
            .andExpect(jsonPath("$.byteSize").value(bytes.length))
            .andExpect(jsonPath("$.originalFilename").value(filename))
            .andExpect(jsonPath("$.status").value("READY"))
            .andExpect(jsonPath("$.width").value((Object) width))
            .andExpect(jsonPath("$.height").value((Object) height))
            .andExpect(jsonPath("$.pageCount").value((Object) pageCount))
            .andExpect(jsonPath("$.createdAt").isNotEmpty())
            .andExpect(jsonPath("$.storageKey").doesNotExist())
            .andExpect(jsonPath("$.sha256").doesNotExist())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String id = JsonPath.read(body, "$.id");
    assertThat((String) JsonPath.read(body, "$.contentUrl"))
        .isEqualTo(ASSETS + "/" + id + "/content");

    mvc.perform(alice.apply(get(ASSETS + "/" + id)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(id))
        .andExpect(jsonPath("$.mimeType").value(mimeType));
    mvc.perform(alice.apply(get(ASSETS + "/" + id + "/content")))
        .andExpect(status().isOk())
        .andExpect(header().string("Content-Type", mimeType))
        .andExpect(content().bytes(bytes));

    assertThat(
            jdbc.sql("SELECT sha256 FROM asset WHERE id = :id")
                .param("id", UUID.fromString(id))
                .query(String.class)
                .single())
        .isEqualTo(sha256(bytes));
  }

  @Test
  void ignoresTheClientContentTypeAndFilenameExtension() throws Exception {
    upload(alice, "notes.pdf", "application/pdf", AssetFixtures.png(2, 2))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.mimeType").value("image/png"))
        .andExpect(jsonPath("$.kind").value("IMAGE"));
  }

  @Test
  void rejectsFilesOutsideTheAllowList() throws Exception {
    byte[] svg = AssetFixtures.ascii("<svg xmlns=\"http://www.w3.org/2000/svg\"><script/></svg>");
    upload(alice, "image.png", "image/png", svg)
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
    upload(alice, "page.html", "text/html", AssetFixtures.ascii("<!DOCTYPE html><p>x</p>"))
        .andExpect(status().isUnsupportedMediaType());
    upload(alice, "empty.png", "image/png", new byte[0])
        .andExpect(status().isUnsupportedMediaType());
    assertThat(assetCount(alice)).isZero();
  }

  @Test
  void rejectsFilesWhoseContentDoesNotMatchTheirSignature() throws Exception {
    upload(alice, "broken.pdf", "application/pdf", AssetFixtures.ascii("%PDF-1.7 garbage"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
    upload(alice, "locked.pdf", "application/pdf", AssetFixtures.passwordProtectedPdf())
        .andExpect(status().isUnsupportedMediaType());
    upload(alice, "short.png", "image/png", Arrays.copyOf(AssetFixtures.png(4, 4), 12))
        .andExpect(status().isUnsupportedMediaType());
    assertThat(assetCount(alice)).isZero();
  }

  @Test
  void enforcesTheImageSizeLimit() throws Exception {
    // A valid PNG header padded past 20 MB: the limit is checked after sniffing.
    byte[] header = AssetFixtures.png(10, 10);
    ByteBuffer big = ByteBuffer.allocate(20 * 1024 * 1024 + 1);
    big.put(header, 0, 33);
    upload(alice, "huge.png", "image/png", big.array())
        .andExpect(status().isContentTooLarge())
        .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
    assertThat(assetCount(alice)).isZero();
  }

  @Test
  void enforcesTheFiftyMegapixelCapFromTheHeader() throws Exception {
    // Only the header is read, so a tiny file can declare huge dimensions.
    upload(alice, "wide.png", "image/png", pngDeclaring(10_000, 5_001))
        .andExpect(status().isContentTooLarge())
        .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
    upload(alice, "canvas.webp", "image/webp", AssetFixtures.webpExtended(16_384, 16_384))
        .andExpect(status().isContentTooLarge());
    assertThat(assetCount(alice)).isZero();

    upload(alice, "limit.png", "image/png", pngDeclaring(10_000, 5_000))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.width").value(10_000))
        .andExpect(jsonPath("$.height").value(5_000));
  }

  @Test
  void requiresTheFilePart() throws Exception {
    mvc.perform(
            authenticated(
                alice,
                multipart(ASSETS)
                    .file(new MockMultipartFile("other", "a.png", "image/png", new byte[] {1}))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    mvc.perform(alice.apply(post(ASSETS)).contentType(MediaType.APPLICATION_JSON).content("{}"))
        .andExpect(status().isUnsupportedMediaType());
  }

  @Test
  void sanitisesTheStoredFilename() throws Exception {
    upload(alice, "../../evil<script>‮.png", "image/png", AssetFixtures.png(1, 1))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.originalFilename").value("evil_script_.png"));
  }

  @Test
  void servesContentWithTheContractHeaders() throws Exception {
    byte[] pdf = AssetFixtures.pdf(1);
    String id = uploadId(alice, "Übung 1.pdf", pdf);

    mvc.perform(alice.apply(get(ASSETS + "/" + id + "/content")))
        .andExpect(status().isOk())
        .andExpect(header().string("Content-Type", "application/pdf"))
        .andExpect(header().string("Content-Length", String.valueOf(pdf.length)))
        .andExpect(header().string("Cache-Control", "private, max-age=31536000, immutable"))
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andExpect(header().string("ETag", "\"" + sha256(pdf) + "\""))
        .andExpect(header().string("Accept-Ranges", "bytes"))
        .andExpect(
            header()
                .string(
                    "Content-Disposition",
                    "inline; filename=\"Uebung 1.pdf\";" + " filename*=UTF-8''%C3%9Cbung%201.pdf"))
        .andExpect(content().bytes(pdf));
  }

  @Test
  void servesByteRanges() throws Exception {
    byte[] png = AssetFixtures.png(200, 200);
    String id = uploadId(alice, "range.png", png);
    String url = ASSETS + "/" + id + "/content";
    int size = png.length;

    mvc.perform(alice.apply(get(url)).header("Range", "bytes=0-9"))
        .andExpect(status().isPartialContent())
        .andExpect(header().string("Content-Range", "bytes 0-9/" + size))
        .andExpect(header().string("Content-Length", "10"))
        .andExpect(header().string("Content-Type", "image/png"))
        .andExpect(content().bytes(Arrays.copyOfRange(png, 0, 10)));

    mvc.perform(alice.apply(get(url)).header("Range", "bytes=-5"))
        .andExpect(status().isPartialContent())
        .andExpect(
            header().string("Content-Range", "bytes " + (size - 5) + "-" + (size - 1) + "/" + size))
        .andExpect(content().bytes(Arrays.copyOfRange(png, size - 5, size)));

    mvc.perform(alice.apply(get(url)).header("Range", "bytes=" + size + "-"))
        .andExpect(status().isRequestedRangeNotSatisfiable())
        .andExpect(header().string("Content-Range", "bytes */" + size));

    mvc.perform(alice.apply(get(url)).header("Range", "bytes=0-1,4-5"))
        .andExpect(status().isOk())
        .andExpect(content().bytes(png));
  }

  @Test
  void honoursConditionalHeaders() throws Exception {
    byte[] gif = AssetFixtures.gif(20, 20);
    String id = uploadId(alice, "c.gif", gif);
    String url = ASSETS + "/" + id + "/content";
    String etag = "\"" + sha256(gif) + "\"";

    mvc.perform(alice.apply(get(url)).header("If-None-Match", etag))
        .andExpect(status().isNotModified())
        .andExpect(header().string("ETag", etag))
        .andExpect(content().bytes(new byte[0]));

    mvc.perform(alice.apply(get(url)).header("Range", "bytes=2-3").header("If-Range", etag))
        .andExpect(status().isPartialContent())
        .andExpect(content().bytes(Arrays.copyOfRange(gif, 2, 4)));

    mvc.perform(alice.apply(get(url)).header("Range", "bytes=2-3").header("If-Range", "\"stale\""))
        .andExpect(status().isOk())
        .andExpect(content().bytes(gif));
  }

  @Test
  void headSendsHeadersOnly() throws Exception {
    byte[] png = AssetFixtures.png(3, 3);
    String id = uploadId(alice, "h.png", png);
    mvc.perform(alice.apply(head(ASSETS + "/" + id + "/content")))
        .andExpect(status().isOk())
        .andExpect(header().string("Content-Length", String.valueOf(png.length)))
        .andExpect(content().bytes(new byte[0]));
  }

  @Test
  void otherUsersAndUnknownIdsGet404() throws Exception {
    String id = uploadId(alice, "private.png", AssetFixtures.png(2, 2));

    mvc.perform(bob.apply(get(ASSETS + "/" + id)))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    mvc.perform(bob.apply(get(ASSETS + "/" + id + "/content"))).andExpect(status().isNotFound());
    mvc.perform(bob.apply(delete(ASSETS + "/" + id))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(get(ASSETS + "/" + UUID.randomUUID())))
        .andExpect(status().isNotFound());
    mvc.perform(alice.apply(get(ASSETS + "/not-a-uuid"))).andExpect(status().isBadRequest());

    mvc.perform(alice.apply(get(ASSETS + "/" + id))).andExpect(status().isOk());
  }

  @Test
  void deleteMarksTheAssetDeletedAndRemovesTheObject() throws Exception {
    String id = uploadId(alice, "gone.png", AssetFixtures.png(2, 2));
    String key = storageKey(id);
    assertThat(storage.exists(key)).isTrue();

    mvc.perform(alice.apply(delete(ASSETS + "/" + id))).andExpect(status().isNoContent());

    assertThat(assetStatus(id)).isEqualTo("DELETED");
    assertThat(storage.exists(key)).isFalse();
    mvc.perform(alice.apply(get(ASSETS + "/" + id))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(get(ASSETS + "/" + id + "/content"))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(delete(ASSETS + "/" + id))).andExpect(status().isNotFound());
  }

  @Test
  void keepsASharedObjectUntilItsLastLiveReferenceIsDeleted() throws Exception {
    byte[] png = AssetFixtures.png(9, 9);
    String original = uploadId(alice, "shared.png", png);
    String key = storageKey(original);
    // What Copy board (A3-T9) will do: a new row for another owner pointing at the same object.
    UUID copy = UUID.randomUUID();
    jdbc.sql(
            """
            INSERT INTO asset (id, owner_id, kind, mime_type, byte_size, sha256, storage_key,
                               original_filename, status, width, height, page_count, created_at)
            SELECT :copy, :bob, kind, mime_type, byte_size, sha256, storage_key,
                   original_filename, status, width, height, page_count, now()
            FROM asset WHERE id = :original
            """)
        .param("copy", copy)
        .param("bob", bob.userId())
        .param("original", UUID.fromString(original))
        .update();

    mvc.perform(alice.apply(delete(ASSETS + "/" + original))).andExpect(status().isNoContent());
    assertThat(storage.exists(key)).as("still referenced by the copy").isTrue();
    mvc.perform(bob.apply(get(ASSETS + "/" + copy + "/content")))
        .andExpect(status().isOk())
        .andExpect(content().bytes(png));

    mvc.perform(bob.apply(delete(ASSETS + "/" + copy))).andExpect(status().isNoContent());
    assertThat(storage.exists(key)).isFalse();
  }

  @Test
  void requiresAuthenticationAndAHeaderCsrfToken() throws Exception {
    String id = uploadId(alice, "auth.png", AssetFixtures.png(2, 2));
    MockMultipartFile file =
        new MockMultipartFile("file", "a.png", "image/png", AssetFixtures.png(1, 1));

    mvc.perform(get(ASSETS + "/" + id))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    mvc.perform(get(ASSETS + "/" + id + "/content")).andExpect(status().isUnauthorized());
    mvc.perform(multipart(ASSETS).file(file).with(csrf().asHeader()))
        .andExpect(status().isUnauthorized());

    mvc.perform(multipart(ASSETS).file(file).cookie(alice.sessionCookie()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("CSRF_INVALID"));
    // A token in the _csrf form field is not accepted: only the X-XSRF-TOKEN header is read.
    mvc.perform(multipart(ASSETS).file(file).cookie(alice.sessionCookie()).with(csrf()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("CSRF_INVALID"));
    mvc.perform(delete(ASSETS + "/" + id).cookie(alice.sessionCookie()))
        .andExpect(status().isForbidden());
    assertThat(assetCount(alice)).isEqualTo(1);
  }

  @Test
  void uploadsAreLimitedPerUserPerHour() throws Exception {
    // API section 5: 60 uploads per user per hour by default, then 429 with the CC-2 members.
    byte[] png = AssetFixtures.png(2, 2);
    for (int i = 0; i < 60; i++) {
      upload(alice, "p" + i + ".png", "image/png", png).andExpect(status().isCreated());
    }
    upload(alice, "one-more.png", "image/png", png)
        .andExpect(status().isTooManyRequests())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
        .andExpect(jsonPath("$.limit").value(60))
        .andExpect(jsonPath("$.retryAfterSeconds").isNumber())
        .andExpect(jsonPath("$.resetsAt").isString())
        .andExpect(header().exists("Retry-After"));
    // Counted per user: Bob is unaffected.
    upload(bob, "bob.png", "image/png", png).andExpect(status().isCreated());
  }

  private ResultActions upload(Session session, String filename, String contentType, byte[] bytes)
      throws Exception {
    return mvc.perform(
        authenticated(
            session,
            multipart(ASSETS).file(new MockMultipartFile("file", filename, contentType, bytes))));
  }

  private String uploadId(Session session, String filename, byte[] bytes) throws Exception {
    String body =
        upload(session, filename, "application/octet-stream", bytes)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JsonPath.read(body, "$.id");
  }

  /** {@link Session#apply} for multipart requests: session cookie and header CSRF token. */
  private static MockMultipartHttpServletRequestBuilder authenticated(
      Session session, MockMultipartHttpServletRequestBuilder request) {
    request.cookie(session.sessionCookie()).with(csrf().asHeader());
    return request;
  }

  /** A small real PNG whose IHDR is rewritten to declare {@code width} x {@code height}. */
  private static byte[] pngDeclaring(int width, int height) {
    byte[] png = AssetFixtures.png(1, 1);
    ByteBuffer.wrap(png).putInt(16, width).putInt(20, height);
    return png;
  }

  private String storageKey(String id) {
    return jdbc.sql("SELECT storage_key FROM asset WHERE id = :id")
        .param("id", UUID.fromString(id))
        .query(String.class)
        .single();
  }

  private String assetStatus(String id) {
    return jdbc.sql("SELECT status FROM asset WHERE id = :id")
        .param("id", UUID.fromString(id))
        .query(String.class)
        .single();
  }

  private long assetCount(Session session) {
    return jdbc.sql("SELECT count(*) FROM asset WHERE owner_id = :owner")
        .param("owner", session.userId())
        .query(Long.class)
        .single();
  }

  private static String sha256(byte[] bytes) throws Exception {
    return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
  }
}
