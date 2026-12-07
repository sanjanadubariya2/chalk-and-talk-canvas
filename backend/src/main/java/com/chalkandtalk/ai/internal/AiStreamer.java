package com.chalkandtalk.ai.internal;

import com.chalkandtalk.ai.internal.AiService.PreparedStream;
import com.chalkandtalk.shared.api.RequestIds;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Component;
import tools.jackson.databind.node.ObjectNode;

/**
 * Runs one reply stream (AI contract sections 5 and 6): calls the provider on its own virtual
 * thread, writes Server-Sent Events, sends heartbeats, enforces the timeouts, detects a
 * disconnected client on write, cancels the provider, stores the ASSISTANT message, records usage,
 * and always releases the concurrency slot.
 *
 * <p>It runs on an async thread after the response is committed, so it never reads the security
 * context or the MDC: the owner and request ID come from {@link PreparedStream} (section 6.4). It
 * sets the MDC request ID from that captured value so its log lines carry it.
 */
@Component
public class AiStreamer {

  private static final Logger log = LoggerFactory.getLogger(AiStreamer.class);

  /** Largest {@code delta.text} (section 5.4). */
  static final int MAX_DELTA_CHARS = 4096;

  /** How long to wait for the provider thread after cancelling it (section 6.1: 2 s). */
  static final Duration CANCEL_GRACE = Duration.ofSeconds(2);

  /**
   * A heartbeat is written in two flushed parts this far apart: {@code ":"}, then {@code "
   * keep-alive\n\n"}. The client receives the same {@code : keep-alive} comment (section 5.3).
   * After a client closes its connection normally, the first write still succeeds and only draws a
   * reset from its side, so a single write per heartbeat would notice the disconnect one interval
   * late (about 30 s). The second part fails, so a closed client is noticed within one heartbeat
   * interval plus this delay (section 6.1).
   */
  static final Duration HEARTBEAT_PROBE = Duration.ofMillis(500);

  private final AiStore store;
  private final AiLimits limits;
  private final AiProperties properties;
  private final ProposalBuilder proposals;
  private final Clock clock;

  AiStreamer(
      AiStore store,
      AiLimits limits,
      AiProperties properties,
      ProposalBuilder proposals,
      Clock clock) {
    this.store = store;
    this.limits = limits;
    this.properties = properties;
    this.proposals = proposals;
    this.clock = clock;
  }

  /** What the provider thread reports to the writer. */
  private sealed interface Signal {
    record Delta(String text) implements Signal {}

    record Proposal(String arguments) implements Signal {}

    record Finished(AiProvider.Result result) implements Signal {}

    record Failed(AiProvider.ProviderException error) implements Signal {}

    record Crashed(RuntimeException error) implements Signal {}
  }

  /**
   * Streams the reply to {@code out}. Never throws; every outcome ends in the database.
   *
   * <p>The stream runs on its own virtual thread; the calling thread only waits for it. The caller
   * is Spring MVC's async task, which Spring cancels with an interrupt when the async request fails
   * (the client went away) or times out. An interrupt during JDBC I/O closes the database
   * connection, so the reply could not be stored as {@code CANCELLED} and the conversation stayed
   * {@code STREAMING} ({@code 409 STREAM_IN_PROGRESS}). Spring never interrupts the stream thread:
   * it notices a closed client on its next write or heartbeat (section 6.1) and finishes normally.
   */
  public void stream(PreparedStream prepared, OutputStream out) {
    Thread worker =
        Thread.ofVirtual()
            .name("ai-stream-" + prepared.assistantMessageId())
            .start(() -> run(prepared, out));
    try {
      worker.join();
    } catch (InterruptedException e) {
      // Spring MVC gave up on the request; the stream thread finishes and stores the reply alone.
      Thread.currentThread().interrupt();
    }
  }

  private void run(PreparedStream prepared, OutputStream out) {
    MDC.put(RequestIds.MDC_KEY, prepared.requestId());
    try {
      new Run(prepared, out).execute();
    } catch (RuntimeException e) {
      log.error(
          "AI stream failed unexpectedly for owner {} message {}",
          prepared.ownerId(),
          prepared.assistantMessageId(),
          e);
    } finally {
      // Section 11.3: the concurrency slot is released on every path.
      prepared.slot().close();
      MDC.remove(RequestIds.MDC_KEY);
    }
  }

  /** One stream's state. */
  private final class Run {

    private final PreparedStream prepared;
    private final OutputStream out;
    private final BlockingQueue<Signal> signals = new LinkedBlockingQueue<>();
    private final AtomicBoolean cancelled = new AtomicBoolean();

    /**
     * The reply's content blocks in order (section 3.3): a {@link StringBuilder} per text block and
     * an {@link ObjectNode} per proposal. {@code content[k]} is {@code blockIndex = k}.
     */
    private final List<Object> blocks = new ArrayList<>();

    private int outputCharacters;
    private boolean proposalSent;
    private int proposalsRejected;
    private long nextEventId = 1;
    private boolean clientGone;
    private Thread providerThread;

    /** When the open heartbeat's second part is due; {@code null} while no heartbeat is open. */
    private Instant heartbeatEndAt;

    Run(PreparedStream prepared, OutputStream out) {
      this.prepared = prepared;
      this.out = out;
    }

    void execute() {
      Instant started = clock.instant();
      Instant deadline = started.plus(properties.requestTimeout());
      write(": open\n\n");
      boolean retried = false;
      startProvider();
      Instant lastProviderData = clock.instant();
      Instant lastWrite = clock.instant();
      while (true) {
        if (clientGone) {
          cancelProvider();
          finishCancelled();
          return;
        }
        Instant now = clock.instant();
        Instant idleDeadline = lastProviderData.plus(properties.providerIdleTimeout());
        if (!now.isBefore(deadline) || !now.isBefore(idleDeadline)) {
          cancelProvider();
          log.warn(
              "AI provider timed out for owner {} message {} ({})",
              prepared.ownerId(),
              prepared.assistantMessageId(),
              now.isBefore(deadline) ? "idle" : "total");
          finishFailed(StreamError.AI_TIMEOUT, null);
          return;
        }
        Instant heartbeatAt = lastWrite.plus(properties.heartbeatInterval());
        Instant wake = min(min(deadline, idleDeadline), heartbeatAt);
        if (heartbeatEndAt != null) {
          wake = min(wake, heartbeatEndAt);
        }
        Signal signal;
        try {
          signal =
              signals.poll(
                  Math.max(1, Duration.between(now, wake).toMillis()), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          cancelProvider();
          finishCancelled();
          return;
        }
        if (signal == null) {
          Instant woke = clock.instant();
          if (heartbeatEndAt != null) {
            if (!woke.isBefore(heartbeatEndAt)) {
              endHeartbeat();
            }
          } else if (!woke.isBefore(heartbeatAt)) {
            // The first part of the heartbeat; see HEARTBEAT_PROBE.
            write(":");
            heartbeatEndAt = woke.plus(HEARTBEAT_PROBE);
            lastWrite = woke;
          }
          continue;
        }
        switch (signal) {
          case Signal.Delta delta -> {
            lastProviderData = clock.instant();
            sendDelta(delta.text());
            lastWrite = clock.instant();
          }
          case Signal.Proposal proposal -> {
            lastProviderData = clock.instant();
            handleProposal(proposal.arguments());
            lastWrite = clock.instant();
          }
          case Signal.Finished finished -> {
            finishComplete(finished.result());
            return;
          }
          case Signal.Failed failed -> {
            AiProvider.ProviderException error = failed.error();
            if (error.kind() == AiProvider.ProviderException.Kind.UNAVAILABLE
                && blocks.isEmpty()
                && proposalsRejected == 0
                && !retried) {
              // Section 10.2: one retry is allowed before the first delta.
              retried = true;
              log.warn(
                  "AI provider unavailable for owner {} message {}; retrying once",
                  prepared.ownerId(),
                  prepared.assistantMessageId(),
                  error);
              lastProviderData = clock.instant();
              startProvider();
              continue;
            }
            if (error.kind() == AiProvider.ProviderException.Kind.MISCONFIGURED) {
              // Section 10.2: a configuration error; operators must be alerted.
              log.error(
                  "AI provider rejected the configuration for owner {} message {}",
                  prepared.ownerId(),
                  prepared.assistantMessageId(),
                  error);
            } else {
              log.warn(
                  "AI provider failed ({}) for owner {} message {}",
                  error.kind(),
                  prepared.ownerId(),
                  prepared.assistantMessageId(),
                  error);
            }
            finishFailed(classify(error), null);
            return;
          }
          case Signal.Crashed crashed -> {
            log.error(
                "AI provider adapter crashed for owner {} message {}",
                prepared.ownerId(),
                prepared.assistantMessageId(),
                crashed.error());
            finishFailed(StreamError.INTERNAL_ERROR, null);
            return;
          }
        }
      }
    }

    private void startProvider() {
      AiProvider.Request request = prepared.request();
      String requestId = prepared.requestId();
      providerThread =
          Thread.ofVirtual()
              .name("ai-provider-" + prepared.assistantMessageId())
              .start(() -> {
                MDC.put(RequestIds.MDC_KEY, requestId);
                try {
                  AiProvider.Result result =
                      prepared.provider().stream(
                          request,
                          new AiProvider.Sink() {
                            @Override
                            public void text(String chunk) {
                              if (!cancelled.get() && !chunk.isEmpty()) {
                                signals.add(new Signal.Delta(chunk));
                              }
                            }

                            @Override
                            public void proposal(String arguments) {
                              if (!cancelled.get()) {
                                signals.add(new Signal.Proposal(arguments));
                              }
                            }

                            @Override
                            public boolean cancelled() {
                              return cancelled.get();
                            }
                          });
                  signals.add(new Signal.Finished(result));
                } catch (AiProvider.ProviderException e) {
                  signals.add(new Signal.Failed(e));
                } catch (RuntimeException e) {
                  signals.add(new Signal.Crashed(e));
                } finally {
                  MDC.remove(RequestIds.MDC_KEY);
                }
              });
    }

    /** Stops the provider (section 6.1: within 2 s) and drops whatever it still sends. */
    private void cancelProvider() {
      cancelled.set(true);
      Thread thread = providerThread;
      if (thread == null) {
        return;
      }
      thread.interrupt();
      try {
        if (!thread.join(CANCEL_GRACE)) {
          log.warn(
              "AI provider did not stop within {} for message {}",
              CANCEL_GRACE,
              prepared.assistantMessageId());
        }
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
      // Text already delivered to the queue was generated (and billed); keep it. A proposal that
      // was never sent is dropped: the stored content must match the events (section 5.2).
      Signal leftover;
      while ((leftover = signals.poll()) != null) {
        if (leftover instanceof Signal.Delta delta) {
          String clean = Text.stripControl(delta.text());
          if (!clean.isEmpty()) {
            textBlock().append(clean);
            outputCharacters += clean.length();
          }
        }
      }
    }

    private void sendDelta(String chunk) {
      String clean = Text.stripControl(chunk);
      if (clean.isEmpty()) {
        return;
      }
      StringBuilder block = textBlock();
      int blockIndex = blocks.size() - 1;
      block.append(clean);
      outputCharacters += clean.length();
      int start = 0;
      while (start < clean.length() && !clientGone) {
        int end = Math.min(clean.length(), start + MAX_DELTA_CHARS);
        if (end < clean.length() && Character.isHighSurrogate(clean.charAt(end - 1))) {
          end--;
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("messageId", prepared.assistantMessageId().toString());
        data.put("blockIndex", blockIndex);
        data.put("text", clean.substring(start, end));
        event("delta", data);
        start = end;
      }
    }

    /** The text block that deltas append to: the last block, or a new one after a proposal. */
    private StringBuilder textBlock() {
      if (!blocks.isEmpty() && blocks.getLast() instanceof StringBuilder last) {
        return last;
      }
      StringBuilder block = new StringBuilder();
      blocks.add(block);
      return block;
    }

    /**
     * Section 7: checks and lays out one call of the proposal tool. A valid proposal becomes the
     * next block and a {@code proposal} event; an invalid one, or one more than the intent allows
     * (section 9.10: at most one per reply), is discarded and counted in {@code
     * done.proposalsRejected}. Nothing is applied to the board.
     */
    private void handleProposal(String arguments) {
      outputCharacters += arguments == null ? 0 : arguments.length();
      ProposalBuilder.Target target = prepared.proposalTarget();
      if (proposalSent) {
        reject("a reply carries at most one proposal");
        return;
      }
      ProposalBuilder.Outcome outcome = proposals.build(target, arguments);
      if (!outcome.accepted()) {
        reject(outcome.rejection());
        return;
      }
      proposalSent = true;
      int blockIndex = blocks.size();
      blocks.add(outcome.proposal());
      Map<String, Object> data = new LinkedHashMap<>();
      data.put("messageId", prepared.assistantMessageId().toString());
      data.put("blockIndex", blockIndex);
      data.put("proposal", outcome.proposal());
      event("proposal", data);
    }

    private void reject(String reason) {
      proposalsRejected++;
      // The model's arguments may contain board text: log the reason only.
      log.warn(
          "AI proposal discarded for owner {} message {}: {}",
          prepared.ownerId(),
          prepared.assistantMessageId(),
          reason);
    }

    // ---- endings

    private void finishComplete(AiProvider.Result result) {
      long input = orEstimate(result.inputTokens(), estimateInput());
      long output = orEstimate(result.outputTokens(), estimate(outputCharacters));
      String finishReason = result.maxTokens() ? "MAX_TOKENS" : "END_TURN";
      if (blocks.isEmpty()) {
        // Section 7.3 rule 9: no text and no valid proposal, also when the reply stopped at the
        // token limit (API section 8, #124 review: "token limit with no output").
        finishFailed(StreamError.AI_OUTPUT_INVALID, result);
        return;
      }
      if (!proposalSent
          && proposalsRejected == 0
          && !result.maxTokens()
          && prepared.proposalTarget().intent().proposalRule()
              == AiIntent.ProposalRule.EXACTLY_ONE) {
        // Section 9.10: the intent requires a proposal and the model ended without one; the
        // teacher gets the text only, reported as one rejected proposal (sections 9.2 to 9.9).
        reject("the reply ended without the required proposal");
      }
      boolean stored =
          store.finish(
              prepared.assistantMessageId(),
              "COMPLETE",
              content(),
              null,
              finishReason,
              input,
              output);
      recordUsage(input, output);
      log.info(
          "AI reply complete for owner {} message {}: {} input and {} output tokens",
          prepared.ownerId(),
          prepared.assistantMessageId(),
          input,
          output);
      if (!stored) {
        log.warn(
            "AI message {} was no longer streaming when it finished",
            prepared.assistantMessageId());
      }
      AiLimits.Quota quota = limits.quota(prepared.ownerId());
      Map<String, Object> data = new LinkedHashMap<>();
      data.put("messageId", prepared.assistantMessageId().toString());
      data.put("userMessageId", prepared.userMessageId().toString());
      data.put("status", "COMPLETE");
      data.put("finishReason", finishReason);
      data.put("usage", Map.of("inputTokens", input, "outputTokens", output));
      data.put("contextRevision", prepared.contextRevision());
      data.put("proposalsRejected", proposalsRejected);
      data.put(
          "quota",
          Map.of(
              "dailyTokenLimit", quota.dailyTokenLimit(),
              "dailyTokensUsed", quota.dailyTokensUsed(),
              "resetsAt", quota.resetsAt().toString()));
      event("done", data);
    }

    private void finishFailed(StreamError error, AiProvider.Result result) {
      Long reportedInput = result == null ? null : result.inputTokens();
      Long reportedOutput = result == null ? null : result.outputTokens();
      long input = orEstimate(reportedInput, estimateInput());
      long output = orEstimate(reportedOutput, estimate(outputCharacters));
      store.finish(
          prepared.assistantMessageId(), "FAILED", content(), error.name(), null, input, output);
      recordUsage(input, output);
      log.info(
          "AI reply failed for owner {} message {} with {}",
          prepared.ownerId(),
          prepared.assistantMessageId(),
          error.name());
      Map<String, Object> data = new LinkedHashMap<>();
      data.put("messageId", prepared.assistantMessageId().toString());
      data.put("userMessageId", prepared.userMessageId().toString());
      data.put("code", error.code());
      data.put("message", error.message());
      data.put("retryable", error.retryable());
      data.put(
          "usage",
          reportedInput != null && reportedOutput != null
              ? Map.of("inputTokens", reportedInput, "outputTokens", reportedOutput)
              : null);
      data.put("requestId", prepared.requestId());
      event("error", data);
    }

    /**
     * Section 6.1, step 3: stored with the text so far and the (estimated) usage. Nothing is
     * written.
     */
    private void finishCancelled() {
      long input = estimateInput();
      long output = estimate(outputCharacters);
      store.finish(
          prepared.assistantMessageId(), "CANCELLED", content(), null, null, input, output);
      recordUsage(input, output);
      log.info(
          "AI reply cancelled by the client for owner {} message {}",
          prepared.ownerId(),
          prepared.assistantMessageId());
    }

    private void recordUsage(long input, long output) {
      store.addUsage(prepared.ownerId(), AiLimits.today(clock.instant()), input, output);
      store.touch(prepared.conversationId(), clock.instant());
    }

    private String content() {
      List<Map<String, Object>> content = new ArrayList<>();
      for (Object block : blocks) {
        if (block instanceof StringBuilder text) {
          content.add(Map.of("type", "text", "text", text.toString()));
        } else {
          content.add(Map.of("type", "proposal", "proposal", block));
        }
      }
      return AiService.JSON.writeValueAsString(content);
    }

    private long estimateInput() {
      return estimate(prepared.inputCharacters());
    }

    // ---- writing

    private void event(String name, Map<String, Object> data) {
      if (heartbeatEndAt != null) {
        // An event never splits the heartbeat comment.
        endHeartbeat();
      }
      write(
          "id: "
              + nextEventId++
              + "\nevent: "
              + name
              + "\ndata: "
              + AiService.JSON.writeValueAsString(data)
              + "\n\n");
    }

    /** The second part of the heartbeat; it fails if the client has closed its connection. */
    private void endHeartbeat() {
      heartbeatEndAt = null;
      write(" keep-alive\n\n");
    }

    /** Writes and flushes; a failure means the client disconnected (section 6.1). */
    private void write(String chunk) {
      if (clientGone) {
        return;
      }
      try {
        out.write(chunk.getBytes(StandardCharsets.UTF_8));
        out.flush();
      } catch (IOException | RuntimeException e) {
        clientGone = true;
        log.info(
            "AI client disconnected for owner {} message {}",
            prepared.ownerId(),
            prepared.assistantMessageId());
      }
    }
  }

  private static long estimate(int characters) {
    return (characters + 3) / 4;
  }

  private static long orEstimate(Long reported, long estimate) {
    return reported != null ? reported : estimate;
  }

  private static StreamError classify(AiProvider.ProviderException error) {
    return switch (error.kind()) {
      case UNAVAILABLE -> StreamError.AI_PROVIDER_UNAVAILABLE;
      case MISCONFIGURED -> StreamError.AI_PROVIDER_MISCONFIGURED;
      case CONTENT_BLOCKED -> StreamError.AI_CONTENT_BLOCKED;
    };
  }

  private static Instant min(Instant a, Instant b) {
    return a.isBefore(b) ? a : b;
  }
}
