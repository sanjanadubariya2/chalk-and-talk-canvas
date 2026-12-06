package com.chalkandtalk.board.web;

import static com.chalkandtalk.board.CanvasFixtures.element;
import static com.chalkandtalk.board.CanvasFixtures.everyElementType;
import static com.chalkandtalk.board.CanvasFixtures.forBoard;
import static com.chalkandtalk.board.CanvasFixtures.json;
import static com.chalkandtalk.board.CanvasFixtures.schemaDocExample;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.board.CanvasFixtures;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.node.ObjectNode;

/**
 * Full JSON Schema validation of {@code PUT /boards/{id}/document} through the real endpoint,
 * security chain and PostgreSQL (A3-T3b).
 */
@IntegrationTest
class BoardDocumentValidationTest {

  @Autowired MockMvc mvc;

  Session alice;
  String boardId;

  @BeforeEach
  void board() throws Exception {
    alice = TestUsers.register(mvc);
    boardId = BoardControllerTest.createBoard(mvc, alice, "Validation board");
  }

  private ResultActions save(String ifMatch, String body) throws Exception {
    var request =
        put("/api/v1/boards/" + boardId + "/document")
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
    if (ifMatch != null) {
      request.header("If-Match", ifMatch);
    }
    return mvc.perform(alice.apply(request));
  }

  private ResultActions load() throws Exception {
    return mvc.perform(alice.apply(get("/api/v1/boards/" + boardId + "/document")));
  }

  private String elementPointer(String role, String member) {
    return "/elements/" + CanvasFixtures.ELEMENTS.get(role) + "/" + member;
  }

  @Test
  void canonicalSchemaDocExampleSavesAndRoundTrips() throws Exception {
    String doc = json(forBoard(schemaDocExample(), boardId));
    save("\"1\"", doc).andExpect(status().isOk()).andExpect(header().string("ETag", "\"2\""));
    load().andExpect(status().isOk()).andExpect(content().json(doc));
  }

  @Test
  void everyElementTypeSavesAndRoundTrips() throws Exception {
    String doc = json(forBoard(everyElementType(), boardId));
    save("\"1\"", doc).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2));
    load().andExpect(content().json(doc));
  }

  @Test
  void theInitialDocumentOfANewBoardCanBeSavedBackUnchanged() throws Exception {
    String initial = load().andReturn().getResponse().getContentAsString();
    save("\"1\"", initial).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2));
  }

  @Test
  void schemaViolationIs400ProblemWithJsonPointerFieldsAndIsNotSaved() throws Exception {
    ObjectNode doc = forBoard(everyElementType(), boardId);
    element(doc, "stroke").put("tool", "marker");
    ((ObjectNode) element(doc, "sector").get("fill")).put("color", "blue");

    save("\"1\"", json(doc))
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.type").value("https://chalkandtalk.app/problems/validation"))
        .andExpect(jsonPath("$.status").value(400))
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.requestId").isNotEmpty())
        .andExpect(jsonPath("$.errors", hasSize(2)))
        .andExpect(jsonPath("$.errors[0].field").value(elementPointer("stroke", "tool")))
        .andExpect(
            jsonPath("$.errors[0].message")
                .value("does not have a value in the enumeration [\"pen\", \"highlighter\"]"))
        .andExpect(jsonPath("$.errors[1].field").value(elementPointer("sector", "fill/color")));

    mvc.perform(alice.apply(get("/api/v1/boards/" + boardId)))
        .andExpect(jsonPath("$.revision").value(1));
  }

  @Test
  void unknownElementTypeIs400OnTheTypeField() throws Exception {
    ObjectNode doc = forBoard(everyElementType(), boardId);
    element(doc, "image").put("type", "video");
    save("\"1\"", json(doc))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors", hasSize(1)))
        .andExpect(jsonPath("$.errors[0].field").value(elementPointer("image", "type")));
  }

  @Test
  void invariantViolationIs400() throws Exception {
    ObjectNode doc = forBoard(everyElementType(), boardId);
    element(doc, "line").put("index", "a1");
    element(doc, "polygon").remove("sides");
    save("\"1\"", json(doc))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors", hasSize(2)))
        .andExpect(jsonPath("$.errors[0].field").value(elementPointer("polygon", "sides")))
        .andExpect(jsonPath("$.errors[1].field").value(elementPointer("line", "index")));
  }

  @Test
  void errorsAreCappedAtTwenty() throws Exception {
    ObjectNode doc = forBoard(everyElementType(), boardId);
    ObjectNode elements = (ObjectNode) doc.get("elements");
    for (int i = 0; i < 40; i++) {
      String id = UUID.randomUUID().toString();
      elements.putObject(id).put("id", id).put("type", "group");
    }
    save("\"1\"", json(doc))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors", hasSize(20)));
  }

  @Test
  void unsupportedSchemaVersionIs422WithTheSupportedVersion() throws Exception {
    ObjectNode doc = forBoard(everyElementType(), boardId);
    doc.put("schemaVersion", 2);
    save("\"1\"", json(doc))
        .andExpect(status().isUnprocessableContent())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.type").value("https://chalkandtalk.app/problems/validation"))
        .andExpect(jsonPath("$.supportedSchemaVersion").value(1))
        .andExpect(jsonPath("$.errors[0].field").value("/schemaVersion"));
  }

  @Test
  void schemaVersionOfTheWrongTypeIs400() throws Exception {
    ObjectNode doc = forBoard(everyElementType(), boardId);
    doc.put("schemaVersion", "1");
    save("\"1\"", json(doc))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("/schemaVersion"));
  }

  @Test
  void preconditionsAreUnchanged() throws Exception {
    String valid = json(forBoard(everyElementType(), boardId));
    save(null, valid)
        .andExpect(status().isPreconditionRequired())
        .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
    save("\"1\"", valid).andExpect(status().isOk());
    save("\"1\"", valid)
        .andExpect(status().isPreconditionFailed())
        .andExpect(jsonPath("$.code").value("REVISION_MISMATCH"))
        .andExpect(jsonPath("$.currentRevision").value(2));
  }
}
