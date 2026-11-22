package com.chalkandtalk.system.web;

import com.chalkandtalk.system.internal.CapabilitiesService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** {@code GET /api/v1/system/capabilities} (API contract section 2). Public. */
@RestController
@RequestMapping("/api/v1/system")
@Tag(name = "System")
class CapabilitiesController {

  private final CapabilitiesService capabilities;

  CapabilitiesController(CapabilitiesService capabilities) {
    this.capabilities = capabilities;
  }

  @GetMapping("/capabilities")
  @Operation(
      summary = "Server capabilities",
      description =
          "Supported canvas schema version, which features are available, and upload and"
              + " document size limits. Public.")
  CapabilitiesResponse capabilities() {
    return capabilities.current();
  }
}
