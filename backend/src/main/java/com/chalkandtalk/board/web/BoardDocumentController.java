package com.chalkandtalk.board.web;

import com.chalkandtalk.board.internal.BoardService;
import com.chalkandtalk.board.internal.BoardService.DocumentSnapshot;
import com.chalkandtalk.board.internal.SavedRevision;
import com.chalkandtalk.board.web.BoardDtos.SaveDocumentResponse;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Canvas document load and save (API contract section 4, ADR-005). Saves are whole-document with
 * optimistic concurrency: {@code ETag: "<revision>"} on read, {@code If-Match} required on write.
 */
@RestController
@RequestMapping("/api/v1/boards/{id}/document")
@Tag(name = "Boards")
class BoardDocumentController {

  /** {@code "12"} or {@code W/"12"}. */
  private static final Pattern REVISION_TAG = Pattern.compile("^(?:W/)?\"(\\d{1,18})\"$");

  private final BoardService boards;
  private final CurrentUser currentUser;

  BoardDocumentController(BoardService boards, CurrentUser currentUser) {
    this.boards = boards;
    this.currentUser = currentUser;
  }

  @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      summary = "Load the canvas document",
      description = "Returns the CanvasDocument (canvas schema v1) with ETag: \"<revision>\".")
  ResponseEntity<String> get(@PathVariable UUID id) {
    DocumentSnapshot snapshot = boards.getDocument(currentUser.requireId(), id);
    return ResponseEntity.ok()
        .eTag(etag(snapshot.revision()))
        .contentType(MediaType.APPLICATION_JSON)
        .body(snapshot.content());
  }

  @PutMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      summary = "Save the canvas document",
      description =
          "Whole-document save. 412 REVISION_MISMATCH (with currentRevision) if stale, 428 if"
              + " If-Match is missing, 400 VALIDATION_FAILED if the document fails"
              + " contracts/canvas/canvas-document.schema.json or the canvas invariants (at most"
              + " 20 errors, each field a JSON Pointer), 413 above 5 MB, 422 VALIDATION_FAILED"
              + " for an unsupported schemaVersion.",
      requestBody =
          @RequestBody(
              required = true,
              content =
                  @Content(
                      mediaType = MediaType.APPLICATION_JSON_VALUE,
                      schema = @Schema(type = "object", description = "CanvasDocument v1"))))
  ResponseEntity<SaveDocumentResponse> save(
      @PathVariable UUID id,
      @Parameter(description = "\"<revision>\" from the ETag of the last load or save")
          @RequestHeader(name = HttpHeaders.IF_MATCH, required = false)
          String ifMatch,
      HttpServletRequest request)
      throws IOException {
    UUID ownerId = currentUser.requireId();
    long expectedRevision = parseIfMatch(ifMatch);
    byte[] body = readBounded(request);
    SavedRevision saved = boards.saveDocument(ownerId, id, expectedRevision, body);
    return ResponseEntity.ok()
        .eTag(etag(saved.revision()))
        .body(new SaveDocumentResponse(saved.revision(), saved.updatedAt()));
  }

  static long parseIfMatch(String ifMatch) {
    if (ifMatch == null || ifMatch.isBlank()) {
      throw new ApiException(
          ErrorCode.PRECONDITION_REQUIRED,
          "The If-Match header is required: send the ETag of the document you loaded.");
    }
    Matcher matcher = REVISION_TAG.matcher(ifMatch.trim());
    if (!matcher.matches()) {
      throw ApiException.validation("If-Match must be a single revision ETag such as \"12\".");
    }
    return Long.parseLong(matcher.group(1));
  }

  /**
   * Reads at most {@link CanvasSchema#MAX_DOCUMENT_BYTES} bytes. Larger bodies are rejected with
   * 413 without being buffered in full.
   */
  static byte[] readBounded(HttpServletRequest request) throws IOException {
    if (request.getContentLengthLong() > CanvasSchema.MAX_DOCUMENT_BYTES) {
      throw tooLarge();
    }
    try (InputStream in = request.getInputStream()) {
      byte[] body = in.readNBytes(CanvasSchema.MAX_DOCUMENT_BYTES + 1);
      if (body.length > CanvasSchema.MAX_DOCUMENT_BYTES) {
        throw tooLarge();
      }
      return body;
    }
  }

  private static ApiException tooLarge() {
    return new ApiException(
        ErrorCode.PAYLOAD_TOO_LARGE,
        "The document exceeds the limit of " + CanvasSchema.MAX_DOCUMENT_BYTES + " bytes.",
        Map.of("maxDocumentBytes", CanvasSchema.MAX_DOCUMENT_BYTES));
  }

  private static String etag(long revision) {
    return "\"" + revision + "\"";
  }
}
