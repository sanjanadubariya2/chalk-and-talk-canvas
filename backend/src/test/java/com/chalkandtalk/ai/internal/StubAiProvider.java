package com.chalkandtalk.ai.internal;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * The test-profile provider stub (AI contract section 15, Q14). It lives in the test sources and is
 * active only in the {@code test} profile, so it can never be loaded by the application; {@link
 * AiGate} also refuses {@code AI_PROVIDER=stub} outside that profile. Tests script its replies.
 */
@Component
@Profile("test")
public class StubAiProvider implements AiProvider {

  private static final Logger log = LoggerFactory.getLogger(StubAiProvider.class);

  /** One call of the proposal tool, with the arguments exactly as a provider would pass them. */
  public record ToolCall(String arguments) {}

  /**
   * A scripted reply: parts with a pause before each, then an ending. A part is a text chunk
   * ({@link String}) or a call of the proposal tool ({@link ToolCall}).
   */
  public record Script(
      List<Object> chunks,
      Duration pause,
      Result result,
      ProviderException.Kind failure,
      boolean hangAfterChunks) {

    public static Script reply(String... chunks) {
      return of((Object[]) chunks);
    }

    /** Text chunks and tool calls, in order. */
    public static Script of(Object... parts) {
      return new Script(List.of(parts), Duration.ZERO, new Result(false, 1200L, 30L), null, false);
    }

    public static ToolCall tool(String arguments) {
      return new ToolCall(arguments);
    }

    public Script withResult(Result value) {
      return new Script(chunks, pause, value, failure, hangAfterChunks);
    }

    public Script withPause(Duration value) {
      return new Script(chunks, value, result, failure, hangAfterChunks);
    }

    public Script failingWith(ProviderException.Kind kind) {
      return new Script(chunks, pause, result, kind, hangAfterChunks);
    }

    /** After the chunks, blocks until cancelled (a slow or stuck provider). */
    public Script hanging() {
      return new Script(chunks, pause, result, failure, true);
    }
  }

  private final AtomicReference<Script> script = new AtomicReference<>(Script.reply("Hello."));
  private final List<Request> requests = new CopyOnWriteArrayList<>();
  private volatile CountDownLatch cancelledLatch = new CountDownLatch(1);
  private volatile List<Script> queue = List.of();
  private volatile Function<Request, Script> responder;

  @Override
  public String id() {
    return "stub";
  }

  @Override
  public boolean requiresApiKey() {
    return false;
  }

  /** Sets the reply for the following calls. */
  public void script(Script next) {
    script.set(next);
    responder = null;
    queue = List.of();
    cancelledLatch = new CountDownLatch(1);
  }

  /**
   * Chooses each reply from the request (the E2E profile's deterministic replies). A later {@link
   * #script} or {@link #reset} replaces it.
   */
  public void respondWith(Function<Request, Script> next) {
    responder = next;
    queue = List.of();
    cancelledLatch = new CountDownLatch(1);
  }

  /** Scripts consecutive calls (for the retry test); the last one repeats. */
  public void scripts(Script... next) {
    responder = null;
    queue = new CopyOnWriteArrayList<>(List.of(next));
    cancelledLatch = new CountDownLatch(1);
  }

  public List<Request> requests() {
    return requests;
  }

  /** Counts down when a call observes cancellation. */
  public CountDownLatch cancelled() {
    return cancelledLatch;
  }

  public void reset() {
    script(Script.reply("Hello."));
    requests.clear();
  }

  @Override
  public Result stream(Request request, Sink sink) throws ProviderException {
    requests.add(request);
    Function<Request, Script> choose = responder;
    Script current = choose != null ? choose.apply(request) : next();
    log.info("Stub provider called for request {}", request.requestId());
    try {
      for (Object chunk : current.chunks()) {
        if (!current.pause().isZero()) {
          Thread.sleep(current.pause());
        }
        if (sink.cancelled()) {
          cancelledLatch.countDown();
          return current.result();
        }
        if (chunk instanceof ToolCall call) {
          sink.proposal(call.arguments());
        } else {
          sink.text((String) chunk);
        }
      }
      if (current.hangAfterChunks()) {
        while (!sink.cancelled()) {
          Thread.sleep(20);
        }
        cancelledLatch.countDown();
        return current.result();
      }
    } catch (InterruptedException e) {
      cancelledLatch.countDown();
      Thread.currentThread().interrupt();
      return current.result();
    }
    if (current.failure() != null) {
      throw new ProviderException(current.failure(), "scripted failure", null);
    }
    return current.result();
  }

  private Script next() {
    List<Script> pending = queue;
    if (!pending.isEmpty()) {
      Script first = pending.getFirst();
      if (pending.size() > 1) {
        pending.removeFirst();
      }
      return first;
    }
    return script.get();
  }
}
