package com.chalkandtalk.curriculum.web;

import com.chalkandtalk.curriculum.internal.CurriculumSearch;
import com.chalkandtalk.curriculum.web.CurriculumDtos.CurriculumSearchHitResponse;
import com.chalkandtalk.identity.api.CurrentUser;
import com.chalkandtalk.shared.api.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Curriculum search (API contract section 7, "Curriculum search", CR-A5-12). Owner-only. */
@RestController
@RequestMapping("/api/v1/curriculum")
@Tag(name = "Curriculum")
class CurriculumSearchController {

  private final CurriculumSearch search;
  private final CurrentUser currentUser;

  CurriculumSearchController(CurriculumSearch search, CurrentUser currentUser) {
    this.search = search;
    this.currentUser = currentUser;
  }

  @GetMapping("/search")
  @Operation(
      summary = "Search the caller's own curriculum",
      description =
          "Every word of q must occur, case-insensitively, in the item's course title or"
              + " description, unit title, lesson title, objectives or notes, or resource label."
              + " Only the caller's non-deleted courses; resources with a deleted asset are left"
              + " out; PDF text is not searched. Title matches come first.")
  @ApiResponse(responseCode = "200", description = "OK")
  @ApiResponse(
      responseCode = "400",
      description = "q missing, or not 2 to 200 characters after trimming (errors[0].field q)")
  PageResponse<CurriculumSearchHitResponse> search(
      // Checked by CurriculumSearch, so a missing q is a field error like a short one.
      @Parameter(required = true, description = "2 to 200 characters after trimming")
          @RequestParam(required = false)
          String q,
      @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
      @RequestParam(defaultValue = "" + PageResponse.DEFAULT_SIZE)
          @Min(1)
          @Max(CurriculumSearch.MAX_PAGE_SIZE)
          int size) {
    return search
        .search(currentUser.requireId(), q, page, size)
        .map(CurriculumSearchHitResponse::of);
  }
}
