package com.chalkandtalk.shared.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** CR-A1-9: every response property is listed as required, and is really always written. */
@IntegrationTest
class RequiredResponseFieldsTest {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final String REF_PREFIX = "#/components/schemas/";

  @Autowired MockMvc mvc;

  @Test
  void everyResponseSchemaListsAllItsPropertiesAsRequired() throws Exception {
    JsonNode spec = spec();
    JsonNode schemas = spec.path("components").path("schemas");
    Set<String> responses = new TreeSet<>();
    Set<String> requests = new TreeSet<>();
    for (JsonNode path : spec.path("paths").values()) {
      for (JsonNode operation : path.values()) {
        collect(operation.path("responses"), responses);
        collect(operation.path("requestBody"), requests);
        collect(operation.path("parameters"), requests);
      }
    }
    closure(responses, schemas);
    closure(requests, schemas);

    assertThat(responses)
        .contains(
            "BoardResponse", "AssetResponse", "UserResponse", "CapabilitiesResponse", "Features");
    assertThat(responses)
        .as("schemas shared by requests and responses")
        .doesNotContainAnyElementsOf(requests);
    for (String name : responses) {
      JsonNode schema = schemas.path(name);
      Set<String> properties = new TreeSet<>(schema.path("properties").propertyNames());
      Set<String> required = new TreeSet<>();
      schema.path("required").values().forEach(value -> required.add(value.asString()));
      assertThat(required).as(name).isEqualTo(properties);
    }
    // Nullable values stay nullable: required means "always present", possibly null.
    JsonNode thumbnail = schemas.path("BoardResponse").path("properties").path("thumbnailUrl");
    assertThat(thumbnail.path("type").toString()).contains("null");
  }

  @Test
  void nullValuesAreWrittenNotOmitted() throws Exception {
    Session session = TestUsers.register(mvc);
    String body =
        mvc.perform(
                session
                    .apply(post("/api/v1/boards"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"Wire format\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    JsonNode board = JSON.readTree(body);
    assertThat(board.has("thumbnailUrl")).isTrue();
    assertThat(board.get("thumbnailUrl").isNull()).isTrue();
  }

  private JsonNode spec() throws Exception {
    return JSON.readTree(
        mvc.perform(get("/v3/api-docs").with(user("openapi-test")))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
  }

  private static void collect(JsonNode node, Set<String> into) {
    if (node.isObject()) {
      JsonNode ref = node.get("$ref");
      if (ref != null && ref.asString().startsWith(REF_PREFIX)) {
        into.add(ref.asString().substring(REF_PREFIX.length()));
      }
      node.values().forEach(child -> collect(child, into));
    } else if (node.isArray()) {
      node.values().forEach(child -> collect(child, into));
    }
  }

  private static void closure(Set<String> names, JsonNode schemas) {
    Set<String> pending = new HashSet<>(names);
    while (!pending.isEmpty()) {
      Set<String> reached = new TreeSet<>();
      pending.forEach(name -> collect(schemas.path(name), reached));
      reached.removeAll(names);
      names.addAll(reached);
      pending = reached;
    }
  }
}
