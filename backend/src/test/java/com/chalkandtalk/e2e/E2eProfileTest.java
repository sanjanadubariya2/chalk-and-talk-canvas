package com.chalkandtalk.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.TestcontainersConfiguration;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The E2E backend as Playwright uses it, over real HTTP: the seeded teacher, board and lesson, and
 * the deterministic stub replies with proposals (docs/modules/backend/e2e.md).
 */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = "e2e.seed.file=${java.io.tmpdir}/chalkandtalk-e2e-profile-test/seed.json")
@ActiveProfiles({"test", "e2e"})
@Import(TestcontainersConfiguration.class)
class E2eProfileTest {

  static final JsonMapper JSON = JsonMapper.builder().build();

  @LocalServerPort int port;

  @Value("${e2e.seed.file}")
  String seedFile;

  @Test
  void seedsATeacherWithABoardAndALinkedLessonAndWritesTheSeedFile() throws Exception {
    JsonNode seed = seed();
    assertThat(seed.get("baseUrl").asString()).isEqualTo("http://localhost:" + port);
    assertThat(seed.get("aiEnabled").asBoolean()).isTrue();
    assertThat(seed.get("password").asString()).hasSizeGreaterThanOrEqualTo(12);

    E2eHttp teacher = logIn(seed);
    JsonNode boards = teacher.call("GET", "/api/v1/boards", null, 200);
    assertThat(boards.at("/items/0/title").asString()).isEqualTo(E2eSeeder.BOARD_TITLE);
    JsonNode document =
        teacher.call(
            "GET", "/api/v1/boards/" + seed.get("boardId").asString() + "/document", null, 200);
    assertThat(document.get("elements").has(seed.get("textElementId").asString())).isTrue();
    assertThat(document.get("elements").has(seed.get("shapeElementId").asString())).isTrue();
    JsonNode lesson =
        teacher.call("GET", "/api/v1/lessons/" + seed.get("lessonId").asString(), null, 200);
    assertThat(lesson.toString()).contains(seed.get("boardId").asString());
  }

  @Test
  void theStubRepliesDeterministicallyWithALabelAndAValidProposal() throws Exception {
    JsonNode seed = seed();
    E2eHttp teacher = logIn(seed);
    JsonNode capabilities = teacher.call("GET", "/api/v1/system/capabilities", null, 200);
    assertThat(capabilities.at("/features/ai").asBoolean()).isTrue();

    String conversation =
        teacher
            .call(
                "POST",
                "/api/v1/ai/conversations",
                Map.of("boardId", seed.get("boardId").asString()),
                201)
            .get("id")
            .asString();

    String worked = post(teacher, seed, conversation, "Show 3/4 + 1/8", "WORKED_EXAMPLE");
    assertThat(worked).contains(E2eAiResponder.LABEL, "event: proposal", "\"proposalsRejected\":0");

    String explain = post(teacher, seed, conversation, "What is a fraction?", "EXPLAIN");
    assertThat(explain)
        .contains(E2eAiResponder.LABEL, "event: done")
        .doesNotContain("event: proposal");

    String invalid =
        post(teacher, seed, conversation, "Show it [e2e:invalid-proposal]", "WORKED_EXAMPLE");
    assertThat(invalid).doesNotContain("event: proposal").contains("\"proposalsRejected\":1");

    String unavailable = post(teacher, seed, conversation, "Hi [e2e:unavailable]", "EXPLAIN");
    assertThat(unavailable).contains("event: error", "AI_PROVIDER_UNAVAILABLE");

    for (String intent : List.of("PRACTICE_QUESTIONS", "WORKSHEET", "MIND_MAP", "TABLE")) {
      String reply = post(teacher, seed, conversation, "Make one", intent);
      assertThat(reply).as(intent).contains("event: proposal", "\"proposalsRejected\":0");
    }
  }

  private JsonNode seed() throws Exception {
    return JSON.readTree(Files.readString(Path.of(seedFile)));
  }

  private static E2eHttp logIn(JsonNode seed) throws Exception {
    E2eHttp client = new E2eHttp(seed.get("baseUrl").asString());
    client.call("GET", "/api/v1/auth/csrf", null, 204);
    client.call(
        "POST",
        "/api/v1/auth/login",
        Map.of("email", seed.get("email").asString(), "password", seed.get("password").asString()),
        200);
    client.call("GET", "/api/v1/auth/csrf", null, 204);
    return client;
  }

  private static String post(
      E2eHttp client, JsonNode seed, String conversation, String text, String intent)
      throws Exception {
    Map<String, Object> context =
        Map.of(
            "boardId", seed.get("boardId").asString(),
            "pageId", seed.get("pageId").asString(),
            "selectedElementIds", List.of(seed.get("textElementId").asString()));
    HttpResponse<String> response =
        client.send(
            "POST",
            "/api/v1/ai/conversations/" + conversation + "/messages",
            Map.of("text", text, "intent", intent, "context", context),
            "Accept",
            "text/event-stream");
    assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
    return response.body();
  }
}
