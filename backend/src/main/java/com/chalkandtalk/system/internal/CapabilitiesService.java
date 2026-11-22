package com.chalkandtalk.system.internal;

import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.system.web.CapabilitiesResponse;
import com.chalkandtalk.system.web.CapabilitiesResponse.Features;
import com.chalkandtalk.system.web.CapabilitiesResponse.Limits;
import org.springframework.stereotype.Service;

/** Builds the capabilities response from the implemented features and configured limits. */
@Service
public class CapabilitiesService {

  /**
   * No feature backend (AI, curriculum, PDF import, revisions, sharing) is implemented yet, so
   * every flag is {@code false}. Each later task flips its own flag once its backend works and is
   * configured.
   */
  private static final Features FEATURES = new Features(false, false, false, false, false);

  private final LimitsProperties limits;

  CapabilitiesService(LimitsProperties limits) {
    this.limits = limits;
  }

  public CapabilitiesResponse current() {
    return new CapabilitiesResponse(
        CanvasSchema.CURRENT_VERSION,
        FEATURES,
        new Limits(limits.maxDocumentBytes(), limits.maxImageBytes(), limits.maxPdfBytes()));
  }
}
