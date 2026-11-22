package com.chalkandtalk.shared.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.internal.RequestIdFilter;
import jakarta.validation.constraints.NotBlank;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Unit test of the problem-details advice with a standalone MockMvc and a test-only controller. */
class ProblemDetailsAdviceTest {

  private MockMvc mvc;

  @BeforeEach
  void setUp() {
    mvc =
        MockMvcBuilders.standaloneSetup(new FailingController())
            .setControllerAdvice(new ProblemDetailsAdvice())
            .addFilters(new RequestIdFilter())
            .build();
  }

  @ParameterizedTest
  @EnumSource(ErrorCode.class)
  void apiExceptionMapsToItsStatusCodeAndType(ErrorCode code) throws Exception {
    mvc.perform(get("/test/api-exception/" + code.name()))
        .andExpect(status().is(code.status().value()))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(code.status().value()))
        .andExpect(jsonPath("$.code").value(code.name()))
        .andExpect(jsonPath("$.type").value(code.typeUri()))
        .andExpect(jsonPath("$.title").value(code.title()))
        .andExpect(jsonPath("$.detail").value("failure " + code.name()))
        .andExpect(jsonPath("$.instance").value("/test/api-exception/" + code.name()))
        .andExpect(jsonPath("$.requestId").isNotEmpty());
  }

  @Test
  void validationTypeMatchesTheContractExample() throws Exception {
    mvc.perform(get("/test/api-exception/VALIDATION_FAILED"))
        .andExpect(jsonPath("$.type").value("https://chalkandtalk.app/problems/validation"));
  }

  @Test
  void extraPropertiesAreTopLevelMembers() throws Exception {
    mvc.perform(get("/test/revision-mismatch"))
        .andExpect(status().isPreconditionFailed())
        .andExpect(jsonPath("$.code").value("REVISION_MISMATCH"))
        .andExpect(jsonPath("$.currentRevision").value(7));
  }

  @Test
  void beanValidationFailureListsFieldErrors() throws Exception {
    mvc.perform(
            post("/test/validated")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.type").value("https://chalkandtalk.app/problems/validation"))
        .andExpect(jsonPath("$.errors[0].field").value("title"))
        .andExpect(jsonPath("$.errors[0].message").value("must not be blank"))
        .andExpect(jsonPath("$.detail").value("title must not be blank"));
  }

  @Test
  void malformedJsonIsAValidationFailure() throws Exception {
    mvc.perform(post("/test/validated").contentType(MediaType.APPLICATION_JSON).content("{"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  @Test
  void unsupportedContentTypeIs415() throws Exception {
    mvc.perform(post("/test/validated").contentType(MediaType.TEXT_PLAIN).content("x"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
  }

  @Test
  void unknownRouteIs404NotFound() throws Exception {
    mvc.perform(get("/test/nothing-here"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"));
  }

  @Test
  void unsupportedMethodIs405MethodNotAllowed() throws Exception {
    mvc.perform(post("/test/api-exception/NOT_FOUND"))
        .andExpect(status().isMethodNotAllowed())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"))
        .andExpect(
            jsonPath("$.type").value("https://chalkandtalk.app/problems/method-not-allowed"));
  }

  @Test
  void statusWithoutContractCodeHasNoCodeMember() throws Exception {
    mvc.perform(get("/test/not-acceptable").accept(MediaType.IMAGE_PNG))
        .andExpect(status().isNotAcceptable())
        // type is the RFC 9457 default "about:blank", which may be omitted on the wire.
        .andExpect(jsonPath("$.type").doesNotExist())
        .andExpect(jsonPath("$.code").doesNotExist());
  }

  @Test
  void unexpectedExceptionIsGeneric500WithoutLeakingDetails() throws Exception {
    mvc.perform(get("/test/boom"))
        .andExpect(status().isInternalServerError())
        .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
        .andExpect(jsonPath("$.detail").value("An unexpected error occurred."));
  }

  @Test
  void inboundRequestIdIsEchoedInHeaderAndBody() throws Exception {
    mvc.perform(get("/test/api-exception/CONFLICT").header("X-Request-Id", "abc-123"))
        .andExpect(header().string("X-Request-Id", "abc-123"))
        .andExpect(jsonPath("$.requestId").value("abc-123"));
  }

  @Test
  void unsafeInboundRequestIdIsReplaced() throws Exception {
    mvc.perform(get("/test/api-exception/CONFLICT").header("X-Request-Id", "bad id\nforged-log"))
        .andExpect(
            header().string("X-Request-Id", org.hamcrest.Matchers.matchesPattern("[0-9a-f-]{36}")));
  }

  @Test
  void apiExceptionStatusOverrideKeepsTheCode() throws Exception {
    mvc.perform(get("/test/status-override"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.status").value(422))
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  @Test
  void preconditionRequiredHasItsOwnCode() throws Exception {
    mvc.perform(get("/test/precondition-required"))
        .andExpect(status().isPreconditionRequired())
        .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"))
        .andExpect(
            jsonPath("$.type").value("https://chalkandtalk.app/problems/precondition-required"));
  }

  @Test
  void malformedPathVariableIsAValidationFailureNamingTheParameter() throws Exception {
    mvc.perform(get("/test/uuid/not-a-uuid"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.errors[0].field").value("id"));
  }

  @Test
  void optimisticLockFailureIs409Conflict() throws Exception {
    mvc.perform(get("/test/optimistic-lock"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONFLICT"));
  }

  @Test
  void dataIntegrityViolationIs409WithoutLeakingTheConstraint() throws Exception {
    mvc.perform(get("/test/integrity"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONFLICT"))
        .andExpect(
            jsonPath("$.detail")
                .value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("ux_"))));
  }

  @RestController
  @Validated
  static class FailingController {

    @GetMapping("/test/status-override")
    String statusOverride() {
      throw new ApiException(
          ErrorCode.VALIDATION_FAILED,
          org.springframework.http.HttpStatus.UNPROCESSABLE_CONTENT,
          "unsupported schemaVersion",
          Map.of());
    }

    @GetMapping("/test/precondition-required")
    String preconditionRequired() {
      throw new ApiException(ErrorCode.PRECONDITION_REQUIRED, "If-Match required");
    }

    @GetMapping(value = "/test/not-acceptable", produces = MediaType.APPLICATION_JSON_VALUE)
    String notAcceptable() {
      return "{}";
    }

    @GetMapping("/test/uuid/{id}")
    String uuid(@PathVariable java.util.UUID id) {
      return id.toString();
    }

    @GetMapping("/test/optimistic-lock")
    String optimisticLock() {
      throw new org.springframework.dao.OptimisticLockingFailureException("version mismatch");
    }

    @GetMapping("/test/integrity")
    String integrity() {
      throw new org.springframework.dao.DataIntegrityViolationException(
          "duplicate key value violates unique constraint ux_app_user_email");
    }

    @GetMapping("/test/api-exception/{code}")
    String apiException(@PathVariable String code) {
      throw new ApiException(ErrorCode.valueOf(code), "failure " + code);
    }

    @GetMapping("/test/revision-mismatch")
    String revisionMismatch() {
      throw new ApiException(
          ErrorCode.REVISION_MISMATCH, "stale revision", Map.of("currentRevision", 7));
    }

    @PostMapping("/test/validated")
    String validated(@RequestBody @jakarta.validation.Valid TitleRequest body) {
      return body.title();
    }

    @GetMapping("/test/boom")
    String boom() {
      throw new IllegalStateException("secret internal detail");
    }
  }

  record TitleRequest(@NotBlank String title) {}
}
