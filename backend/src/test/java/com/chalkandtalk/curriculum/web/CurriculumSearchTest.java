package com.chalkandtalk.curriculum.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.asset.AssetFixtures;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.json.JsonMapper;

/** {@code GET /api/v1/curriculum/search} (API contract section 7, CR-A5-12). */
@IntegrationTest
class CurriculumSearchTest {

  static final String SEARCH = "/api/v1/curriculum/search";
  static final JsonMapper JSON = JsonMapper.builder().build();

  @Autowired MockMvc mvc;

  Session alice;
  Session bob;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
  }

  @Test
  void findsEveryKindWithItsPlaceInTheCurriculum() throws Exception {
    String course = createCourse(alice, "Number sense", "Place value and estimation.");
    String unit = createUnit(alice, course, "Volcanoes");
    String lesson = createLesson(alice, unit, "Lava flows");
    patchLesson(alice, lesson, "{\"objectives\":\"Describe a pyroclastic flow.\"}");
    String board = linkNewBoard(alice, lesson);
    UUID asset = upload(alice, "diagram.png");
    String resource = addResource(alice, lesson, asset, "Magma chamber diagram");

    search(alice, "ESTIMATION")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].kind").value("course"))
        .andExpect(jsonPath("$.items[0].id").value(course))
        .andExpect(jsonPath("$.items[0].title").value("Number sense"))
        .andExpect(jsonPath("$.items[0].match.field").value("description"))
        .andExpect(jsonPath("$.items[0].match.excerpt").value("Place value and estimation."))
        .andExpect(jsonPath("$.items[0].course.id").value(course))
        .andExpect(jsonPath("$.items[0].unit").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.items[0].lesson").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.items[0].assetId").value(org.hamcrest.Matchers.nullValue()));

    search(alice, "volcano")
        .andExpect(jsonPath("$.items[0].kind").value("unit"))
        .andExpect(jsonPath("$.items[0].id").value(unit))
        .andExpect(jsonPath("$.items[0].match.field").value("title"))
        .andExpect(jsonPath("$.items[0].course.title").value("Number sense"))
        .andExpect(jsonPath("$.items[0].unit.id").value(unit))
        .andExpect(jsonPath("$.items[0].unit.title").value("Volcanoes"));

    search(alice, "pyroclastic")
        .andExpect(jsonPath("$.items[0].kind").value("lesson"))
        .andExpect(jsonPath("$.items[0].id").value(lesson))
        .andExpect(jsonPath("$.items[0].match.field").value("objectives"))
        .andExpect(jsonPath("$.items[0].unit.id").value(unit))
        .andExpect(jsonPath("$.items[0].lesson.id").value(lesson))
        .andExpect(jsonPath("$.items[0].lesson.title").value("Lava flows"))
        .andExpect(jsonPath("$.items[0].lesson.boardId").value(board));

    search(alice, "magma")
        .andExpect(jsonPath("$.items[0].kind").value("resource"))
        .andExpect(jsonPath("$.items[0].id").value(resource))
        .andExpect(jsonPath("$.items[0].title").value("Magma chamber diagram"))
        .andExpect(jsonPath("$.items[0].match.field").value("label"))
        .andExpect(jsonPath("$.items[0].lesson.id").value(lesson))
        .andExpect(jsonPath("$.items[0].assetId").value(asset.toString()));
  }

  @Test
  void everyWordMustMatchWithinOneItemCaseInsensitively() throws Exception {
    String course = createCourse(alice, "Science", "");
    String unit = createUnit(alice, course, "Fractions");
    String lesson = createLesson(alice, unit, "Halves and quarters");
    patchLesson(alice, lesson, "{\"notes\":\"Use PIZZA slices.\"}");

    // Words spread over one lesson's title and notes match it.
    search(alice, "  quarters   pizza ")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].id").value(lesson));
    // "fractions" is only in the unit and "pizza" only in the lesson: no single item has both.
    search(alice, "fractions pizza").andExpect(jsonPath("$.totalItems").value(0));
    // A word in no field: nothing.
    search(alice, "halves thirds").andExpect(jsonPath("$.totalItems").value(0));
  }

  @Test
  void titleMatchesComeFirst() throws Exception {
    String course = createCourse(alice, "Biology", "Cells under the microscope.");
    String unit = createUnit(alice, course, "Plants");
    String notesHit = createLesson(alice, unit, "Leaves");
    patchLesson(alice, notesHit, "{\"notes\":\"Look at cells with a microscope.\"}");
    String titleHit = createLesson(alice, unit, "Microscope basics");

    search(alice, "microscope")
        .andExpect(jsonPath("$.totalItems").value(3))
        .andExpect(jsonPath("$.items[0].id").value(titleHit))
        .andExpect(jsonPath("$.items[0].match.field").value("title"))
        // Then the other matches, in curriculum order: the course, then the lesson.
        .andExpect(jsonPath("$.items[1].id").value(course))
        .andExpect(jsonPath("$.items[2].id").value(notesHit))
        .andExpect(jsonPath("$.items[2].match.field").value("notes"));
  }

  @Test
  void searchesOnlyTheCallersLiveCurriculumAndLiveAssets() throws Exception {
    String course = createCourse(alice, "Geography rivers", "");
    String unit = createUnit(alice, course, "Rivers");
    String lesson = createLesson(alice, unit, "Meanders");
    UUID kept = upload(alice, "kept.png");
    UUID removed = upload(alice, "removed.png");
    addResource(alice, lesson, kept, "River map");
    addResource(alice, lesson, removed, "River photo");
    send(alice, delete("/api/v1/assets/" + removed), null).andExpect(status().isNoContent());

    search(alice, "river")
        .andExpect(jsonPath("$.totalItems").value(3))
        .andExpect(jsonPath("$.items[*].kind", contains("course", "unit", "resource")))
        .andExpect(jsonPath("$.items[2].title").value("River map"));
    search(bob, "river").andExpect(jsonPath("$.totalItems").value(0));

    send(alice, delete("/api/v1/courses/" + course), null).andExpect(status().isNoContent());
    search(alice, "river")
        .andExpect(jsonPath("$.totalItems").value(0))
        .andExpect(jsonPath("$.items", hasSize(0)));
  }

  @Test
  void wildcardsAndBackslashesAreMatchedLiterally() throws Exception {
    String course = createCourse(alice, "Percentages", "");
    String unit = createUnit(alice, course, "50% off");
    createUnit(alice, course, "500 grams");
    createUnit(alice, course, "snake_case names");
    createUnit(alice, course, "snakeXcase names");
    createUnit(alice, course, "C:\\Temp folders");

    search(alice, "50%")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].id").value(unit));
    search(alice, "snake_case")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].title").value("snake_case names"));
    search(alice, "C:\\Temp")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].title").value("C:\\Temp folders"));
    search(alice, "%%").andExpect(jsonPath("$.totalItems").value(0));
  }

  @Test
  void longFieldsGiveAShortPlainTextExcerptAroundTheMatch() throws Exception {
    String course = createCourse(alice, "History", "");
    String unit = createUnit(alice, course, "Romans");
    String lesson = createLesson(alice, unit, "Roads");
    String notes =
        "Intro line.\n\n".repeat(30)
            + "The <b>aqueduct</b> carried water.\n"
            + "More text follows. ".repeat(40);
    patchLesson(alice, lesson, "{\"notes\":" + JSON.writeValueAsString(notes) + "}");

    String excerpt =
        JsonPath.read(
            search(alice, "AQUEDUCT").andReturn().getResponse().getContentAsString(),
            "$.items[0].match.excerpt");
    assertThat(excerpt.length()).isLessThanOrEqualTo(200);
    assertThat(excerpt).startsWith("\u2026").endsWith("\u2026");
    assertThat(excerpt).contains("The <b>aqueduct</b> carried water.");
    assertThat(excerpt).doesNotContain("\n").doesNotContain("  ");
  }

  @Test
  void pagesHitsWithATotal() throws Exception {
    String course = createCourse(alice, "Algebra", "");
    for (int i = 0; i < 5; i++) {
      createUnit(alice, course, "Equations " + i);
    }
    search(alice, "equations", "&page=1&size=2")
        .andExpect(jsonPath("$.totalItems").value(5))
        .andExpect(jsonPath("$.page").value(1))
        .andExpect(jsonPath("$.size").value(2))
        .andExpect(jsonPath("$.items[*].title", contains("Equations 2", "Equations 3")));
    search(alice, "equations", "&page=3&size=2")
        .andExpect(jsonPath("$.totalItems").value(5))
        .andExpect(jsonPath("$.items", hasSize(0)));
    search(alice, "equations", "&size=50").andExpect(status().isOk());
  }

  @Test
  void rejectsBadQueriesAndPageSizes() throws Exception {
    for (String q : List.of("", "a", "   a   ", "x".repeat(201))) {
      search(alice, q)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
          .andExpect(jsonPath("$.errors[0].field").value("q"));
    }
    mvc.perform(alice.apply(get(SEARCH)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("q"));
    // Trimmed to 200 characters: allowed.
    search(alice, " " + "x".repeat(200) + " ").andExpect(status().isOk());
    search(alice, "ok", "&size=51")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("size"));
    search(alice, "ok", "&page=-1").andExpect(status().isBadRequest());
  }

  @Test
  void requiresASession() throws Exception {
    mvc.perform(get(SEARCH).param("q", "anything")).andExpect(status().isUnauthorized());
  }

  // ---- helpers

  private ResultActions search(Session session, String q) throws Exception {
    return search(session, q, "");
  }

  private ResultActions search(Session session, String q, String extra) throws Exception {
    MockHttpServletRequestBuilder request = get(SEARCH).param("q", q);
    for (String pair : extra.split("&")) {
      if (!pair.isEmpty()) {
        String[] kv = pair.split("=", 2);
        request.param(kv[0], kv[1]);
      }
    }
    return mvc.perform(session.apply(request));
  }

  private ResultActions send(Session session, MockHttpServletRequestBuilder request, String body)
      throws Exception {
    MockHttpServletRequestBuilder withSession = session.apply(request);
    if (body != null) {
      withSession.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return mvc.perform(withSession);
  }

  private String createCourse(Session session, String title, String description) throws Exception {
    return created(
        session,
        post("/api/v1/courses"),
        "{\"title\":"
            + JSON.writeValueAsString(title)
            + ",\"description\":"
            + JSON.writeValueAsString(description)
            + "}");
  }

  private String createUnit(Session session, String course, String title) throws Exception {
    return created(
        session,
        post("/api/v1/courses/" + course + "/units"),
        "{\"title\":" + JSON.writeValueAsString(title) + "}");
  }

  private String createLesson(Session session, String unit, String title) throws Exception {
    return created(
        session,
        post("/api/v1/units/" + unit + "/lessons"),
        "{\"title\":" + JSON.writeValueAsString(title) + "}");
  }

  private void patchLesson(Session session, String lesson, String body) throws Exception {
    send(session, patch("/api/v1/lessons/" + lesson), body).andExpect(status().isOk());
  }

  private String linkNewBoard(Session session, String lesson) throws Exception {
    return idOf(
        send(session, post("/api/v1/lessons/" + lesson + "/board"), null)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private String addResource(Session session, String lesson, UUID asset, String label)
      throws Exception {
    return created(
        session,
        post("/api/v1/lessons/" + lesson + "/resources"),
        "{\"assetId\":\"" + asset + "\",\"label\":" + JSON.writeValueAsString(label) + "}");
  }

  private String created(Session session, MockHttpServletRequestBuilder request, String body)
      throws Exception {
    return idOf(
        send(session, request, body)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private UUID upload(Session session, String filename) throws Exception {
    String body =
        mvc.perform(
                multipart("/api/v1/assets")
                    .file(
                        new MockMultipartFile(
                            "file", filename, "application/octet-stream", AssetFixtures.png(2, 2)))
                    .cookie(session.sessionCookie())
                    .with(csrf().asHeader()))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(JsonPath.read(body, "$.id"));
  }

  private static String idOf(String json) {
    return JsonPath.read(json, "$.id");
  }
}
