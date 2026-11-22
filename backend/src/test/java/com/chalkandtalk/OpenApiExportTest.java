package com.chalkandtalk;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.TreeMap;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Not a regular test: run by {@code ./gradlew exportOpenApi}, which writes the springdoc document
 * to {@code contracts/openapi/openapi.json}. Excluded from {@code ./gradlew test}.
 */
@Tag("openapi-export")
@IntegrationTest
class OpenApiExportTest {

  @Autowired MockMvc mvc;

  @Test
  void exportOpenApiDocument() throws Exception {
    String output = System.getProperty("openapi.output");
    assertThat(output).as("system property openapi.output").isNotBlank();

    // The API docs are not on the public allow-list, so the export authenticates as a test user.
    String json =
        mvc.perform(get("/v3/api-docs").with(user("openapi-export")))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);

    JsonMapper mapper = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT).build();
    // Keys are sorted so the export is byte-stable: the CI freshness check (ADR-003) diffs it.
    JsonNode tree = sorted(mapper, mapper.readTree(json));
    assertThat(tree.path("paths").has("/api/v1/system/capabilities")).isTrue();

    Path target = Path.of(output);
    Files.createDirectories(target.getParent());
    Files.writeString(target, mapper.writeValueAsString(tree) + "\n", StandardCharsets.UTF_8);
  }

  /** A copy of {@code node} with every object's properties in key order (arrays keep order). */
  private static JsonNode sorted(JsonMapper mapper, JsonNode node) {
    if (node.isObject()) {
      ObjectNode copy = mapper.createObjectNode();
      TreeMap<String, JsonNode> byKey = new TreeMap<>();
      node.properties().forEach(entry -> byKey.put(entry.getKey(), entry.getValue()));
      byKey.forEach((key, value) -> copy.set(key, sorted(mapper, value)));
      return copy;
    }
    if (node.isArray()) {
      ArrayNode copy = mapper.createArrayNode();
      node.values().forEach(value -> copy.add(sorted(mapper, value)));
      return copy;
    }
    return node;
  }
}
