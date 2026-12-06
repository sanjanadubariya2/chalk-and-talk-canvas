package com.chalkandtalk.board;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Canvas document test fixtures (clearly labelled test data, never product data).
 *
 * <ul>
 *   <li>{@link #schemaDocExample()}: the canonical example of {@code
 *       docs/architecture/canvas-document-schema.md} section 7, read from the document itself.
 *   <li>{@link #everyElementType()}: {@code src/test/resources/canvas/every-element-type.json}, one
 *       valid element of every type and every shape parameter, on two pages.
 * </ul>
 *
 * <p>Both use the board ID {@link #BOARD_ID}; {@link #forBoard} rewrites it for a real board.
 */
public final class CanvasFixtures {

  public static final String BOARD_ID = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01";
  public static final String PAGE_ID = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02";
  public static final String PAGE_2_ID = "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e03";

  /** Element IDs of {@link #everyElementType()}, by role. */
  public static final Map<String, String> ELEMENTS =
      Map.ofEntries(
          Map.entry("group", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10"),
          Map.entry("stroke", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11"),
          Map.entry("polygon", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e12"),
          Map.entry("sticky-note", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e13"),
          Map.entry("sector", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e14"),
          Map.entry("ring", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e15"),
          Map.entry("rounded-rectangle", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e16"),
          Map.entry("line", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e17"),
          Map.entry("text", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e18"),
          Map.entry("image", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e19"),
          Map.entry("custom", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e1a"),
          Map.entry("text-2", "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e1b"));

  public static final JsonMapper JSON = JsonMapper.builder().build();

  private static final Pattern EXAMPLE =
      Pattern.compile("## 7\\. Example\\s+```json\\n(.*?)\\n```", Pattern.DOTALL);

  private CanvasFixtures() {}

  /** The example document of the schema doc, section 7. */
  public static ObjectNode schemaDocExample() {
    String property = System.getProperty("canvasSchema.docFile");
    if (property == null) {
      throw new IllegalStateException("canvasSchema.docFile is not set; run the tests with Gradle");
    }
    try {
      Matcher matcher = EXAMPLE.matcher(Files.readString(Path.of(property)));
      if (!matcher.find()) {
        throw new IllegalStateException("No section 7 example in " + property);
      }
      return (ObjectNode) JSON.readTree(matcher.group(1));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** One valid element of every type (see the class comment). */
  public static ObjectNode everyElementType() {
    try (InputStream in =
        CanvasFixtures.class.getResourceAsStream("/canvas/every-element-type.json")) {
      return (ObjectNode) JSON.readTree(in);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The element with role {@code role} in {@code document} (see {@link #ELEMENTS}). */
  public static ObjectNode element(JsonNode document, String role) {
    return (ObjectNode) document.get("elements").get(ELEMENTS.get(role));
  }

  /** {@code document} with its {@code boardId} replaced. */
  public static ObjectNode forBoard(ObjectNode document, String boardId) {
    document.put("boardId", boardId);
    return document;
  }

  public static String json(JsonNode document) {
    return JSON.writeValueAsString(document);
  }
}
