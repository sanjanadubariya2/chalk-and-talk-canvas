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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.asset.AssetFixtures;
import com.jayway.jsonpath.JsonPath;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Curriculum endpoints (API contract section 7) against PostgreSQL. */
@IntegrationTest
class CurriculumTest {

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  Session alice;
  Session bob;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
  }

  // ---- Courses ----

  @Test
  void createsGetsListsUpdatesAndDeletesACourse() throws Exception {
    MockHttpServletResponse created =
        send(
                alice,
                post("/api/v1/courses"),
                """
                {"title":"  Algebra I ","description":"Linear equations","subject":"Maths",
                 "gradeLevel":"  "}
                """)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    String id = idOf(created.getContentAsString());
    assertThat(created.getHeader("Location")).isEqualTo("/api/v1/courses/" + id);
    send(alice, get("/api/v1/courses/" + id), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(id))
        .andExpect(jsonPath("$.title").value("Algebra I"))
        .andExpect(jsonPath("$.description").value("Linear equations"))
        .andExpect(jsonPath("$.subject").value("Maths"))
        .andExpect(jsonPath("$.gradeLevel").doesNotExist())
        .andExpect(jsonPath("$.unitCount").value(0))
        .andExpect(jsonPath("$.createdAt").isNotEmpty())
        .andExpect(jsonPath("$.updatedAt").isNotEmpty());

    String other = createCourse(alice, "Geometry");
    send(alice, get("/api/v1/courses?page=0&size=1"), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items", hasSize(1)))
        .andExpect(jsonPath("$.items[0].id").value(other))
        .andExpect(jsonPath("$.totalItems").value(2));

    // Absent fields are unchanged; null clears a nullable field.
    send(alice, patch("/api/v1/courses/" + id), "{\"gradeLevel\":\"Year 9\"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("Algebra I"))
        .andExpect(jsonPath("$.subject").value("Maths"))
        .andExpect(jsonPath("$.gradeLevel").value("Year 9"));
    send(alice, patch("/api/v1/courses/" + id), "{\"subject\":null,\"title\":\"Algebra 1\"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("Algebra 1"))
        .andExpect(jsonPath("$.subject").doesNotExist())
        .andExpect(jsonPath("$.gradeLevel").value("Year 9"))
        .andExpect(jsonPath("$.description").value("Linear equations"));

    send(alice, delete("/api/v1/courses/" + id), null).andExpect(status().isNoContent());
    send(alice, get("/api/v1/courses/" + id), null).andExpect(status().isNotFound());
    send(alice, get("/api/v1/courses"), null).andExpect(jsonPath("$.totalItems").value(1));
  }

  @Test
  void validatesCourseInput() throws Exception {
    send(alice, post("/api/v1/courses"), "{\"title\":\"   \"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value("title"));
    send(alice, post("/api/v1/courses"), "{\"title\":\"" + "x".repeat(201) + "\"}")
        .andExpect(status().isBadRequest());
    send(
            alice,
            post("/api/v1/courses"),
            "{\"title\":\"A\",\"subject\":\"" + "s".repeat(101) + "\"}")
        .andExpect(status().isBadRequest());
    send(
            alice,
            post("/api/v1/courses"),
            "{\"title\":\"A\",\"description\":\"" + "d".repeat(CurriculumDtos.MAX_TEXT + 1) + "\"}")
        .andExpect(status().isBadRequest());
    String id = createCourse(alice, "Course");
    send(alice, patch("/api/v1/courses/" + id), "{\"title\":\" \"}")
        .andExpect(status().isBadRequest());
    send(alice, patch("/api/v1/courses/" + id), "{\"gradeLevel\":\"" + "g".repeat(51) + "\"}")
        .andExpect(status().isBadRequest());
  }

  // ---- Units, lessons and the outline ----

  @Test
  void outlineListsUnitsAndLessonsInOrder() throws Exception {
    String course = createCourse(alice, "Physics");
    String u1 = createUnit(alice, course, "Forces");
    String u2 = createUnit(alice, course, "Energy");
    String l1 = createLesson(alice, u1, "Newton's laws");
    String l2 = createLesson(alice, u1, "Friction");
    String l3 = createLesson(alice, u2, "Work");

    send(alice, get("/api/v1/courses/" + course + "/outline"), null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(course))
        .andExpect(jsonPath("$.unitCount").value(2))
        .andExpect(jsonPath("$.units[*].id", contains(u1, u2)))
        .andExpect(jsonPath("$.units[*].position", contains(0, 1)))
        .andExpect(jsonPath("$.units[0].courseId").value(course))
        .andExpect(jsonPath("$.units[0].lessons[*].id", contains(l1, l2)))
        .andExpect(jsonPath("$.units[0].lessons[*].position", contains(0, 1)))
        .andExpect(jsonPath("$.units[0].lessons[0].boardId").doesNotExist())
        .andExpect(jsonPath("$.units[1].lessons[*].id", contains(l3)));
  }

  @Test
  void reordersUnitsAndLessonsInOneTransaction() throws Exception {
    String course = createCourse(alice, "History");
    String a = createUnit(alice, course, "A");
    String b = createUnit(alice, course, "B");
    String c = createUnit(alice, course, "C");

    // A full rotation swaps positions that are all taken: only a deferred constraint allows it.
    send(alice, put("/api/v1/courses/" + course + "/units/order"), reorder("unitIds", c, a, b))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[*].id", contains(c, a, b)))
        .andExpect(jsonPath("$[*].position", contains(0, 1, 2)));
    send(alice, get("/api/v1/courses/" + course + "/outline"), null)
        .andExpect(jsonPath("$.units[*].id", contains(c, a, b)));

    String l1 = createLesson(alice, a, "One");
    String l2 = createLesson(alice, a, "Two");
    send(alice, put("/api/v1/units/" + a + "/lessons/order"), reorder("lessonIds", l2, l1))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[*].id", contains(l2, l1)))
        .andExpect(jsonPath("$[*].position", contains(0, 1)));
    send(alice, get("/api/v1/lessons/" + l1), null).andExpect(jsonPath("$.position").value(1));
  }

  @Test
  void concurrentAppendsGetDistinctPositions() throws Exception {
    String course = createCourse(alice, "Busy");
    int count = 8;
    List<Future<String>> creates = new ArrayList<>();
    try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
      for (int i = 0; i < count; i++) {
        String title = "Unit " + i;
        creates.add(pool.submit(() -> createUnit(alice, course, title)));
      }
    }
    for (Future<String> create : creates) {
      assertThat(create.get()).isNotBlank();
    }
    send(alice, get("/api/v1/courses/" + course + "/outline"), null)
        .andExpect(jsonPath("$.unitCount").value(count))
        .andExpect(jsonPath("$.units[*].position", contains(0, 1, 2, 3, 4, 5, 6, 7)));
  }

  @Test
  void reorderMustListExactlyTheChildren() throws Exception {
    String course = createCourse(alice, "Chemistry");
    String a = createUnit(alice, course, "A");
    String b = createUnit(alice, course, "B");
    String foreign = createUnit(alice, createCourse(alice, "Other"), "X");
    String path = "/api/v1/courses/" + course + "/units/order";

    for (String body :
        List.of(
            reorder("unitIds", a),
            reorder("unitIds", a, a),
            reorder("unitIds", a, b, a),
            reorder("unitIds", a, foreign),
            "{\"unitIds\":null}",
            "{}")) {
      send(alice, put(path), body)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
          .andExpect(jsonPath("$.errors[0].field").value("unitIds"));
    }
    send(alice, get("/api/v1/courses/" + course + "/outline"), null)
        .andExpect(jsonPath("$.units[*].id", contains(a, b)));

    String l1 = createLesson(alice, a, "One");
    send(alice, put("/api/v1/units/" + a + "/lessons/order"), reorder("lessonIds"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("lessonIds"));
    send(alice, get("/api/v1/lessons/" + l1), null).andExpect(jsonPath("$.position").value(0));
  }

  @Test
  void deletingClosesTheGapInPositions() throws Exception {
    String course = createCourse(alice, "Biology");
    String a = createUnit(alice, course, "A");
    String b = createUnit(alice, course, "B");
    String c = createUnit(alice, course, "C");
    String l1 = createLesson(alice, c, "One");
    String l2 = createLesson(alice, c, "Two");
    String l3 = createLesson(alice, c, "Three");

    send(alice, delete("/api/v1/units/" + b), null).andExpect(status().isNoContent());
    send(alice, delete("/api/v1/lessons/" + l1), null).andExpect(status().isNoContent());

    send(alice, get("/api/v1/courses/" + course + "/outline"), null)
        .andExpect(jsonPath("$.unitCount").value(2))
        .andExpect(jsonPath("$.units[*].id", contains(a, c)))
        .andExpect(jsonPath("$.units[*].position", contains(0, 1)))
        .andExpect(jsonPath("$.units[1].lessons[*].id", contains(l2, l3)))
        .andExpect(jsonPath("$.units[1].lessons[*].position", contains(0, 1)));
    // New children are appended after the remaining ones.
    String d = createUnit(alice, course, "D");
    send(alice, get("/api/v1/courses/" + course + "/outline"), null)
        .andExpect(jsonPath("$.units[*].id", contains(a, c, d)));
    // Deleting a unit removes its lessons.
    send(alice, delete("/api/v1/units/" + c), null).andExpect(status().isNoContent());
    send(alice, get("/api/v1/lessons/" + l2), null).andExpect(status().isNotFound());
  }

  @Test
  void createsGetsAndUpdatesLessonsAndUnits() throws Exception {
    String course = createCourse(alice, "Art");
    String unit = createUnit(alice, course, "Colour");
    send(alice, patch("/api/v1/units/" + unit), "{\"title\":\" Colour theory \"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("Colour theory"))
        .andExpect(jsonPath("$.lessons", hasSize(0)));

    String lesson =
        idOf(
            send(
                    alice,
                    post("/api/v1/units/" + unit + "/lessons"),
                    """
                    {"title":"Primary colours","objectives":"Name them","notes":"Bring paint",
                     "durationMinutes":45}
                    """)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.unitId").value(unit))
                .andExpect(jsonPath("$.position").value(0))
                .andExpect(jsonPath("$.durationMinutes").value(45))
                .andExpect(jsonPath("$.objectives").value("Name them"))
                .andExpect(jsonPath("$.notes").value("Bring paint"))
                .andExpect(jsonPath("$.boardId").doesNotExist())
                .andExpect(jsonPath("$.resources", hasSize(0)))
                .andReturn()
                .getResponse()
                .getContentAsString());

    send(alice, patch("/api/v1/lessons/" + lesson), "{\"notes\":\"Bring brushes\"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.notes").value("Bring brushes"))
        .andExpect(jsonPath("$.durationMinutes").value(45));
    send(alice, patch("/api/v1/lessons/" + lesson), "{\"durationMinutes\":null}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.durationMinutes").doesNotExist())
        .andExpect(jsonPath("$.title").value("Primary colours"));
    send(alice, patch("/api/v1/lessons/" + lesson), "{\"durationMinutes\":0}")
        .andExpect(status().isBadRequest());
    send(alice, post("/api/v1/units/" + unit + "/lessons"), "{\"title\":\"\"}")
        .andExpect(status().isBadRequest());
  }

  // ---- Boards ----

  @Test
  void createsLinksAndUnlinksLessonBoards() throws Exception {
    String lesson =
        createLesson(alice, createUnit(alice, createCourse(alice, "Maths"), "U"), "Fractions");

    String created =
        send(alice, post("/api/v1/lessons/" + lesson + "/board"), null)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.title").value("Fractions"))
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.pageCount").value(1))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String board = JsonPath.read(created, "$.id");
    send(alice, get("/api/v1/lessons/" + lesson), null)
        .andExpect(jsonPath("$.boardId").value(board));
    send(alice, get("/api/v1/boards/" + board), null).andExpect(status().isOk());

    String existing = createBoard(alice, "Existing");
    send(alice, put("/api/v1/lessons/" + lesson + "/board"), "{\"boardId\":\"" + existing + "\"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.boardId").value(existing));
    send(alice, put("/api/v1/lessons/" + lesson + "/board"), "{\"boardId\":null}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.boardId").doesNotExist());
    // boardId must be present: an empty body does not silently unlink.
    send(alice, put("/api/v1/lessons/" + lesson + "/board"), "{}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("boardId"));

    // Another user's board, an unknown board and a deleted board are all 404.
    String bobs = createBoard(bob, "Bob's");
    String deleted = createBoard(alice, "Deleted");
    send(alice, delete("/api/v1/boards/" + deleted), null).andExpect(status().isNoContent());
    for (String target : List.of(bobs, UUID.randomUUID().toString(), deleted)) {
      send(alice, put("/api/v1/lessons/" + lesson + "/board"), "{\"boardId\":\"" + target + "\"}")
          .andExpect(status().isNotFound());
    }
    send(alice, get("/api/v1/lessons/" + lesson), null)
        .andExpect(jsonPath("$.boardId").doesNotExist());
  }

  @Test
  void deletingABoardUnlinksItsLessons() throws Exception {
    String unit = createUnit(alice, createCourse(alice, "Music"), "Rhythm");
    String l1 = createLesson(alice, unit, "Beats");
    String l2 = createLesson(alice, unit, "Bars");
    String board = createBoard(alice, "Shared board");
    for (String lesson : List.of(l1, l2)) {
      send(alice, put("/api/v1/lessons/" + lesson + "/board"), "{\"boardId\":\"" + board + "\"}")
          .andExpect(status().isOk());
    }

    send(alice, delete("/api/v1/boards/" + board), null).andExpect(status().isNoContent());

    for (String lesson : List.of(l1, l2)) {
      send(alice, get("/api/v1/lessons/" + lesson), null)
          .andExpect(jsonPath("$.boardId").doesNotExist());
    }
  }

  // ---- Resources ----

  @Test
  void attachesAndRemovesTheOwnersAssets() throws Exception {
    String lesson = createLesson(alice, createUnit(alice, createCourse(alice, "Geo"), "U"), "Maps");
    UUID image = upload(alice, "map.png", AssetFixtures.png(4, 3));
    UUID pdf = upload(alice, "atlas.pdf", AssetFixtures.pdf(2));

    String first =
        send(
                alice,
                post("/api/v1/lessons/" + lesson + "/resources"),
                "{\"assetId\":\"" + image + "\",\"label\":\" World map \"}")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.assetId").value(image.toString()))
            .andExpect(jsonPath("$.label").value("World map"))
            .andExpect(jsonPath("$.position").value(0))
            .andExpect(jsonPath("$.asset.id").value(image.toString()))
            .andExpect(jsonPath("$.asset.kind").value("IMAGE"))
            .andExpect(jsonPath("$.asset.width").value(4))
            .andExpect(jsonPath("$.asset.contentUrl").value("/api/v1/assets/" + image + "/content"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String second =
        idOf(
            send(
                    alice,
                    post("/api/v1/lessons/" + lesson + "/resources"),
                    "{\"assetId\":\"" + pdf + "\",\"label\":\"Atlas\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.position").value(1))
                .andExpect(jsonPath("$.asset.pageCount").value(2))
                .andReturn()
                .getResponse()
                .getContentAsString());

    send(alice, get("/api/v1/lessons/" + lesson), null)
        .andExpect(jsonPath("$.resources[*].label", contains("World map", "Atlas")))
        .andExpect(jsonPath("$.resources[1].asset.kind").value("PDF"));

    // Removing a resource keeps the asset and closes the gap.
    send(alice, delete("/api/v1/lessons/" + lesson + "/resources/" + idOf(first)), null)
        .andExpect(status().isNoContent());
    send(alice, get("/api/v1/assets/" + image), null).andExpect(status().isOk());
    send(alice, get("/api/v1/lessons/" + lesson), null)
        .andExpect(jsonPath("$.resources[*].id", contains(second)))
        .andExpect(jsonPath("$.resources[0].position").value(0));
    send(alice, delete("/api/v1/lessons/" + lesson + "/resources/" + idOf(first)), null)
        .andExpect(status().isNotFound());
  }

  @Test
  void resourcesOnlyPointAtTheOwnersLiveAssets() throws Exception {
    String lesson = createLesson(alice, createUnit(alice, createCourse(alice, "Geo"), "U"), "Maps");
    UUID bobs = upload(bob, "bob.png", AssetFixtures.png(1, 1));
    UUID gone = upload(alice, "gone.png", AssetFixtures.png(1, 1));
    send(alice, delete("/api/v1/assets/" + gone), null).andExpect(status().isNoContent());

    for (UUID asset : List.of(bobs, gone, UUID.randomUUID())) {
      send(
              alice,
              post("/api/v1/lessons/" + lesson + "/resources"),
              "{\"assetId\":\"" + asset + "\",\"label\":\"x\"}")
          .andExpect(status().isNotFound());
    }
    send(alice, post("/api/v1/lessons/" + lesson + "/resources"), "{\"label\":\"x\"}")
        .andExpect(status().isBadRequest());

    // A resource whose asset is deleted later is no longer listed.
    UUID later = upload(alice, "later.png", AssetFixtures.png(1, 1));
    send(
            alice,
            post("/api/v1/lessons/" + lesson + "/resources"),
            "{\"assetId\":\"" + later + "\",\"label\":\"Later\"}")
        .andExpect(status().isCreated());
    send(alice, delete("/api/v1/assets/" + later), null).andExpect(status().isNoContent());
    send(alice, get("/api/v1/lessons/" + lesson), null)
        .andExpect(jsonPath("$.resources", hasSize(0)));
  }

  // ---- Ownership ----

  @Test
  void everythingIsOwnerOnly() throws Exception {
    String course = createCourse(alice, "Private");
    String unit = createUnit(alice, course, "U");
    String lesson = createLesson(alice, unit, "L");
    UUID asset = upload(alice, "a.png", AssetFixtures.png(1, 1));
    String resource =
        idOf(
            send(
                    alice,
                    post("/api/v1/lessons/" + lesson + "/resources"),
                    "{\"assetId\":\"" + asset + "\",\"label\":\"R\"}")
                .andReturn()
                .getResponse()
                .getContentAsString());
    String bobsBoard = createBoard(bob, "Bob");
    UUID bobsAsset = upload(bob, "b.png", AssetFixtures.png(1, 1));

    for (Request request : everyRequest(course, unit, lesson, resource, bobsBoard, bobsAsset)) {
      send(bob, request.builder(), request.body())
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }
    send(bob, get("/api/v1/courses"), null).andExpect(jsonPath("$.totalItems").value(0));
    // Alice's data is untouched.
    send(alice, get("/api/v1/courses/" + course + "/outline"), null)
        .andExpect(jsonPath("$.title").value("Private"))
        .andExpect(jsonPath("$.units[0].lessons[0].id").value(lesson));
    send(alice, get("/api/v1/lessons/" + lesson), null)
        .andExpect(jsonPath("$.resources", hasSize(1)));
  }

  @Test
  void unitsAndLessonsOfADeletedCourseAreNotFound() throws Exception {
    String course = createCourse(alice, "Retired");
    String unit = createUnit(alice, course, "U");
    String lesson = createLesson(alice, unit, "L");
    UUID asset = upload(alice, "a.png", AssetFixtures.png(1, 1));
    String resource =
        idOf(
            send(
                    alice,
                    post("/api/v1/lessons/" + lesson + "/resources"),
                    "{\"assetId\":\"" + asset + "\",\"label\":\"R\"}")
                .andReturn()
                .getResponse()
                .getContentAsString());
    String board = createBoard(alice, "Mine");
    send(alice, delete("/api/v1/courses/" + course), null).andExpect(status().isNoContent());

    for (Request request : everyRequest(course, unit, lesson, resource, board, asset)) {
      send(alice, request.builder(), request.body()).andExpect(status().isNotFound());
    }
  }

  @Test
  void requiresAuthenticationAndCsrf() throws Exception {
    mvc.perform(get("/api/v1/courses")).andExpect(status().isUnauthorized());
    mvc.perform(
            post("/api/v1/courses")
                .cookie(alice.sessionCookie())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"No CSRF\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void deletingTheBoardRowKeepsTheLessonViaSetNull() throws Exception {
    String lesson = createLesson(alice, createUnit(alice, createCourse(alice, "X"), "U"), "L");
    String board = createBoard(alice, "Purged");
    send(alice, put("/api/v1/lessons/" + lesson + "/board"), "{\"boardId\":\"" + board + "\"}")
        .andExpect(status().isOk());

    // A later purge job hard-deletes board rows: the FK sets the link to null.
    jdbc.sql("DELETE FROM board WHERE id = :id").param("id", UUID.fromString(board)).update();

    assertThat(
            jdbc.sql("SELECT board_id FROM lesson WHERE id = :id")
                .param("id", UUID.fromString(lesson))
                .query(UUID.class)
                .optional())
        .isEmpty();
    send(alice, get("/api/v1/lessons/" + lesson), null)
        .andExpect(jsonPath("$.boardId").doesNotExist());
  }

  // ---- Helpers ----

  /** A request and its JSON body ({@code null} for none). */
  record Request(MockHttpServletRequestBuilder builder, String body) {}

  /** One request per endpoint that targets the given course, unit, lesson or resource. */
  private static List<Request> everyRequest(
      String course, String unit, String lesson, String resource, String board, UUID asset) {
    String courses = "/api/v1/courses/" + course;
    String units = "/api/v1/units/" + unit;
    String lessons = "/api/v1/lessons/" + lesson;
    return List.of(
        new Request(get(courses), null),
        new Request(patch(courses), "{\"title\":\"Taken\"}"),
        new Request(delete(courses), null),
        new Request(get(courses + "/outline"), null),
        new Request(post(courses + "/units"), "{\"title\":\"Taken\"}"),
        new Request(put(courses + "/units/order"), "{\"unitIds\":[\"" + unit + "\"]}"),
        new Request(patch(units), "{\"title\":\"Taken\"}"),
        new Request(delete(units), null),
        new Request(post(units + "/lessons"), "{\"title\":\"Taken\"}"),
        new Request(put(units + "/lessons/order"), "{\"lessonIds\":[\"" + lesson + "\"]}"),
        new Request(get(lessons), null),
        new Request(patch(lessons), "{\"title\":\"Taken\"}"),
        new Request(delete(lessons), null),
        new Request(post(lessons + "/board"), null),
        new Request(put(lessons + "/board"), "{\"boardId\":\"" + board + "\"}"),
        new Request(put(lessons + "/board"), "{\"boardId\":null}"),
        new Request(
            post(lessons + "/resources"), "{\"assetId\":\"" + asset + "\",\"label\":\"x\"}"),
        new Request(delete(lessons + "/resources/" + resource), null));
  }

  private ResultActions send(Session session, MockHttpServletRequestBuilder request, String body)
      throws Exception {
    MockHttpServletRequestBuilder withSession = session.apply(request);
    if (body != null) {
      withSession.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return mvc.perform(withSession);
  }

  private static String idOf(String json) {
    return JsonPath.read(json, "$.id");
  }

  private static String reorder(String field, String... ids) {
    return "{\""
        + field
        + "\":["
        + String.join(",", List.of(ids).stream().map(id -> "\"" + id + "\"").toList())
        + "]}";
  }

  private String createCourse(Session session, String title) throws Exception {
    return created(session, post("/api/v1/courses"), title);
  }

  private String createUnit(Session session, String course, String title) throws Exception {
    return created(session, post("/api/v1/courses/" + course + "/units"), title);
  }

  private String createLesson(Session session, String unit, String title) throws Exception {
    return created(session, post("/api/v1/units/" + unit + "/lessons"), title);
  }

  private String createBoard(Session session, String title) throws Exception {
    return created(session, post("/api/v1/boards"), title);
  }

  private String created(Session session, MockHttpServletRequestBuilder request, String title)
      throws Exception {
    return idOf(
        send(session, request, "{\"title\":\"" + title + "\"}")
            .andExpect(status().isCreated())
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
}
