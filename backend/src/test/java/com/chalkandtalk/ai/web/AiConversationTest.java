package com.chalkandtalk.ai.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.ai.internal.AiHousekeepingAccess;
import com.chalkandtalk.ai.internal.AiIntent;
import com.chalkandtalk.ai.internal.AiProvider;
import com.chalkandtalk.ai.internal.AiService;
import com.chalkandtalk.ai.internal.AiService.PreparedStream;
import com.chalkandtalk.ai.internal.AiStreamer;
import com.chalkandtalk.ai.internal.MessageCommand;
import com.chalkandtalk.ai.internal.StubAiProvider;
import com.chalkandtalk.ai.internal.StubAiProvider.Script;
import com.chalkandtalk.shared.api.RequestIds;
import com.jayway.jsonpath.JsonPath;
import java.io.IOException;
import java.io.OutputStream;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The AI endpoints with the test-profile stub provider (AI contract sections 4 to 6, 10 and 11).
 * Limits are lowered so the 429 paths are reachable quickly.
 */
@IntegrationTest
@ActiveProfiles("test")
@TestPropertySource(
    properties = {
      "chalkandtalk.ai.provider=stub",
      "chalkandtalk.ai.model=stub-model",
      "chalkandtalk.ai.rate-limit-per-minute=4",
      "chalkandtalk.ai.conversations-per-hour=6",
      "chalkandtalk.ai.provider-idle-timeout-seconds=2",
      "chalkandtalk.ai.heartbeat-interval=500ms"
    })
class AiConversationTest {

  static final JsonMapper JSON = JsonMapper.builder().build();
  static final String AI = "/api/v1/ai/conversations";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired StubAiProvider stub;
  @Autowired AiService service;
  @Autowired AiStreamer streamer;
  @Autowired AiHousekeepingAccess housekeeping;

  Session alice;
  Session bob;
  String board;
  String page;

  @BeforeEach
  void setUp() throws Exception {
    stub.reset();
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
    board = createBoard(alice, "Fractions");
    page = firstPage(alice, board);
  }

  @AfterEach
  void tearDown() {
    stub.reset();
  }

  // ---- capabilities and conversations

  @Test
  void capabilitiesReportAiEnabledWithTheStub() throws Exception {
    mvc.perform(get("/api/v1/system/capabilities"))
        .andExpect(jsonPath("$.features.ai").value(true));
  }

  @Test
  void createsAConversationWithLocationAndEmptyMessages() throws Exception {
    mvc.perform(
            alice
                .apply(post(AI))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"boardId\":\"" + board + "\",\"title\":\"  Adding fractions  \"}"))
        .andExpect(status().isCreated())
        .andExpect(header().string("Location", startsWith(AI + "/")))
        .andExpect(jsonPath("$.title").value("Adding fractions"))
        .andExpect(jsonPath("$.boardId").value(board))
        .andExpect(jsonPath("$.lessonId").value(nullValue()))
        .andExpect(jsonPath("$.messageCount").value(0))
        .andExpect(jsonPath("$.messages.length()").value(0));
  }

  @Test
  void createRejectsForeignBoardsUnknownFieldsAndBadTitles() throws Exception {
    create(bob, "{\"boardId\":\"" + board + "\"}").andExpect(status().isNotFound());
    create(alice, "{\"boardId\":\"" + board + "\",\"lessonId\":\"" + UUID.randomUUID() + "\"}")
        .andExpect(status().isNotFound());
    create(alice, "{\"boardId\":\"" + board + "\",\"colour\":\"red\"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("colour"));
    create(alice, "{\"boardId\":\"" + board + "\",\"title\":\"   \"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("title"));
    create(alice, "{}").andExpect(status().isBadRequest());
  }

  @Test
  void listsSummariesNewestFirstAndFiltersByBoard() throws Exception {
    String other = createBoard(alice, "Other");
    String first = conversation(alice, board);
    String second = conversation(alice, other);

    mvc.perform(alice.apply(get(AI)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(2))
        .andExpect(jsonPath("$.items[0].id").value(second))
        .andExpect(jsonPath("$.items[0].messages").doesNotExist())
        .andExpect(jsonPath("$.totalItems").value(2));
    mvc.perform(alice.apply(get(AI).param("boardId", board)))
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.items[0].id").value(first));
    // An unowned board filter is an empty page, not 404.
    mvc.perform(bob.apply(get(AI).param("boardId", board)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(0));
    mvc.perform(bob.apply(get(AI + "/" + first))).andExpect(status().isNotFound());
  }

  @Test
  void createIsLimitedPerHour() throws Exception {
    for (int i = 0; i < 6; i++) {
      conversation(alice, board);
    }
    create(alice, "{\"boardId\":\"" + board + "\"}")
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
        .andExpect(jsonPath("$.limit").value("CONVERSATIONS_PER_HOUR"))
        .andExpect(header().exists("Retry-After"));
  }

  // ---- streaming

  @Test
  void streamsAReplyAndStoresBothMessages() throws Exception {
    stub.script(Script.reply("A common denominator ", "lets us add the parts."));
    String id = conversation(alice, board);

    MvcResult result = send(alice, id, message("Why do we need a common denominator?", "EXPLAIN"));
    String body = result.getResponse().getContentAsString();

    assertThat(result.getResponse().getContentType()).startsWith("text/event-stream");
    assertThat(result.getResponse().getHeader("Cache-Control"))
        .contains("no-cache", "no-transform");
    assertThat(result.getResponse().getHeader("X-Accel-Buffering")).isEqualTo("no");
    assertThat(body).startsWith(": open\n\n");
    List<Event> events = events(body);
    assertThat(events).extracting(Event::name).containsExactly("delta", "delta", "done");
    assertThat(events).extracting(Event::id).containsExactly(1L, 2L, 3L);
    JsonNode done = events.getLast().data();
    assertThat(done.get("status").asString()).isEqualTo("COMPLETE");
    assertThat(done.get("finishReason").asString()).isEqualTo("END_TURN");
    assertThat(done.get("usage").get("inputTokens").asLong()).isEqualTo(1200);
    assertThat(done.get("usage").get("outputTokens").asLong()).isEqualTo(30);
    assertThat(done.get("contextRevision").asLong()).isEqualTo(1);
    assertThat(done.get("proposalsRejected").asInt()).isZero();
    assertThat(done.get("quota").get("dailyTokenLimit").asLong()).isEqualTo(300000);
    assertThat(done.get("quota").get("dailyTokensUsed").asLong()).isEqualTo(1230);
    String messageId = done.get("messageId").asString();
    assertThat(events.getFirst().data().get("messageId").asString()).isEqualTo(messageId);
    assertThat(events.getFirst().data().get("blockIndex").asInt()).isZero();

    mvc.perform(alice.apply(get(AI + "/" + id)))
        .andExpect(jsonPath("$.title").value("Why do we need a common denominator?"))
        .andExpect(jsonPath("$.messageCount").value(2))
        .andExpect(jsonPath("$.messages[0].role").value("USER"))
        .andExpect(jsonPath("$.messages[0].status").value("COMPLETE"))
        .andExpect(jsonPath("$.messages[0].intent").value("EXPLAIN"))
        .andExpect(jsonPath("$.messages[0].context.pageId").value(page))
        .andExpect(
            jsonPath("$.messages[0].content[0].text").value("Why do we need a common denominator?"))
        .andExpect(jsonPath("$.messages[0].usage").value(nullValue()))
        .andExpect(jsonPath("$.messages[1].id").value(messageId))
        .andExpect(jsonPath("$.messages[1].role").value("ASSISTANT"))
        .andExpect(jsonPath("$.messages[1].status").value("COMPLETE"))
        .andExpect(jsonPath("$.messages[1].intent").value(nullValue()))
        .andExpect(jsonPath("$.messages[1].context").value(nullValue()))
        .andExpect(jsonPath("$.messages[1].content[0].type").value("text"))
        .andExpect(
            jsonPath("$.messages[1].content[0].text")
                .value("A common denominator lets us add the parts."))
        .andExpect(jsonPath("$.messages[1].usage.inputTokens").value(1200))
        .andExpect(jsonPath("$.messages[1].error").value(nullValue()));
  }

  @Test
  void sendsBoardContentAsDataAndNeverIds() throws Exception {
    String id = conversation(alice, board);
    send(alice, id, message("Explain this board.", "EXPLAIN"));

    AiProvider.Request request = stub.requests().getLast();
    assertThat(request.model()).isEqualTo("stub-model");
    assertThat(request.data()).contains("Board title: Fractions", "Current page: 1 of 1");
    assertThat(request.data()).doesNotContain(board, page, alice.email());
    assertThat(request.system()).doesNotContain("Fractions");
    assertThat(request.userText()).isEqualTo("Explain this board.");
    assertThat(request.maxOutputTokens()).isEqualTo(4000);
  }

  @Test
  void includesHistoryOnLaterMessages() throws Exception {
    stub.script(Script.reply("First answer."));
    String id = conversation(alice, board);
    send(alice, id, message("First question", "EXPLAIN"));
    send(alice, id, message("Follow-up", "GENERAL"));

    List<AiProvider.Turn> history = stub.requests().getLast().history();
    assertThat(history)
        .extracting(AiProvider.Turn::text)
        .containsExactly("First question", "First answer.");
    assertThat(history).extracting(AiProvider.Turn::assistant).containsExactly(false, true);
  }

  @Test
  void aProviderFailureIsAnErrorEventAndAFailedMessage() throws Exception {
    stub.script(
        Script.reply("Partial ")
            .withResult(new AiProvider.Result(false, null, null))
            .failingWith(AiProvider.ProviderException.Kind.UNAVAILABLE));
    String id = conversation(alice, board);

    MvcResult result = send(alice, id, message("Explain", "EXPLAIN"), "req-fail-1");
    List<Event> events = events(result.getResponse().getContentAsString());

    assertThat(events).extracting(Event::name).containsExactly("delta", "error");
    JsonNode error = events.getLast().data();
    assertThat(error.get("code").asString()).isEqualTo("AI_PROVIDER_UNAVAILABLE");
    assertThat(error.get("retryable").asBoolean()).isTrue();
    assertThat(error.get("message").asString())
        .isEqualTo("The AI service is not responding right now. Please try again in a minute.");
    assertThat(error.get("requestId").asString()).isEqualTo("req-fail-1");
    assertThat(error.get("usage").isNull()).isTrue();
    mvc.perform(alice.apply(get(AI + "/" + id)))
        .andExpect(jsonPath("$.messages[1].status").value("FAILED"))
        .andExpect(jsonPath("$.messages[1].content[0].text").value("Partial "))
        .andExpect(jsonPath("$.messages[1].error.code").value("AI_PROVIDER_UNAVAILABLE"));
  }

  @Test
  void retriesOnceBeforeTheFirstDelta() throws Exception {
    stub.scripts(
        Script.reply().failingWith(AiProvider.ProviderException.Kind.UNAVAILABLE),
        Script.reply("Recovered."));
    String id = conversation(alice, board);

    List<Event> events =
        events(send(alice, id, message("Explain", "EXPLAIN")).getResponse().getContentAsString());

    assertThat(events).extracting(Event::name).containsExactly("delta", "done");
    assertThat(stub.requests()).hasSize(2);
  }

  @Test
  void misconfiguredAndBlockedProvidersAreNotRetryable() throws Exception {
    stub.script(Script.reply().failingWith(AiProvider.ProviderException.Kind.MISCONFIGURED));
    String id = conversation(alice, board);
    JsonNode error =
        events(send(alice, id, message("Explain", "EXPLAIN")).getResponse().getContentAsString())
            .getLast()
            .data();
    assertThat(error.get("code").asString()).isEqualTo("AI_PROVIDER_UNAVAILABLE");
    assertThat(error.get("retryable").asBoolean()).isFalse();
    assertThat(error.get("message").asString()).contains("tell your administrator");

    stub.script(Script.reply().failingWith(AiProvider.ProviderException.Kind.CONTENT_BLOCKED));
    error =
        events(send(alice, id, message("Explain", "EXPLAIN")).getResponse().getContentAsString())
            .getLast()
            .data();
    assertThat(error.get("code").asString()).isEqualTo("AI_CONTENT_BLOCKED");
  }

  @Test
  void anEmptyReplyIsOutputInvalid() throws Exception {
    stub.script(Script.reply());
    String id = conversation(alice, board);
    JsonNode error =
        events(send(alice, id, message("Explain", "EXPLAIN")).getResponse().getContentAsString())
            .getLast()
            .data();
    assertThat(error.get("code").asString()).isEqualTo("AI_OUTPUT_INVALID");
  }

  @Test
  void maxTokensEndsWithDone() throws Exception {
    stub.script(Script.reply("Cut").withResult(new AiProvider.Result(true, 10L, 4000L)));
    String id = conversation(alice, board);
    JsonNode done =
        events(send(alice, id, message("Explain", "EXPLAIN")).getResponse().getContentAsString())
            .getLast()
            .data();
    assertThat(done.get("finishReason").asString()).isEqualTo("MAX_TOKENS");
  }

  @Test
  void maxTokensWithNoContentIsOutputInvalidButAnyContentEndsWithDone() throws Exception {
    // API section 8 (#124 review): "token limit with no output".
    AiProvider.Result cut = new AiProvider.Result(true, 10L, 4000L);
    stub.scripts(
        Script.reply().withResult(cut),
        Script.of(Script.tool("{\"summary\":\"x\"}")).withResult(cut),
        Script.of(Script.tool(WORKED_TOOL)).withResult(cut));
    String id = conversation(alice, board);

    List<Event> empty =
        events(send(alice, id, message("Explain", "EXPLAIN")).getResponse().getContentAsString());
    assertThat(empty).extracting(Event::name).containsExactly("error");
    assertThat(empty.getFirst().data().get("code").asString()).isEqualTo("AI_OUTPUT_INVALID");
    assertThat(empty.getFirst().data().at("/usage/outputTokens").asLong()).isEqualTo(4000);

    List<Event> invalidOnly =
        events(
            send(alice, id, message("Show it", "WORKED_EXAMPLE"))
                .getResponse()
                .getContentAsString());
    assertThat(invalidOnly).extracting(Event::name).containsExactly("error");
    assertThat(invalidOnly.getFirst().data().get("code").asString()).isEqualTo("AI_OUTPUT_INVALID");

    List<Event> proposalOnly =
        events(
            send(alice, id, message("Show it", "WORKED_EXAMPLE"))
                .getResponse()
                .getContentAsString());
    assertThat(proposalOnly).extracting(Event::name).containsExactly("proposal", "done");
    assertThat(proposalOnly.getLast().data().get("finishReason").asString())
        .isEqualTo("MAX_TOKENS");
  }

  @Test
  void aSilentProviderTimesOutWithHeartbeatsMeanwhile() throws Exception {
    stub.script(Script.reply("Thinking").hanging());
    String id = conversation(alice, board);

    String body = send(alice, id, message("Explain", "EXPLAIN")).getResponse().getContentAsString();

    assertThat(body).contains(": keep-alive\n\n");
    List<Event> events = events(body);
    assertThat(events.getLast().name()).isEqualTo("error");
    assertThat(events.getLast().data().get("code").asString()).isEqualTo("AI_TIMEOUT");
    assertThat(stub.cancelled().await(5, TimeUnit.SECONDS)).isTrue();
    mvc.perform(alice.apply(get(AI + "/" + id)))
        .andExpect(jsonPath("$.messages[1].status").value("FAILED"))
        .andExpect(jsonPath("$.messages[1].error.code").value("AI_TIMEOUT"));
  }

  // ---- CR-A6-8: request context on the stream thread

  @Test
  void streamThreadLogsAndPersistenceCarryTheCapturedOwnerAndRequestId() throws Exception {
    Logger logger = (Logger) LoggerFactory.getLogger(AiStreamer.class);
    ListAppender<ILoggingEvent> appender = new ListAppender<>();
    appender.start();
    logger.addAppender(appender);
    try {
      String id = conversation(alice, board);
      String requestThread = Thread.currentThread().getName();
      send(alice, id, message("Explain", "EXPLAIN"), "req-cr-a6-8");

      ILoggingEvent finished =
          appender.list.stream()
              .filter(e -> e.getFormattedMessage().startsWith("AI reply complete"))
              .findFirst()
              .orElseThrow();
      assertThat(finished.getMDCPropertyMap()).containsEntry(RequestIds.MDC_KEY, "req-cr-a6-8");
      assertThat(finished.getFormattedMessage()).contains(alice.userId().toString());
      assertThat(finished.getThreadName()).isNotEqualTo(requestThread);
      assertThat(stub.requests().getLast().requestId()).isEqualTo("req-cr-a6-8");
    } finally {
      logger.detachAppender(appender);
    }
    // Persistence on the stream thread used the captured owner.
    Map<String, Object> usage =
        jdbc.sql("SELECT input_tokens, output_tokens FROM ai_usage_daily WHERE owner_id = :owner")
            .param("owner", alice.userId())
            .query()
            .singleRow();
    assertThat(((Number) usage.get("input_tokens")).longValue()).isEqualTo(1200);
  }

  // ---- proposals (AI contract section 7)

  static final String WORKED_TOOL =
      "{\"summary\":\"Worked example: 3/4 + 1/8\",\"items\":["
          + "{\"kind\":\"heading\",\"text\":\"3/4 + 1/8\"},"
          + "{\"kind\":\"step\",\"text\":\"Rewrite 3/4 as 6/8.\"},"
          + "{\"kind\":\"step\",\"text\":\"6/8 + 1/8 = 7/8\",\"highlight\":true}]}";

  @Test
  void aValidToolCallStreamsAProposalBlockThatIsStoredButNeverApplied() throws Exception {
    long revision = documentRevision();
    stub.script(Script.of("Here is a worked example. ", Script.tool(WORKED_TOOL), "Accept it?"));
    String id = conversation(alice, board);

    List<Event> events =
        events(
            send(alice, id, message("Show 3/4 + 1/8", "WORKED_EXAMPLE"))
                .getResponse()
                .getContentAsString());

    assertThat(events)
        .extracting(Event::name)
        .containsExactly("delta", "proposal", "delta", "done");
    assertThat(events)
        .extracting(e -> e.data().path("blockIndex").asInt(-1))
        .containsExactly(0, 1, 2, -1);
    JsonNode proposal = events.get(1).data().get("proposal");
    assertThat(proposal.get("boardId").asString()).isEqualTo(board);
    assertThat(proposal.get("pageId").asString()).isEqualTo(page);
    assertThat(proposal.get("baseRevision").asLong()).isEqualTo(revision);
    assertThat(proposal.get("summary").asString()).isEqualTo("Worked example: 3/4 + 1/8");
    assertThat(proposal.get("operations").size()).isEqualTo(4);
    for (JsonNode operation : proposal.get("operations")) {
      assertThat(operation.get("op").asString()).isEqualTo("insert");
      assertThat(List.of("text", "shape")).contains(operation.at("/element/type").asString());
    }
    assertThat(events.getLast().data().get("proposalsRejected").asInt()).isZero();
    assertThat(stub.requests().getLast().proposalTool().name()).isEqualTo("propose_canvas_content");
    assertThat(stub.requests().getLast().system()).contains("propose_canvas_content");

    // GET returns exactly the streamed blocks.
    String stored =
        mvc.perform(alice.apply(get(AI + "/" + id)))
            .andExpect(jsonPath("$.messages[1].content.length()").value(3))
            .andExpect(jsonPath("$.messages[1].content[0].type").value("text"))
            .andExpect(jsonPath("$.messages[1].content[1].type").value("proposal"))
            .andExpect(jsonPath("$.messages[1].content[2].text").value("Accept it?"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(JSON.readTree(stored).at("/messages/1/content/1/proposal")).isEqualTo(proposal);
    // Section 7.5: the teacher applies proposals on the client; the board is unchanged.
    assertThat(documentRevision()).isEqualTo(revision);
    assertThat(documentElementCount()).isZero();
  }

  @Test
  void theProposalPassesTheSaveValidationWhenTheTeacherAppliesIt() throws Exception {
    stub.script(Script.of(Script.tool(WORKED_TOOL)));
    String id = conversation(alice, board);
    JsonNode proposal =
        events(
                send(alice, id, message("Show 3/4 + 1/8", "WORKED_EXAMPLE"))
                    .getResponse()
                    .getContentAsString())
            .getFirst()
            .data()
            .get("proposal");

    // Apply it as the client would (section 7.5) and save through the documents API.
    MvcResult current =
        mvc.perform(alice.apply(get("/api/v1/boards/" + board + "/document"))).andReturn();
    tools.jackson.databind.node.ObjectNode document =
        (tools.jackson.databind.node.ObjectNode)
            JSON.readTree(current.getResponse().getContentAsString());
    tools.jackson.databind.node.ObjectNode elements =
        (tools.jackson.databind.node.ObjectNode) document.get("elements");
    for (JsonNode operation : proposal.get("operations")) {
      elements.set(operation.at("/element/id").asString(), operation.get("element"));
    }
    mvc.perform(
            alice
                .apply(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
                        "/api/v1/boards/" + board + "/document"))
                .header("If-Match", current.getResponse().getHeader("ETag"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(document)))
        .andExpect(status().isOk());
  }

  @Test
  void invalidAndSurplusProposalsAreDiscardedAndCounted() throws Exception {
    stub.script(
        Script.of(
            "Steps: rewrite, then add. ",
            Script.tool("{\"summary\":\"x\",\"items\":[{\"kind\":\"dance\",\"text\":\"a\"}]}"),
            Script.tool(WORKED_TOOL),
            Script.tool(WORKED_TOOL),
            Script.tool("not json")));
    String id = conversation(alice, board);

    List<Event> events =
        events(
            send(alice, id, message("Show 3/4 + 1/8", "WORKED_EXAMPLE"))
                .getResponse()
                .getContentAsString());

    assertThat(events).extracting(Event::name).containsExactly("delta", "proposal", "done");
    assertThat(events.get(1).data().get("blockIndex").asInt()).isEqualTo(1);
    assertThat(events.getLast().data().get("proposalsRejected").asInt()).isEqualTo(3);
    mvc.perform(alice.apply(get(AI + "/" + id)))
        .andExpect(jsonPath("$.messages[1].content.length()").value(2));
  }

  @Test
  void aRequiredProposalThatNeverCameCountsAsRejectedButGeneralDoesNot() throws Exception {
    stub.script(Script.reply("Step 1: rewrite. Step 2: add."));
    String worked = conversation(alice, board);
    assertThat(
            events(
                    send(alice, worked, message("Show it", "WORKED_EXAMPLE"))
                        .getResponse()
                        .getContentAsString())
                .getLast()
                .data()
                .get("proposalsRejected")
                .asInt())
        .isEqualTo(1);

    String general = conversation(alice, board);
    assertThat(
            events(
                    send(alice, general, message("Thanks", "GENERAL"))
                        .getResponse()
                        .getContentAsString())
                .getLast()
                .data()
                .get("proposalsRejected")
                .asInt())
        .isZero();
  }

  @Test
  void intentsWithoutProposalsAreNotOfferedTheToolAndAnyCallIsDiscarded() throws Exception {
    stub.script(Script.of("Fractions are parts of a whole.", Script.tool(WORKED_TOOL)));
    String id = conversation(alice, board);

    List<Event> events =
        events(
            send(alice, id, message("What is a fraction?", "EXPLAIN"))
                .getResponse()
                .getContentAsString());

    assertThat(stub.requests().getLast().proposalTool()).isNull();
    assertThat(stub.requests().getLast().system()).doesNotContain("propose_canvas_content");
    assertThat(events).extracting(Event::name).containsExactly("delta", "done");
    assertThat(events.getLast().data().get("proposalsRejected").asInt()).isEqualTo(1);
  }

  @Test
  void aReplyWithOnlyAnInvalidProposalIsOutputInvalid() throws Exception {
    stub.script(Script.of(Script.tool("{\"summary\":\"x\"}")));
    String id = conversation(alice, board);

    List<Event> events =
        events(
            send(alice, id, message("Show it", "WORKED_EXAMPLE"))
                .getResponse()
                .getContentAsString());

    assertThat(events).extracting(Event::name).containsExactly("error");
    assertThat(events.getFirst().data().get("code").asString()).isEqualTo("AI_OUTPUT_INVALID");
  }

  @Test
  void aProposalAloneIsAValidReplyAndLandsRightOfTheSelection() throws Exception {
    String selected = addRectangle(alice, board, page, 100, 50, 200, 100);
    stub.script(Script.of(Script.tool(WORKED_TOOL)));
    String id = conversation(alice, board);

    List<Event> events =
        events(
            send(
                    alice,
                    id,
                    "{\"text\":\"Show it\",\"intent\":\"WORKED_EXAMPLE\",\"context\":"
                        + context(List.of(selected))
                        + "}")
                .getResponse()
                .getContentAsString());

    assertThat(events).extracting(Event::name).containsExactly("proposal", "done");
    JsonNode operations = events.getFirst().data().at("/proposal/operations");
    double minX = Double.MAX_VALUE;
    for (JsonNode operation : operations) {
      minX = Math.min(minX, operation.at("/element/x").asDouble());
      assertThat(operation.at("/element/index").asString()).isGreaterThan("a0");
    }
    assertThat(minX).isEqualTo(340);
  }

  @Test
  void mindMapsAndTablesPassTheCanvasValidation() throws Exception {
    stub.script(
        Script.of(
            Script.tool(
                "{\"summary\":\"Mind map: Fractions\",\"centre\":\"Fractions\",\"branches\":["
                    + "{\"label\":\"Equivalent\",\"children\":[\"1/2 = 2/4\"]},"
                    + "{\"label\":\"Adding\"}]}")));
    String map = conversation(alice, board);
    assertThat(
            events(
                    send(alice, map, message("Mind map", "MIND_MAP"))
                        .getResponse()
                        .getContentAsString())
                .getFirst()
                .name())
        .isEqualTo("proposal");

    stub.script(
        Script.of(
            "| Fraction | Decimal |\n|---|---|\n| 1/2 | 0.5 |",
            Script.tool(
                "{\"summary\":\"Table\",\"header\":[\"Fraction\",\"Decimal\"],"
                    + "\"rows\":[[\"1/2\",\"0.5\"],[\"3/4\",\"0.75\"]]}")));
    String table = conversation(alice, board);
    List<Event> events =
        events(send(alice, table, message("Table", "TABLE")).getResponse().getContentAsString());
    assertThat(events).extracting(Event::name).containsExactly("delta", "proposal", "done");
    assertThat(events.get(1).data().at("/proposal/operations").size()).isEqualTo(6);
  }

  // ---- pre-stream checks

  @Test
  void validatesTheBody() throws Exception {
    String id = conversation(alice, board);
    postRaw(
            alice,
            id,
            "{\"text\":\"  \",\"intent\":\"EXPLAIN\",\"context\":" + context(List.of()) + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("text"));
    postRaw(alice, id, message("x".repeat(4001), "EXPLAIN"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("text"));
    postRaw(alice, id, message("Hi", "DANCE"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value("intent"));
    postRaw(
            alice,
            id,
            "{\"text\":\"Hi\",\"intent\":\"EXPLAIN\",\"context\":"
                + context(List.of()).replace("}", ",\"extra\":1}")
                + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("context.extra"));
    postRaw(
            alice,
            id,
            "{\"text\":\"Make a mind map.\",\"intent\":\"MIND_MAP\",\"context\":"
                + context(List.of())
                + ",\"options\":{\"questionCount\":3}}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("options.questionCount"));
    List<String> tooMany = new ArrayList<>();
    for (int i = 0; i < 201; i++) {
      tooMany.add(UUID.randomUUID().toString());
    }
    postRaw(
            alice,
            id,
            "{\"text\":\"Hi\",\"intent\":\"EXPLAIN\",\"context\":" + context(tooMany) + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("context.selectedElementIds"));
    assertThat(stub.requests()).isEmpty();
  }

  @Test
  void rejectsNonJsonAndOversizedBodies() throws Exception {
    String id = conversation(alice, board);
    mvc.perform(
            alice
                .apply(post(AI + "/" + id + "/messages"))
                .contentType(MediaType.TEXT_PLAIN)
                .content("hello"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
    postRaw(alice, id, message("x".repeat(70_000), "EXPLAIN"))
        .andExpect(status().isContentTooLarge())
        .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
  }

  @Test
  void checksTheContextAgainstTheSavedDocument() throws Exception {
    String id = conversation(alice, board);
    String other = createBoard(alice, "Other");
    postRaw(
            alice,
            id,
            "{\"text\":\"Hi\",\"intent\":\"EXPLAIN\",\"context\":"
                + context(List.of()).replace(board, other)
                + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("context.boardId"));
    postRaw(
            alice,
            id,
            "{\"text\":\"Hi\",\"intent\":\"EXPLAIN\",\"context\":"
                + context(List.of()).replace(page, UUID.randomUUID().toString())
                + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("context.pageId"));
    postRaw(
            alice,
            id,
            "{\"text\":\"Hi\",\"intent\":\"EXPLAIN\",\"context\":"
                + context(List.of(UUID.randomUUID().toString()))
                + "}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("context.selectedElementIds[0]"));
    mvc.perform(
            bob.apply(post(AI + "/" + id + "/messages"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(message("Hi", "EXPLAIN")))
        .andExpect(status().isNotFound());
    assertThat(stub.requests()).isEmpty();
  }

  @Test
  void oneStreamPerConversationAndDeleteWaitsForIt() throws Exception {
    String id = conversation(alice, board);
    insertStreamingMessage(id);

    postRaw(alice, id, message("Hi", "EXPLAIN"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.reason").value("STREAM_IN_PROGRESS"));
    mvc.perform(alice.apply(delete(AI + "/" + id)))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.reason").value("STREAM_IN_PROGRESS"));
  }

  @Test
  void malformedJsonIsValidationFailed() throws Exception {
    String id = conversation(alice, board);
    postRaw(alice, id, "{\"text\":\"Hi\",")
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    create(alice, "{\"boardId\":")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    assertThat(stub.requests()).isEmpty();
  }

  @Test
  void questionCountMustBeAJsonInteger() throws Exception {
    String id = conversation(alice, board);
    for (String value : List.of("2.5", "\"2\"", "true", "2.0")) {
      postRaw(
              alice,
              id,
              "{\"text\":\"Questions\",\"intent\":\"PRACTICE_QUESTIONS\",\"context\":"
                  + context(List.of())
                  + ",\"options\":{\"questionCount\":"
                  + value
                  + "}}")
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
          .andExpect(jsonPath("$.errors[0].field").value("options.questionCount"));
    }
    assertThat(stub.requests()).isEmpty();
    stub.script(Script.reply("Five questions."));
    send(
        alice,
        id,
        "{\"text\":\"Questions\",\"intent\":\"PRACTICE_QUESTIONS\",\"context\":"
            + context(List.of())
            + ",\"options\":{\"questionCount\":2}}");
  }

  @Test
  void errorsBeforeTheStreamAreProblemJsonEvenWhenAskingForEvents() throws Exception {
    String id = conversation(alice, board);
    insertStreamingMessage(id);
    mvc.perform(
            alice
                .apply(post(AI + "/" + id + "/messages"))
                .contentType(MediaType.APPLICATION_JSON)
                .accept("text/event-stream")
                .content(message("Hi", "EXPLAIN")))
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.reason").value("STREAM_IN_PROGRESS"));

    String other = conversation(alice, board);
    for (int i = 0; i < 4; i++) {
      send(alice, other, message("Q" + i, "EXPLAIN"));
    }
    mvc.perform(
            alice
                .apply(post(AI + "/" + other + "/messages"))
                .contentType(MediaType.APPLICATION_JSON)
                .accept("text/event-stream")
                .content(message("Q5", "EXPLAIN")))
        .andExpect(status().isTooManyRequests())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.limit").value("REQUESTS_PER_MINUTE"))
        .andExpect(header().exists("Retry-After"));
  }

  @Test
  void anExplicitTitleIsKeptEvenWhenItIsTheDefaultText() throws Exception {
    String explicit =
        JsonPath.read(
            create(alice, "{\"boardId\":\"" + board + "\",\"title\":\"New conversation\"}")
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString(),
            "$.id");
    String derived = conversation(alice, board);
    send(alice, explicit, message("How do fractions work?", "EXPLAIN"));
    send(alice, derived, message("How do fractions work?", "EXPLAIN"));

    mvc.perform(alice.apply(get(AI + "/" + explicit)))
        .andExpect(jsonPath("$.title").value("New conversation"));
    mvc.perform(alice.apply(get(AI + "/" + derived)))
        .andExpect(jsonPath("$.title").value("How do fractions work?"));
  }

  @Test
  void aFullConversationRefusesMessages() throws Exception {
    String id = conversation(alice, board);
    for (int i = 0; i < 99; i++) {
      jdbc.sql(
              "INSERT INTO ai_message (id, conversation_id, role, status, content)"
                  + " VALUES (:id, :c, 'USER', 'COMPLETE', '[]'::jsonb)")
          .param("id", UUID.randomUUID())
          .param("c", UUID.fromString(id))
          .update();
    }
    postRaw(alice, id, message("Hi", "EXPLAIN"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.reason").value("CONVERSATION_FULL"));
  }

  @Test
  void aDeletedBoardLeavesTheConversationReadOnly() throws Exception {
    String id = conversation(alice, board);
    mvc.perform(alice.apply(delete("/api/v1/boards/" + board))).andExpect(status().isNoContent());

    mvc.perform(alice.apply(get(AI + "/" + id)))
        .andExpect(jsonPath("$.boardId").value(nullValue()));
    postRaw(alice, id, message("Hi", "EXPLAIN"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.reason").value("BOARD_UNAVAILABLE"));
  }

  @Test
  void limitsMessagesPerMinuteAndCountsOnlyAcceptedOnes() throws Exception {
    String id = conversation(alice, board);
    // Rejected requests do not count.
    postRaw(alice, id, message("", "EXPLAIN")).andExpect(status().isBadRequest());
    for (int i = 0; i < 4; i++) {
      send(alice, id, message("Q" + i, "EXPLAIN"));
    }
    postRaw(alice, id, message("Q5", "EXPLAIN"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.limit").value("REQUESTS_PER_MINUTE"))
        .andExpect(jsonPath("$.retryAfterSeconds").isNumber())
        .andExpect(jsonPath("$.resetsAt").isString())
        .andExpect(header().exists("Retry-After"));
  }

  @Test
  void limitsConcurrentStreams() throws Exception {
    stub.script(Script.reply("Slow").hanging());
    MvcResult first = start(alice, conversation(alice, board));
    MvcResult second = start(alice, conversation(alice, board));

    postRaw(alice, conversation(alice, board), message("Third", "EXPLAIN"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.limit").value("CONCURRENT_STREAMS"))
        .andExpect(header().exists("Retry-After"));

    // Both end with AI_TIMEOUT (idle timeout 2 s) and release their slots.
    mvc.perform(asyncDispatch(first));
    mvc.perform(asyncDispatch(second));
    stub.script(Script.reply("Fast."));
    send(alice, conversation(alice, board), message("Fourth", "EXPLAIN"));
  }

  @Test
  void enforcesTheDailyTokenQuota() throws Exception {
    jdbc.sql(
            "INSERT INTO ai_usage_daily (owner_id, usage_date, input_tokens, output_tokens,"
                + " request_count) VALUES (:owner, (now() AT TIME ZONE 'UTC')::date, 300000, 0, 1)")
        .param("owner", alice.userId())
        .update();
    String id = conversation(alice, board);

    postRaw(alice, id, message("Hi", "EXPLAIN"))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.limit").value("DAILY_TOKENS"))
        .andExpect(jsonPath("$.resetsAt").value(org.hamcrest.Matchers.endsWith("T00:00:00Z")))
        .andExpect(header().exists("Retry-After"));
  }

  @Test
  void deleteRemovesTheConversationButKeepsUsage() throws Exception {
    String id = conversation(alice, board);
    send(alice, id, message("Hi", "EXPLAIN"));

    mvc.perform(bob.apply(delete(AI + "/" + id))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(delete(AI + "/" + id))).andExpect(status().isNoContent());
    mvc.perform(alice.apply(get(AI + "/" + id))).andExpect(status().isNotFound());
    assertThat(
            jdbc.sql("SELECT count(*) FROM ai_message WHERE conversation_id = :id")
                .param("id", UUID.fromString(id))
                .query(Long.class)
                .single())
        .isZero();
    assertThat(
            jdbc.sql("SELECT count(*) FROM ai_usage_daily WHERE owner_id = :owner")
                .param("owner", alice.userId())
                .query(Long.class)
                .single())
        .isEqualTo(1);
  }

  // ---- disconnect and clean-up

  @Test
  void aDisconnectCancelsTheProviderQuicklyAndStoresCancelled() throws Exception {
    stub.script(Script.reply("One ", "two ").hanging());
    String id = conversation(alice, board);
    PreparedStream prepared =
        service.prepare(
            alice.userId(),
            "req-disconnect",
            UUID.fromString(id),
            new MessageCommand(
                "Explain",
                AiIntent.EXPLAIN,
                UUID.fromString(board),
                page,
                List.of(),
                null,
                null,
                null));
    // ": open" and the first delta get through; the second delta finds the client gone.
    OutputStream client =
        new OutputStream() {
          private int writes;

          @Override
          public void write(int b) throws IOException {
            write(new byte[] {(byte) b}, 0, 1);
          }

          @Override
          public void write(byte[] bytes, int offset, int length) throws IOException {
            if (++writes > 2) {
              throw new IOException("Broken pipe");
            }
          }
        };

    long started = System.nanoTime();
    streamer.stream(prepared, client);
    long elapsedMillis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);

    assertThat(stub.cancelled().await(1, TimeUnit.SECONDS)).isTrue();
    assertThat(elapsedMillis).isLessThan(4000);
    mvc.perform(alice.apply(get(AI + "/" + id)))
        .andExpect(jsonPath("$.messages[1].status").value("CANCELLED"))
        .andExpect(jsonPath("$.messages[1].content[0].text").value("One two "))
        .andExpect(jsonPath("$.messages[1].usage.outputTokens").value(2));
    // The slot was released: the next message is admitted.
    stub.script(Script.reply("Back."));
    send(alice, id, message("Again", "EXPLAIN"));
  }

  @Test
  void staleStreamsAreFailedByTheCleanUp() throws Exception {
    String id = conversation(alice, board);
    UUID stale = UUID.randomUUID();
    jdbc.sql(
            "INSERT INTO ai_message (id, conversation_id, role, status, content, created_at)"
                + " VALUES (:id, :c, 'ASSISTANT', 'STREAMING', '[]'::jsonb, now() - interval '1 hour')")
        .param("id", stale)
        .param("c", UUID.fromString(id))
        .update();

    assertThat(housekeeping.failStaleStreams()).isPositive();

    mvc.perform(alice.apply(get(AI + "/" + id)))
        .andExpect(jsonPath("$.messages[0].status").value("FAILED"))
        .andExpect(jsonPath("$.messages[0].error.code").value("INTERNAL_ERROR"));
    send(alice, id, message("Works again", "EXPLAIN"));
  }

  @Test
  void retentionPurgesOnlyOldIdleConversationsAndKeepsUsage() throws Exception {
    // Retention is not configured in this context, so the scheduled job does nothing.
    assertThat(housekeeping.purgeExpired()).isZero();

    stub.script(Script.reply("Kept usage."));
    String old = conversation(alice, board);
    send(alice, old, message("Hello", "EXPLAIN"));
    String recent = conversation(alice, board);
    String streaming = conversation(bob, createBoard(bob, "Bob's"));
    jdbc.sql(
            "UPDATE ai_conversation SET updated_at = now() - interval '40 days'"
                + " WHERE id IN (:old, :streaming)")
        .param("old", UUID.fromString(old))
        .param("streaming", UUID.fromString(streaming))
        .update();
    jdbc.sql(
            "INSERT INTO ai_message (id, conversation_id, role, status, content, created_at)"
                + " VALUES (:id, :c, 'ASSISTANT', 'STREAMING', '[]'::jsonb, now())")
        .param("id", UUID.randomUUID())
        .param("c", UUID.fromString(streaming))
        .update();
    long usageBefore = jdbc.sql("SELECT count(*) FROM ai_usage_daily").query(Long.class).single();

    int purged = housekeeping.purgeUpdatedBefore(Instant.now().minus(Duration.ofDays(30)));

    assertThat(purged).isEqualTo(1);
    mvc.perform(alice.apply(get(AI + "/" + old))).andExpect(status().isNotFound());
    mvc.perform(alice.apply(get(AI + "/" + recent))).andExpect(status().isOk());
    mvc.perform(bob.apply(get(AI + "/" + streaming))).andExpect(status().isOk());
    assertThat(
            jdbc.sql("SELECT count(*) FROM ai_message WHERE conversation_id = :id")
                .param("id", UUID.fromString(old))
                .query(Long.class)
                .single())
        .isZero();
    assertThat(jdbc.sql("SELECT count(*) FROM ai_usage_daily").query(Long.class).single())
        .isEqualTo(usageBefore)
        .isPositive();
  }

  // ---- helpers

  record Event(long id, String name, JsonNode data) {}

  static List<Event> events(String body) {
    List<Event> events = new ArrayList<>();
    for (String block : body.split("\n\n")) {
      if (block.startsWith(":") || block.isBlank()) {
        continue;
      }
      long id = 0;
      String name = null;
      String data = null;
      for (String line : block.split("\n")) {
        if (line.startsWith("id: ")) {
          id = Long.parseLong(line.substring(4));
        } else if (line.startsWith("event: ")) {
          name = line.substring(7);
        } else if (line.startsWith("data: ")) {
          assertThat(data).as("one data line per event").isNull();
          data = line.substring(6);
        }
      }
      events.add(new Event(id, name, JSON.readTree(data)));
    }
    return events;
  }

  private MvcResult send(Session session, String conversation, String body) throws Exception {
    return send(session, conversation, body, null);
  }

  private MvcResult send(Session session, String conversation, String body, String requestId)
      throws Exception {
    var request =
        session
            .apply(post(AI + "/" + conversation + "/messages"))
            .contentType(MediaType.APPLICATION_JSON)
            .accept("text/event-stream")
            .content(body);
    if (requestId != null) {
      request.header(RequestIds.HEADER, requestId);
    }
    MvcResult started = mvc.perform(request).andExpect(request().asyncStarted()).andReturn();
    started.getAsyncResult(Duration.ofSeconds(30).toMillis());
    return mvc.perform(asyncDispatch(started)).andExpect(status().isOk()).andReturn();
  }

  private MvcResult start(Session session, String conversation) throws Exception {
    int before = stub.requests().size();
    MvcResult started =
        mvc.perform(
                session
                    .apply(post(AI + "/" + conversation + "/messages"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(message("Slow one", "EXPLAIN")))
            .andExpect(request().asyncStarted())
            .andReturn();
    // Wait until the stream has really started (its provider call is recorded).
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
    while (stub.requests().size() == before && System.nanoTime() < deadline) {
      Thread.onSpinWait();
    }
    return started;
  }

  private ResultActions postRaw(Session session, String conversation, String body)
      throws Exception {
    return mvc.perform(
        session
            .apply(post(AI + "/" + conversation + "/messages"))
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private ResultActions create(Session session, String body) throws Exception {
    return mvc.perform(
        session.apply(post(AI)).contentType(MediaType.APPLICATION_JSON).content(body));
  }

  private String conversation(Session session, String boardId) throws Exception {
    return JsonPath.read(
        create(session, "{\"boardId\":\"" + boardId + "\"}")
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(),
        "$.id");
  }

  private String message(String text, String intent) {
    return "{\"text\":"
        + JSON.writeValueAsString(text)
        + ",\"intent\":\""
        + intent
        + "\",\"context\":"
        + context(List.of())
        + "}";
  }

  private String context(List<String> selected) {
    return "{\"boardId\":\""
        + board
        + "\",\"pageId\":\""
        + page
        + "\",\"selectedElementIds\":"
        + JSON.writeValueAsString(selected)
        + ",\"lessonId\":null}";
  }

  private long documentRevision() {
    return jdbc.sql("SELECT revision FROM board_document WHERE board_id = :id")
        .param("id", UUID.fromString(board))
        .query(Long.class)
        .single();
  }

  private long documentElementCount() {
    return jdbc.sql(
            "SELECT count(*) FROM board_document d, jsonb_object_keys(d.content -> 'elements')"
                + " WHERE d.board_id = :id")
        .param("id", UUID.fromString(board))
        .query(Long.class)
        .single();
  }

  private String addRectangle(
      Session session, String boardId, String pageId, double x, double y, double w, double h)
      throws Exception {
    MvcResult current =
        mvc.perform(session.apply(get("/api/v1/boards/" + boardId + "/document"))).andReturn();
    tools.jackson.databind.node.ObjectNode document =
        (tools.jackson.databind.node.ObjectNode)
            JSON.readTree(current.getResponse().getContentAsString());
    String id = UUID.randomUUID().toString();
    tools.jackson.databind.node.ObjectNode element =
        ((tools.jackson.databind.node.ObjectNode) document.get("elements")).putObject(id);
    element.put("id", id);
    element.put("type", "shape");
    element.put("pageId", pageId);
    element.put("index", "a0");
    element.put("x", x);
    element.put("y", y);
    element.put("rotation", 0);
    element.put("opacity", 1);
    element.put("locked", false);
    element.put("shape", "rectangle");
    element.put("width", w);
    element.put("height", h);
    element.putNull("stroke");
    element.putNull("fill");
    mvc.perform(
            session
                .apply(
                    org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
                        "/api/v1/boards/" + boardId + "/document"))
                .header("If-Match", current.getResponse().getHeader("ETag"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(document)))
        .andExpect(status().isOk());
    return id;
  }

  private void insertStreamingMessage(String conversation) {
    jdbc.sql(
            "INSERT INTO ai_message (id, conversation_id, role, status, content)"
                + " VALUES (:id, :c, 'ASSISTANT', 'STREAMING', '[]'::jsonb)")
        .param("id", UUID.randomUUID())
        .param("c", UUID.fromString(conversation))
        .update();
  }

  private String createBoard(Session session, String title) throws Exception {
    return JsonPath.read(
        mvc.perform(
                session
                    .apply(post("/api/v1/boards"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"title\":\"" + title + "\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(),
        "$.id");
  }

  private String firstPage(Session session, String boardId) throws Exception {
    return JsonPath.read(
        mvc.perform(session.apply(get("/api/v1/boards/" + boardId + "/document")))
            .andReturn()
            .getResponse()
            .getContentAsString(),
        "$.pageOrder[0]");
  }
}
