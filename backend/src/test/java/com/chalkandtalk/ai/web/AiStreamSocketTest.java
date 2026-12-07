package com.chalkandtalk.ai.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestcontainersConfiguration;
import com.chalkandtalk.ai.internal.StubAiProvider;
import com.chalkandtalk.ai.internal.StubAiProvider.Script;
import com.jayway.jsonpath.JsonPath;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

/**
 * The reply stream through the real embedded Tomcat, read from a raw socket or the JDK HTTP client:
 * events must reach the client while the reply is still being written, and a client that closes its
 * connection normally must free the conversation within one heartbeat (AI contract sections 5 and
 * 6.1). MockMvc buffers the whole response, so it cannot see either.
 */
@SpringBootTest(
    webEnvironment = WebEnvironment.RANDOM_PORT,
    properties = {
      "chalkandtalk.auth.session-cookie-secure=false",
      "chalkandtalk.ai.provider=stub",
      "chalkandtalk.ai.model=stub-model",
      "chalkandtalk.ai.heartbeat-interval=" + AiStreamSocketTest.HEARTBEAT_MILLIS + "ms"
    })
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
class AiStreamSocketTest {

  static final String AI = "/api/v1/ai/conversations";

  /** Long enough to tell one heartbeat from two. */
  static final long HEARTBEAT_MILLIS = 4000;

  @LocalServerPort int port;
  @Autowired StubAiProvider stub;

  private final CookieManager cookies = new CookieManager();
  private final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).build();
  private String board;
  private String page;
  private String conversation;

  @BeforeEach
  void setUp() throws Exception {
    stub.reset();
    send(HttpRequest.newBuilder(uri("/api/v1/auth/csrf")).GET());
    assertThat(
            postJson(
                    "/api/v1/auth/register",
                    "{\"email\":\"%s\",\"password\":\"%s\",\"displayName\":\"Socket Teacher\"}"
                        .formatted(TestUsers.randomEmail(), TestUsers.randomPassword()))
                .statusCode())
        .isEqualTo(201);
    board = JsonPath.read(postJson("/api/v1/boards", "{\"title\":\"Streams\"}").body(), "$.id");
    page =
        JsonPath.read(
            send(HttpRequest.newBuilder(uri("/api/v1/boards/" + board + "/document")).GET()).body(),
            "$.pageOrder[0]");
    conversation = JsonPath.read(postJson(AI, "{\"boardId\":\"" + board + "\"}").body(), "$.id");
  }

  @AfterEach
  void tearDown() {
    stub.reset();
  }

  @Test
  void theFirstEventReachesTheClientBeforeTheReplyFinishes() throws Exception {
    // Three chunks, 1 s apart: the whole reply takes about 3 s.
    stub.script(Script.reply("One. ", "Two. ", "Three.").withPause(Duration.ofSeconds(1)));
    try (Socket socket = openStream()) {
      long start = System.nanoTime();
      StreamReader reader = new StreamReader(socket.getInputStream());

      assertThat(reader.readUntil(": open\n\n", start, 1500))
          .as("response headers and the open comment arrive at once")
          .startsWith("HTTP/1.1 200")
          .containsIgnoringCase("content-type: text/event-stream");
      assertThat(reader.readUntil("\"text\":\"One. \"", start, 2500))
          .as("the first delta arrives about 1 s in, long before the reply ends")
          .contains("event: delta");
      long firstDeltaMillis = reader.lastMatchMillis;
      reader.readUntil("event: done", start, 10_000);
      assertThat(reader.lastMatchMillis - firstDeltaMillis)
          .as("the rest of the reply arrives later, not in the same burst")
          .isGreaterThanOrEqualTo(1500);
    }
  }

  /**
   * A browser's or fetch's abort closes the connection normally (no reset), so the first write
   * after it still succeeds. The disconnect must still be noticed within one heartbeat (section
   * 6.1), not two, and the reply stored as CANCELLED, not as a provider timeout.
   */
  @Test
  void aClientThatAbortsTheResponseIsNoticedWithinOneHeartbeat() throws Exception {
    stub.script(Script.reply("Thinking").hanging());
    HttpResponse<InputStream> response = http.send(messageRequest(), BodyHandlers.ofInputStream());
    assertThat(response.statusCode()).isEqualTo(200);
    InputStream body = response.body();
    new StreamReader(body).readUntil("event: delta", System.nanoTime(), 2000);
    body.close();
    assertTheConversationIsFreedWithinOneHeartbeat(System.nanoTime());
  }

  @Test
  void aClientThatHalfClosesAndClosesIsNoticedWithinOneHeartbeat() throws Exception {
    stub.script(Script.reply("Thinking").hanging());
    Socket socket = openStream();
    new StreamReader(socket.getInputStream()).readUntil("event: delta", System.nanoTime(), 2000);
    // Nothing is left unread, so this is a FIN, not a reset.
    socket.shutdownOutput();
    socket.close();
    assertTheConversationIsFreedWithinOneHeartbeat(System.nanoTime());
  }

  /**
   * The next message is accepted (not 409 STREAM_IN_PROGRESS) within one heartbeat interval plus
   * {@code AiStreamer.HEARTBEAT_PROBE} and margin; two heartbeats would take about 8 s.
   */
  private void assertTheConversationIsFreedWithinOneHeartbeat(long closedNanos) throws Exception {
    stub.script(Script.reply("Hello again."));
    long boundMillis = HEARTBEAT_MILLIS + 2500;
    int status;
    long elapsedMillis;
    do {
      status = http.send(messageRequest(), BodyHandlers.ofString()).statusCode();
      elapsedMillis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - closedNanos);
      if (status != 200) {
        Thread.sleep(100);
      }
    } while (status != 200 && elapsedMillis < boundMillis + 5000);
    assertThat(status)
        .as("the next message is accepted, not 409 STREAM_IN_PROGRESS")
        .isEqualTo(200);
    assertThat(elapsedMillis)
        .as(
            "accepted %d ms after the client closed; one heartbeat is %d ms",
            elapsedMillis, HEARTBEAT_MILLIS)
        .isLessThanOrEqualTo(boundMillis);
    String stored = send(HttpRequest.newBuilder(uri(AI + "/" + conversation)).GET()).body();
    assertThat((String) JsonPath.read(stored, "$.messages[1].status"))
        .as("the abandoned reply is stored as cancelled, with the text received so far")
        .isEqualTo("CANCELLED");
    assertThat((String) JsonPath.read(stored, "$.messages[1].content[0].text"))
        .isEqualTo("Thinking");
    assertThat((String) JsonPath.read(stored, "$.messages[3].status")).isEqualTo("COMPLETE");
  }

  private HttpRequest messageRequest() {
    return HttpRequest.newBuilder(uri(AI + "/" + conversation + "/messages"))
        .header("Content-Type", "application/json")
        .header("Accept", "text/event-stream")
        .header("X-XSRF-TOKEN", xsrf())
        .POST(BodyPublishers.ofString(messageBody()))
        .build();
  }

  private String messageBody() {
    return "{\"text\":\"Explain fractions\",\"intent\":\"EXPLAIN\",\"context\":{\"boardId\":\""
        + board
        + "\",\"pageId\":\""
        + page
        + "\",\"selectedElementIds\":[],\"lessonId\":null}}";
  }

  /** Opens a socket and sends the message request; the response is read by the caller. */
  private Socket openStream() throws IOException {
    byte[] bytes = messageBody().getBytes(StandardCharsets.UTF_8);
    String cookieHeader =
        cookies.getCookieStore().getCookies().stream()
            .map(cookie -> cookie.getName() + "=" + cookie.getValue())
            .collect(Collectors.joining("; "));
    String head =
        "POST "
            + AI
            + "/"
            + conversation
            + "/messages HTTP/1.1\r\n"
            + "Host: localhost:"
            + port
            + "\r\nAccept: text/event-stream\r\nContent-Type: application/json\r\n"
            + "Content-Length: "
            + bytes.length
            + "\r\nCookie: "
            + cookieHeader
            + "\r\nX-XSRF-TOKEN: "
            + xsrf()
            + "\r\nConnection: close\r\n\r\n";
    Socket socket = new Socket("localhost", port);
    socket.setSoTimeout(100);
    OutputStream out = socket.getOutputStream();
    out.write(head.getBytes(StandardCharsets.US_ASCII));
    out.write(bytes);
    out.flush();
    return socket;
  }

  /** Reads raw bytes as they arrive and records when a marker was first seen. */
  private static final class StreamReader {
    private final InputStream in;
    private final StringBuilder received = new StringBuilder();
    private int searchFrom;
    long lastMatchMillis;

    StreamReader(InputStream in) {
      this.in = in;
    }

    /** Returns everything received so far once {@code marker} has arrived, or fails. */
    String readUntil(String marker, long startNanos, long withinMillis) throws IOException {
      byte[] buffer = new byte[8192];
      while (true) {
        int at = received.indexOf(marker, searchFrom);
        long elapsed = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);
        if (at >= 0) {
          searchFrom = at + marker.length();
          lastMatchMillis = elapsed;
          assertThat(elapsed)
              .as("'%s' arrived after %d ms; received so far:%n%s", marker, elapsed, received)
              .isLessThanOrEqualTo(withinMillis);
          return received.toString();
        }
        assertThat(elapsed)
            .as("'%s' not received within %d ms; received so far:%n%s", marker, elapsed, received)
            .isLessThanOrEqualTo(withinMillis);
        int read;
        try {
          read = in.read(buffer);
        } catch (SocketTimeoutException e) {
          continue;
        }
        if (read < 0) {
          throw new AssertionError("stream ended before '" + marker + "':\n" + received);
        }
        received.append(new String(buffer, 0, read, StandardCharsets.UTF_8));
      }
    }
  }

  private String xsrf() {
    return cookies.getCookieStore().getCookies().stream()
        .filter(cookie -> cookie.getName().equals("XSRF-TOKEN"))
        .map(HttpCookie::getValue)
        .findFirst()
        .orElseThrow();
  }

  private HttpResponse<String> postJson(String path, String json) throws Exception {
    return send(
        HttpRequest.newBuilder(uri(path))
            .header("Content-Type", "application/json")
            .header("X-XSRF-TOKEN", xsrf())
            .POST(BodyPublishers.ofString(json)));
  }

  private HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
    return http.send(request.build(), BodyHandlers.ofString());
  }

  private URI uri(String path) {
    return URI.create("http://localhost:" + port + path);
  }
}
