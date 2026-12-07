package com.chalkandtalk.e2e;

import com.chalkandtalk.shared.api.Ids;
import java.io.IOException;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Seeds one teacher with a board, a course, a unit and a lesson linked to the board, once the E2E
 * backend is ready, and writes what it created to the seed file for Playwright.
 *
 * <p>It goes through the public HTTP API, as a browser would (CSRF cookie and header, session
 * cookie), so the seed passes the same validation and authorisation as real data and needs no
 * access to module internals. The password is random per run unless {@code E2E_SEED_PASSWORD} is
 * set; nothing is stored in the repository. A failure stops startup, so a run never starts with
 * half the data.
 */
@Component
@Profile("e2e")
class E2eSeeder {

  private static final Logger log = LoggerFactory.getLogger(E2eSeeder.class);

  static final String BOARD_TITLE = "E2E seeded board";

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final Environment environment;
  private final String email;
  private final String password;
  private final Path file;

  E2eSeeder(
      Environment environment,
      @Value("${e2e.seed.email:}") String email,
      @Value("${e2e.seed.password:}") String password,
      @Value("${e2e.seed.file:build/e2e/seed.json}") String file) {
    this.environment = environment;
    String run = HexFormat.of().formatHex(random(4));
    this.email = email.isBlank() ? "e2e-seed-" + run + "@example.test" : email.trim();
    this.password =
        password.isBlank()
            ? Base64.getUrlEncoder().withoutPadding().encodeToString(random(18))
            : password;
    this.file = Path.of(file).toAbsolutePath();
  }

  @EventListener(ApplicationReadyEvent.class)
  void seed() throws IOException, InterruptedException {
    String base = "http://localhost:" + environment.getRequiredProperty("local.server.port");
    E2eHttp client = new E2eHttp(base);

    client.call("GET", "/api/v1/auth/csrf", null, 204);
    client.call(
        "POST",
        "/api/v1/auth/register",
        Map.of("displayName", "E2E Seeded Teacher", "email", email, "password", password),
        201);
    // Logging in rotates the CSRF token (API section 3): prime it again, as the SPA does.
    client.call("GET", "/api/v1/auth/csrf", null, 204);

    JsonNode board = client.call("POST", "/api/v1/boards", Map.of("title", BOARD_TITLE), 201);
    String boardId = board.get("id").asString();
    HttpResponse<String> current = client.raw("GET", "/api/v1/boards/" + boardId + "/document");
    ObjectNode document = (ObjectNode) JSON.readTree(current.body());
    String pageId = document.get("pageOrder").get(0).asString();
    String textId = Ids.newId().toString();
    String shapeId = Ids.newId().toString();
    ObjectNode elements = (ObjectNode) document.get("elements");
    elements.set(textId, text(textId, pageId));
    elements.set(shapeId, rectangle(shapeId, pageId));
    client.call(
        "PUT",
        "/api/v1/boards/" + boardId + "/document",
        document,
        200,
        "If-Match",
        current.headers().firstValue("ETag").orElseThrow());

    JsonNode course =
        client.call(
            "POST",
            "/api/v1/courses",
            Map.of("title", "E2E course: Fractions", "subject", "Mathematics", "gradeLevel", "6"),
            201);
    String courseId = course.get("id").asString();
    JsonNode unit =
        client.call(
            "POST",
            "/api/v1/courses/" + courseId + "/units",
            Map.of("title", "Adding fractions"),
            201);
    String unitId = unit.get("id").asString();
    JsonNode lesson =
        client.call(
            "POST",
            "/api/v1/units/" + unitId + "/lessons",
            Map.of(
                "title",
                "Common denominators",
                "objectives",
                "Add fractions with different denominators.",
                "durationMinutes",
                45),
            201);
    String lessonId = lesson.get("id").asString();
    client.call("PUT", "/api/v1/lessons/" + lessonId + "/board", Map.of("boardId", boardId), 200);

    Map<String, Object> seed = new LinkedHashMap<>();
    seed.put("baseUrl", base);
    seed.put("email", email);
    seed.put("password", password);
    seed.put("boardId", boardId);
    seed.put("pageId", pageId);
    seed.put("textElementId", textId);
    seed.put("shapeElementId", shapeId);
    seed.put("courseId", courseId);
    seed.put("unitId", unitId);
    seed.put("lessonId", lessonId);
    seed.put("aiEnabled", !environment.getProperty("chalkandtalk.ai.provider", "").isBlank());
    Files.createDirectories(file.getParent());
    Files.writeString(file, JSON.writer().withDefaultPrettyPrinter().writeValueAsString(seed));
    // The password is only in the seed file, never in the log.
    log.info("E2E seed ready: teacher {}, board {}; details in {}", email, boardId, file);
  }

  private static ObjectNode text(String id, String pageId) {
    ObjectNode element = base(id, pageId, "text", "a0", 80, 80);
    ObjectNode run =
        element.putObject("text").putArray("paragraphs").addObject().putArray("runs").addObject();
    run.put("text", "3/4 + 1/8 = ?");
    element.put("width", 520);
    element.put("fontFamily", "sans");
    element.put("fontSize", 32);
    element.put("color", "#FFFFFF");
    element.put("align", "left");
    return element;
  }

  private static ObjectNode rectangle(String id, String pageId) {
    ObjectNode element = base(id, pageId, "shape", "a1", 80, 200);
    element.put("shape", "rectangle");
    element.put("width", 320);
    element.put("height", 160);
    element.putObject("stroke").put("color", "#F2C94C").put("width", 3).put("dash", "solid");
    element.putNull("fill");
    element
        .putObject("label")
        .putArray("paragraphs")
        .addObject()
        .putArray("runs")
        .addObject()
        .put("text", "Common denominator");
    return element;
  }

  private static ObjectNode base(
      String id, String pageId, String type, String index, double x, double y) {
    ObjectNode element = JSON.createObjectNode();
    element.put("id", id);
    element.put("type", type);
    element.put("pageId", pageId);
    element.put("index", index);
    element.put("x", x);
    element.put("y", y);
    element.put("rotation", 0);
    element.put("opacity", 1);
    element.put("locked", false);
    return element;
  }

  private static byte[] random(int bytes) {
    byte[] out = new byte[bytes];
    new SecureRandom().nextBytes(out);
    return out;
  }
}
