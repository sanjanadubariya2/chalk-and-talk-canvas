package com.chalkandtalk.asset.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestcontainersConfiguration;
import com.chalkandtalk.asset.AssetFixtures;
import com.jayway.jsonpath.JsonPath;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;

/**
 * Uploads through the real embedded Tomcat, so the container's multipart parsing, disk spooling and
 * size caps are exercised (MockMvc bypasses all three).
 */
@SpringBootTest(
    webEnvironment = WebEnvironment.RANDOM_PORT,
    properties = {
      "chalkandtalk.assets.storage.filesystem.root=${java.io.tmpdir}/chalkandtalk-test-assets",
      "chalkandtalk.auth.session-cookie-secure=false"
    })
@Import(TestcontainersConfiguration.class)
class AssetHttpUploadTest {

  @LocalServerPort int port;

  private final CookieManager cookies = new CookieManager();
  private final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).build();

  @BeforeEach
  void register() throws Exception {
    send(HttpRequest.newBuilder(uri("/api/v1/auth/csrf")).GET());
    HttpResponse<String> registered =
        send(
            withCsrf(HttpRequest.newBuilder(uri("/api/v1/auth/register")))
                .header("Content-Type", "application/json")
                .POST(
                    BodyPublishers.ofString(
                        """
                        {"email":"%s","password":"%s","displayName":"HTTP Teacher"}
                        """
                            .formatted(TestUsers.randomEmail(), TestUsers.randomPassword()))));
    assertThat(registered.statusCode()).isEqualTo(201);
  }

  @Test
  void uploadsAndDownloadsThroughTomcat() throws Exception {
    byte[] png = AssetFixtures.png(120, 80);
    HttpResponse<String> created = upload("board photo.png", png, true);
    assertThat(created.statusCode()).isEqualTo(201);
    assertThat((Integer) JsonPath.read(created.body(), "$.width")).isEqualTo(120);
    assertThat((String) JsonPath.read(created.body(), "$.originalFilename"))
        .isEqualTo("board photo.png");

    String id = JsonPath.read(created.body(), "$.id");
    HttpResponse<byte[]> content =
        http.send(
            HttpRequest.newBuilder(uri("/api/v1/assets/" + id + "/content"))
                .header("Range", "bytes=0-7")
                .GET()
                .build(),
            BodyHandlers.ofByteArray());
    assertThat(content.statusCode()).isEqualTo(206);
    assertThat(content.body()).isEqualTo(java.util.Arrays.copyOf(png, 8));
    assertThat(content.headers().firstValue("X-Content-Type-Options")).contains("nosniff");
  }

  @Test
  void rejectsAMultipartBodyWithoutTheHeaderToken() throws Exception {
    assertThat(upload("x.png", AssetFixtures.png(1, 1), false).statusCode()).isEqualTo(403);
  }

  @Test
  void rejectsAFileAboveTheContainerCapWith413() throws Exception {
    // 50 MiB + 1: above spring.servlet.multipart.max-file-size, so Tomcat stops parsing.
    byte[] big = new byte[50 * 1024 * 1024 + 1];
    System.arraycopy(AssetFixtures.pdf(1), 0, big, 0, 8);
    HttpResponse<String> response = upload("big.pdf", big, true);
    assertThat(response.statusCode()).isEqualTo(413);
    assertThat(response.body()).contains("PAYLOAD_TOO_LARGE");
  }

  private HttpResponse<String> upload(String filename, byte[] bytes, boolean csrfHeader)
      throws IOException, InterruptedException {
    String boundary = "----cat" + UUID.randomUUID().toString().replace("-", "");
    ByteArrayOutputStream body = new ByteArrayOutputStream(bytes.length + 512);
    body.writeBytes(
        ("--"
                + boundary
                + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\""
                + filename
                + "\"\r\nContent-Type: application/octet-stream\r\n\r\n")
            .getBytes(StandardCharsets.UTF_8));
    body.writeBytes(bytes);
    body.writeBytes(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
    HttpRequest.Builder request =
        HttpRequest.newBuilder(uri("/api/v1/assets"))
            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(BodyPublishers.ofByteArray(body.toByteArray()));
    return send(csrfHeader ? withCsrf(request) : request);
  }

  private HttpRequest.Builder withCsrf(HttpRequest.Builder request) {
    List<HttpCookie> xsrf =
        cookies.getCookieStore().getCookies().stream()
            .filter(cookie -> cookie.getName().equals("XSRF-TOKEN"))
            .toList();
    assertThat(xsrf).as("XSRF-TOKEN cookie").hasSize(1);
    return request.header("X-XSRF-TOKEN", xsrf.getFirst().getValue());
  }

  private HttpResponse<String> send(HttpRequest.Builder request)
      throws IOException, InterruptedException {
    return http.send(request.build(), BodyHandlers.ofString());
  }

  private URI uri(String path) {
    return URI.create("http://localhost:" + port + path);
  }
}
