package com.chalkandtalk.curriculum.internal;

import com.chalkandtalk.asset.api.AssetResponse;
import java.util.List;
import java.util.UUID;

/** A lesson with its resources in order. */
public record LessonView(
    LessonSummaryView summary, String objectives, String notes, List<Resource> resources) {

  /** A lesson resource and the asset it points at. */
  public record Resource(UUID id, UUID assetId, String label, int position, AssetResponse asset) {}
}
