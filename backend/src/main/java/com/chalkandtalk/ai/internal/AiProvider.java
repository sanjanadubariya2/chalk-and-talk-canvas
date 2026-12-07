package com.chalkandtalk.ai.internal;

import java.util.List;
import tools.jackson.databind.JsonNode;

/**
 * The port to a model provider (ADR-009: the contract is provider-independent). An adapter turns
 * one {@link Request} into exactly one model call and streams the text, and any call of the
 * proposal tool, back through a {@link Sink}. Adapters are Spring beans; the one whose {@link
 * #id()} equals {@code AI_PROVIDER} is used.
 *
 * <p>No production adapter exists yet: the product owner has not chosen a provider. The only
 * implementation is the test-profile stub, so {@code features.ai} is {@code false} outside tests.
 *
 * <p>Threading: {@link #stream} runs on a dedicated (virtual) thread and blocks until the reply is
 * complete, fails, or {@link Sink#cancelled()} becomes true. It must check {@code cancelled()}
 * between chunks and close the upstream connection promptly when it is (contract section 6.1:
 * within 2 s). It must not read the security context or the MDC (section 6.4); everything it needs
 * is in the request.
 */
public interface AiProvider {

  /** The {@code AI_PROVIDER} value that selects this adapter, lower-case. */
  String id();

  /** Whether {@code AI_API_KEY} must be set for this adapter to be enabled. */
  default boolean requiresApiKey() {
    return true;
  }

  /**
   * Streams one reply.
   *
   * @return how the reply ended, with the provider-reported usage if it reported any
   * @throws ProviderException for a failure the contract maps to a stream error code
   */
  Result stream(Request request, Sink sink) throws ProviderException;

  /** One model call. Board and lesson content is in {@code data}, never in {@code system}. */
  record Request(
      String requestId,
      String model,
      String system,
      String data,
      List<Turn> history,
      String userText,
      int maxOutputTokens,
      ProposalTool proposalTool) {}

  /**
   * The one tool the model may call to propose canvas content (contract section 7.3). The adapter
   * offers it to the model as a function or tool with this name, description and JSON Schema, and
   * passes each call's arguments to {@link Sink#proposal} unchanged. {@code null} in a request
   * means the intent allows no proposal: the adapter must not offer any tool.
   *
   * @param inputSchema a JSON Schema (draft 2020-12) object for the tool arguments
   */
  record ProposalTool(String name, String description, JsonNode inputSchema) {}

  /** A previous message of the conversation, already truncated (contract section 8.5). */
  record Turn(boolean assistant, String text) {}

  /** Receives the reply as it is generated. */
  interface Sink {

    /** Appends {@code text} to the reply. Never called with an empty string. */
    void text(String text);

    /**
     * Reports one call of the {@link ProposalTool}, with its arguments as the provider returned
     * them (a JSON object as text). The server checks it; the adapter does not need to.
     */
    void proposal(String arguments);

    /** True once the client disconnected or a timeout fired: stop and return or throw. */
    boolean cancelled();
  }

  /**
   * How a reply ended.
   *
   * @param maxTokens whether generation stopped at {@code maxOutputTokens}
   * @param inputTokens provider-reported input tokens, or {@code null} if not reported
   * @param outputTokens provider-reported output tokens, or {@code null} if not reported
   */
  record Result(boolean maxTokens, Long inputTokens, Long outputTokens) {}

  /** A provider failure, classified for the contract's stream error codes (section 10.2). */
  final class ProviderException extends Exception {

    private static final long serialVersionUID = 1L;

    /** The classification. */
    public enum Kind {
      /** Unreachable, 5xx, overloaded or provider rate limit: retryable. */
      UNAVAILABLE,
      /** Credentials or model rejected: a configuration error, not retryable. */
      MISCONFIGURED,
      /** The provider's safety system declined. */
      CONTENT_BLOCKED
    }

    private final Kind kind;

    public ProviderException(Kind kind, String message, Throwable cause) {
      super(message, cause);
      this.kind = kind;
    }

    public Kind kind() {
      return kind;
    }
  }
}
