package com.chalkandtalk.ai.web;

import com.chalkandtalk.ai.internal.AiGate;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * Checks 3 and 4 of AI contract section 2.3, after Spring Security has done 1 and 2 (this filter
 * has the default, lowest order, so it runs after the security filter chain):
 *
 * <ol>
 *   <li>the feature gate: {@code 503 FEATURE_DISABLED} while AI is disabled, except for {@code GET
 *       /ai/conversations} and {@code DELETE /ai/conversations/{id}} (section 2.2);
 *   <li>media type and size of request bodies: {@code 415} unless JSON, {@code 413} over 64 KiB.
 * </ol>
 *
 * <p>Doing both here, before Spring MVC, keeps the order deterministic: handler mapping would
 * otherwise report a wrong media type before the gate. Errors go through the shared problem-details
 * handler, so they look like every other error.
 */
@Component
class AiRequestFilter extends OncePerRequestFilter {

  static final String PREFIX = "/api/v1/ai/";

  /** Request bodies larger than this are rejected (section 2.3). */
  static final int MAX_BODY_BYTES = 64 * 1024;

  private final AiGate gate;
  private final HandlerExceptionResolver resolver;

  AiRequestFilter(
      AiGate gate, @Qualifier("handlerExceptionResolver") HandlerExceptionResolver resolver) {
    this.gate = gate;
    this.resolver = resolver;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !path(request).startsWith(PREFIX);
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    if (!gate.enabled() && !exempt(request)) {
      reject(
          request,
          response,
          new ApiException(
              ErrorCode.FEATURE_DISABLED, "The AI assistant is not configured on this server"));
      return;
    }
    if (!HttpMethod.POST.matches(request.getMethod())) {
      chain.doFilter(request, response);
      return;
    }
    if (!isJson(request.getContentType())) {
      reject(
          request,
          response,
          new ApiException(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "The request body must be JSON"));
      return;
    }
    long declared = request.getContentLengthLong();
    if (declared > MAX_BODY_BYTES) {
      reject(request, response, tooLarge());
      return;
    }
    // A body without Content-Length (chunked) is read up to the limit before anything parses it.
    byte[] body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
    if (body.length > MAX_BODY_BYTES) {
      reject(request, response, tooLarge());
      return;
    }
    chain.doFilter(new CachedBodyRequest(request, body), response);
  }

  /** Section 2.2: listing and deleting work while AI is disabled. */
  private static boolean exempt(HttpServletRequest request) {
    String path = path(request);
    String method = request.getMethod();
    if (HttpMethod.GET.matches(method)) {
      return path.equals("/api/v1/ai/conversations") || path.equals("/api/v1/ai/conversations/");
    }
    return HttpMethod.DELETE.matches(method) && path.matches("/api/v1/ai/conversations/[^/]+/?");
  }

  private static boolean isJson(String contentType) {
    if (contentType == null) {
      return false;
    }
    try {
      MediaType type = MediaType.parseMediaType(contentType);
      return type.isCompatibleWith(MediaType.APPLICATION_JSON) && !type.isWildcardType();
    } catch (IllegalArgumentException e) {
      return false;
    }
  }

  private static String path(HttpServletRequest request) {
    return request.getRequestURI().substring(request.getContextPath().length());
  }

  private void reject(
      HttpServletRequest request, HttpServletResponse response, ApiException error) {
    resolver.resolveException(request, response, null, error);
  }

  private static ApiException tooLarge() {
    return new ApiException(ErrorCode.PAYLOAD_TOO_LARGE, "The request body is larger than 64 KiB");
  }

  /** The request with its body already read into memory (at most 64 KiB). */
  private static final class CachedBodyRequest extends HttpServletRequestWrapper {

    private final byte[] body;

    CachedBodyRequest(HttpServletRequest request, byte[] body) {
      super(request);
      this.body = body;
    }

    @Override
    public ServletInputStream getInputStream() {
      ByteArrayInputStream in = new ByteArrayInputStream(body);
      return new ServletInputStream() {
        @Override
        public boolean isFinished() {
          return in.available() == 0;
        }

        @Override
        public boolean isReady() {
          return true;
        }

        @Override
        public void setReadListener(ReadListener listener) {
          throw new UnsupportedOperationException();
        }

        @Override
        public int read() {
          return in.read();
        }

        @Override
        public int read(byte[] buffer, int offset, int length) {
          return in.read(buffer, offset, length);
        }
      };
    }

    @Override
    public BufferedReader getReader() {
      return new BufferedReader(
          new InputStreamReader(
              new ByteArrayInputStream(body),
              getCharacterEncoding() == null
                  ? StandardCharsets.UTF_8
                  : java.nio.charset.Charset.forName(getCharacterEncoding())));
    }

    @Override
    public int getContentLength() {
      return body.length;
    }

    @Override
    public long getContentLengthLong() {
      return body.length;
    }
  }
}
