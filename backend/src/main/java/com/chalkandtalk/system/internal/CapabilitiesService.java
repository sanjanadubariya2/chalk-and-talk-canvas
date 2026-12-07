package com.chalkandtalk.system.internal;

import com.chalkandtalk.shared.api.CanvasSchema;
import com.chalkandtalk.shared.api.FeatureAvailability;
import com.chalkandtalk.system.web.CapabilitiesResponse;
import com.chalkandtalk.system.web.CapabilitiesResponse.Features;
import com.chalkandtalk.system.web.CapabilitiesResponse.Limits;
import java.util.List;
import org.springframework.stereotype.Service;

/** Builds the capabilities response from the implemented features and configured limits. */
@Service
public class CapabilitiesService {

  private final LimitsProperties limits;
  private final List<FeatureAvailability> runtimeFeatures;

  CapabilitiesService(LimitsProperties limits, List<FeatureAvailability> runtimeFeatures) {
    this.limits = limits;
    this.runtimeFeatures = runtimeFeatures;
  }

  /**
   * Curriculum (A3-T5), revisions (A3-T6) and sharing (A3-T9) are implemented. PDF import is not
   * yet. AI is decided by its module at startup (A3-T7): {@code true} only with a supported
   * provider, model and key, which no production configuration has yet.
   */
  private Features features() {
    return new Features(runtime("ai"), true, false, true, true);
  }

  private boolean runtime(String feature) {
    return runtimeFeatures.stream().anyMatch(f -> f.feature().equals(feature) && f.enabled());
  }

  public CapabilitiesResponse current() {
    return new CapabilitiesResponse(
        CanvasSchema.CURRENT_VERSION,
        features(),
        new Limits(limits.maxDocumentBytes(), limits.maxImageBytes(), limits.maxPdfBytes()));
  }
}
