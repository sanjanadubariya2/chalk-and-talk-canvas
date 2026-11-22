package com.chalkandtalk.shared.api;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpStatus;

/**
 * An expected failure that maps to an RFC 9457 problem response with a stable {@link ErrorCode}.
 * Modules throw it (or a subclass) instead of building error responses themselves.
 */
public class ApiException extends RuntimeException {

  private final ErrorCode code;
  private final HttpStatus status;
  private final Map<String, Object> properties;

  public ApiException(ErrorCode code, String detail) {
    this(code, detail, Map.of());
  }

  /**
   * @param properties extra problem members, for example {@code currentRevision}
   */
  public ApiException(ErrorCode code, String detail, Map<String, Object> properties) {
    this(code, code.status(), detail, properties);
  }

  /**
   * For the few contract responses whose HTTP status differs from the code's default, for example
   * {@code 428} (missing {@code If-Match}) and {@code 422} (unsupported {@code schemaVersion}),
   * which the API contract lists without a dedicated code.
   */
  public ApiException(
      ErrorCode code, HttpStatus status, String detail, Map<String, Object> properties) {
    super(detail);
    this.code = Objects.requireNonNull(code, "code");
    this.status = Objects.requireNonNull(status, "status");
    this.properties = Collections.unmodifiableMap(new LinkedHashMap<>(properties));
  }

  public static ApiException notFound(String detail) {
    return new ApiException(ErrorCode.NOT_FOUND, detail);
  }

  public static ApiException validation(String detail) {
    return new ApiException(ErrorCode.VALIDATION_FAILED, detail);
  }

  public ErrorCode code() {
    return code;
  }

  public HttpStatus status() {
    return status;
  }

  public Map<String, Object> properties() {
    return properties;
  }
}
