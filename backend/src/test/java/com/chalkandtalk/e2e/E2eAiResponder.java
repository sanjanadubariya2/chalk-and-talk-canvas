package com.chalkandtalk.e2e;

import com.chalkandtalk.ai.internal.AiProvider;
import com.chalkandtalk.ai.internal.StubAiProvider;
import com.chalkandtalk.ai.internal.StubAiProvider.Script;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * Deterministic replies of the test-only stub provider in the E2E profile, so Playwright can run
 * the Copilot scenarios (S6, A6-T4) against the real backend.
 *
 * <p>Every reply starts with {@value #LABEL}, so a stub reply can never pass for a real assistant.
 * When the request offers the proposal tool, the reply also calls it with a valid layout for that
 * tool (worked example, practice questions, worksheet, mind map or table); for {@code GENERAL},
 * only when the message contains {@code [e2e:proposal]}.
 *
 * <p>Markers in the message text select failure modes:
 *
 * <ul>
 *   <li>{@code [e2e:invalid-proposal]}: the tool call is invalid, so the server discards it and
 *       counts it in {@code done.proposalsRejected};
 *   <li>{@code [e2e:no-proposal]}: text only;
 *   <li>{@code [e2e:unavailable]}: the provider fails before any text ({@code
 *       AI_PROVIDER_UNAVAILABLE} after the one retry);
 *   <li>{@code [e2e:blocked]}: {@code AI_CONTENT_BLOCKED};
 *   <li>{@code [e2e:slow]}: 800 ms before each part;
 *   <li>{@code [e2e:hang]}: after the text, the provider waits until the stream is cancelled or
 *       times out (for the Stop button and timeout states).
 * </ul>
 */
@Component
@Profile("e2e")
class E2eAiResponder {

  static final String LABEL = "**[E2E stub reply]**";

  E2eAiResponder(StubAiProvider stub) {
    stub.respondWith(this::respond);
  }

  Script respond(AiProvider.Request request) {
    String text = request.userText();
    if (text.contains("[e2e:unavailable]")) {
      return Script.of().failingWith(AiProvider.ProviderException.Kind.UNAVAILABLE);
    }
    if (text.contains("[e2e:blocked]")) {
      return Script.of().failingWith(AiProvider.ProviderException.Kind.CONTENT_BLOCKED);
    }
    List<Object> parts = new ArrayList<>();
    parts.add(LABEL + " ");
    parts.add("This scripted reply comes from the test-only stub provider. ");
    AiProvider.ProposalTool tool = request.proposalTool();
    if (tool != null && !text.contains("[e2e:no-proposal]")) {
      Set<String> kinds = kinds(tool.inputSchema());
      boolean general = kinds.contains("step") && kinds.contains("question");
      if (!general || text.contains("[e2e:proposal]")) {
        parts.add("The suggestion is ready to place on the board.");
        parts.add(
            Script.tool(
                text.contains("[e2e:invalid-proposal]")
                    ? "{\"summary\":\"\",\"items\":[]}"
                    : arguments(tool.inputSchema(), kinds)));
      }
    }
    Script script = Script.of(parts.toArray());
    if (text.contains("[e2e:hang]")) {
      script = script.hanging();
    }
    return text.contains("[e2e:slow]") ? script.withPause(Duration.ofMillis(800)) : script;
  }

  private static Set<String> kinds(JsonNode schema) {
    Set<String> kinds = new HashSet<>();
    schema.at("/properties/items/items/properties/kind/enum").forEach(k -> kinds.add(k.asString()));
    return kinds;
  }

  /** A valid layout for the offered tool. */
  private static String arguments(JsonNode schema, Set<String> kinds) {
    if (schema.at("/properties/centre").isObject()) {
      return """
      {"summary":"Mind map: Fractions (E2E stub)","centre":"Fractions","branches":[
        {"label":"Equivalent fractions","children":["1/2 = 2/4","Simplifying"]},
        {"label":"Common denominators","children":["Least common multiple"]},
        {"label":"Adding fractions"}]}
      """;
    }
    if (schema.at("/properties/header").isObject()) {
      return """
      {"summary":"Table: fractions and decimals (E2E stub)","title":"Fractions and decimals",
       "header":["Fraction","Decimal"],"rows":[["1/2","0.5"],["3/4","0.75"]]}
      """;
    }
    if (kinds.contains("section")) {
      return """
      {"summary":"Worksheet: equivalent fractions (E2E stub)","items":[
        {"kind":"heading","text":"Equivalent fractions"},
        {"kind":"paragraph","text":"Answer every question."},
        {"kind":"section","text":"Warm-up"},
        {"kind":"question","text":"1/2 = ?/4"},
        {"kind":"section","text":"Practice"},
        {"kind":"question","text":"2/3 = ?/9"}]}
      """;
    }
    if (kinds.contains("step")) {
      return """
      {"summary":"Worked example: 3/4 + 1/8 (E2E stub)","items":[
        {"kind":"heading","text":"Worked example: 3/4 + 1/8"},
        {"kind":"step","text":"Find a common denominator: 8."},
        {"kind":"step","text":"Rewrite 3/4 as 6/8."},
        {"kind":"step","text":"Add the numerators: 6/8 + 1/8 = 7/8.","highlight":true}]}
      """;
    }
    return """
    {"summary":"Two practice questions (E2E stub)","items":[
      {"kind":"heading","text":"Practice"},
      {"kind":"question","text":"1/2 + 1/4 = ?"},
      {"kind":"question","text":"2/3 + 1/6 = ?"}]}
    """;
  }
}
