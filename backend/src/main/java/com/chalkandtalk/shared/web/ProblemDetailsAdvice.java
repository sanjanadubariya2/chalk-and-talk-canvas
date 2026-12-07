package com.chalkandtalk.shared.web;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.ProblemTypes;
import com.chalkandtalk.shared.api.RequestIds;
import com.chalkandtalk.shared.api.RequestPaths;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.exc.MismatchedInputException;

/**
 * Renders every error as RFC 9457 {@code application/problem+json} with the stable {@code code} and
 * {@code requestId} members (API contract section 1).
 *
 * <p>Statuses with a contract code get that code, its title and its {@code type} URI. Statuses for
 * which the contract lists no code (for example 406) keep {@code type: about:blank} and have no
 * {@code code} member.
 */
@RestControllerAdvice
public class ProblemDetailsAdvice extends ResponseEntityExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(ProblemDetailsAdvice.class);

  private static final String GENERIC_500_DETAIL = "An unexpected error occurred.";

  private static final Map<Integer, ErrorCode> CODE_BY_STATUS =
      Map.ofEntries(
          Map.entry(400, ErrorCode.VALIDATION_FAILED),
          Map.entry(401, ErrorCode.UNAUTHENTICATED),
          Map.entry(404, ErrorCode.NOT_FOUND),
          Map.entry(405, ErrorCode.METHOD_NOT_ALLOWED),
          Map.entry(409, ErrorCode.CONFLICT),
          Map.entry(412, ErrorCode.REVISION_MISMATCH),
          Map.entry(413, ErrorCode.PAYLOAD_TOO_LARGE),
          Map.entry(415, ErrorCode.UNSUPPORTED_MEDIA_TYPE),
          Map.entry(428, ErrorCode.PRECONDITION_REQUIRED),
          Map.entry(429, ErrorCode.RATE_LIMITED),
          Map.entry(500, ErrorCode.INTERNAL_ERROR));

  @ExceptionHandler(ApiException.class)
  ResponseEntity<Object> handleApiException(ApiException ex, HttpServletRequest request) {
    ProblemDetail body = ProblemDetail.forStatusAndDetail(ex.status(), ex.getMessage());
    ex.properties().forEach(body::setProperty);
    return respond(body, ex.code(), request);
  }

  @ExceptionHandler(OptimisticLockingFailureException.class)
  ResponseEntity<Object> handleOptimisticLock(
      OptimisticLockingFailureException ex, HttpServletRequest request) {
    ProblemDetail body =
        ProblemDetail.forStatusAndDetail(
            HttpStatus.CONFLICT,
            "The resource was changed by another request. Reload it and try again.");
    return respond(body, ErrorCode.CONFLICT, request);
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<Object> handleDataIntegrity(
      DataIntegrityViolationException ex, HttpServletRequest request) {
    // Constraint details can reveal schema or other users' data, so they are only logged.
    log.warn(
        "Data integrity violation for {} {}",
        request.getMethod(),
        RequestPaths.redact(request.getRequestURI()),
        ex);
    ProblemDetail body =
        ProblemDetail.forStatusAndDetail(
            HttpStatus.CONFLICT, "The request conflicts with the current state of the data.");
    return respond(body, ErrorCode.CONFLICT, request);
  }

  @ExceptionHandler(MethodArgumentTypeMismatchException.class)
  ResponseEntity<Object> handleTypeMismatch(
      MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
    return respond(
        validationProblem(List.of(error(ex.getName(), "has an invalid value"))),
        ErrorCode.VALIDATION_FAILED,
        request);
  }

  @ExceptionHandler(MultipartException.class)
  ResponseEntity<Object> handleMultipart(MultipartException ex, HttpServletRequest request) {
    // A malformed multipart body. Oversized uploads (MaxUploadSizeExceededException, a subclass)
    // are mapped to 413 by the base class, whose handler matches more closely.
    ProblemDetail body =
        ProblemDetail.forStatusAndDetail(
            HttpStatus.BAD_REQUEST, "The multipart request body could not be read.");
    return respond(body, ErrorCode.VALIDATION_FAILED, request);
  }

  @ExceptionHandler(AuthenticationException.class)
  ResponseEntity<Object> handleAuthentication(
      AuthenticationException ex, HttpServletRequest request) {
    ProblemDetail body =
        ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, "Authentication is required.");
    return respond(body, ErrorCode.UNAUTHENTICATED, request);
  }

  @ExceptionHandler(CsrfException.class)
  ResponseEntity<Object> handleCsrf(CsrfException ex, HttpServletRequest request) {
    // Missing or mismatched token. The client re-primes with GET /api/v1/auth/csrf and retries.
    ProblemDetail body =
        ProblemDetail.forStatusAndDetail(
            HttpStatus.FORBIDDEN, "The request was rejected. A valid CSRF token is required.");
    return respond(body, ErrorCode.CSRF_INVALID, request);
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<Object> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
    // No other 403 exists: owner-only access returns 404 (API contract section 1).
    ProblemDetail body =
        ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, "The request was rejected.");
    return respond(body, null, request);
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Object> handleUnexpected(Exception ex, HttpServletRequest request) {
    log.error(
        "Unhandled exception for {} {}",
        request.getMethod(),
        RequestPaths.redact(request.getRequestURI()),
        ex);
    ProblemDetail body =
        ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR, GENERIC_500_DETAIL);
    return respond(body, ErrorCode.INTERNAL_ERROR, request);
  }

  @Override
  protected @Nullable ResponseEntity<Object> handleMethodArgumentNotValid(
      MethodArgumentNotValidException ex,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    List<FieldViolation> errors =
        ex.getBindingResult().getFieldErrors().stream().map(ProblemDetailsAdvice::toError).toList();
    return handleExceptionInternal(ex, validationProblem(errors), headers, status, request);
  }

  @Override
  protected @Nullable ResponseEntity<Object> handleHandlerMethodValidationException(
      HandlerMethodValidationException ex,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    List<FieldViolation> errors =
        ex.getParameterValidationResults().stream()
            .flatMap(result ->
                result.getResolvableErrors().stream()
                    .map(error ->
                        error(
                            String.valueOf(result.getMethodParameter().getParameterName()),
                            error.getDefaultMessage())))
            .toList();
    return handleExceptionInternal(ex, validationProblem(errors), headers, status, request);
  }

  /**
   * An unreadable body is {@code 400}. When the JSON was well-formed but a value had the wrong type
   * (an unknown enum constant, a string or a fraction where an integer is required), the problem
   * lists the field (API section 8, clarifications from the A3-T7 review). Malformed JSON has no
   * field.
   */
  @Override
  protected @Nullable ResponseEntity<Object> handleHttpMessageNotReadable(
      HttpMessageNotReadableException ex,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    if (ex.getCause() instanceof MismatchedInputException mismatch) {
      String field = fieldPath(mismatch.getPath());
      if (!field.isEmpty()) {
        List<FieldViolation> errors = List.of(error(field, "has an invalid value or type"));
        return handleExceptionInternal(ex, validationProblem(errors), headers, status, request);
      }
    }
    return super.handleHttpMessageNotReadable(ex, headers, status, request);
  }

  /** {@code options.questionCount}, {@code context.selectedElementIds[2]}; {@code ""} if none. */
  static String fieldPath(List<JacksonException.Reference> path) {
    StringBuilder field = new StringBuilder();
    for (JacksonException.Reference reference : path) {
      if (reference.getPropertyName() != null) {
        if (!field.isEmpty()) {
          field.append('.');
        }
        field.append(reference.getPropertyName());
      } else if (reference.getIndex() >= 0) {
        field.append('[').append(reference.getIndex()).append(']');
      }
    }
    return field.toString();
  }

  /** Enriches every problem produced by the Spring MVC base handler. */
  @Override
  protected ResponseEntity<Object> createResponseEntity(
      @Nullable Object body, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
    ProblemDetail problem =
        body instanceof ProblemDetail detail ? detail : ProblemDetail.forStatus(status);
    ErrorCode code = CODE_BY_STATUS.get(status.value());
    if (code == ErrorCode.INTERNAL_ERROR) {
      problem.setDetail(GENERIC_500_DETAIL);
    }
    enrich(problem, code, ((ServletWebRequest) request).getRequest());
    return ResponseEntity.status(status)
        .headers(headers)
        .contentType(MediaType.APPLICATION_PROBLEM_JSON)
        .body(problem);
  }

  private static ResponseEntity<Object> respond(
      ProblemDetail body, @Nullable ErrorCode code, HttpServletRequest request) {
    enrich(body, code, request);
    ResponseEntity.BodyBuilder response = ResponseEntity.status(body.getStatus());
    // CC-2: a 429 carries Retry-After alongside the retryAfterSeconds member.
    if (body.getProperties() != null
        && body.getProperties().get("retryAfterSeconds") instanceof Number seconds) {
      response.header(HttpHeaders.RETRY_AFTER, String.valueOf(seconds.longValue()));
    }
    return response.contentType(MediaType.APPLICATION_PROBLEM_JSON).body(body);
  }

  private static void enrich(
      ProblemDetail problem, @Nullable ErrorCode code, HttpServletRequest request) {
    if (code != null) {
      problem.setType(URI.create(code.typeUri()));
      problem.setTitle(code.title());
      problem.setProperty(ProblemTypes.CODE, code.name());
    }
    if (problem.getInstance() == null) {
      // Share-link tokens are secrets: never echoed (sharing section 7).
      problem.setInstance(URI.create(RequestPaths.redact(request.getRequestURI())));
    }
    String requestId = RequestIds.current();
    if (requestId != null) {
      problem.setProperty(ProblemTypes.REQUEST_ID, requestId);
    }
  }

  private static ProblemDetail validationProblem(List<FieldViolation> errors) {
    String detail =
        errors.isEmpty()
            ? "The request is invalid."
            : errors.getFirst().field() + " " + errors.getFirst().message();
    ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail);
    body.setProperty(ProblemTypes.ERRORS, errors);
    return body;
  }

  private static FieldViolation toError(FieldError error) {
    return error(error.getField(), error.getDefaultMessage());
  }

  private static FieldViolation error(String field, @Nullable String message) {
    return new FieldViolation(field, message == null ? "is invalid" : message);
  }

  /** One entry of the {@code errors} problem member. */
  public record FieldViolation(String field, String message) {}
}
