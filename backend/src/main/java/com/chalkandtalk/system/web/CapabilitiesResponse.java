package com.chalkandtalk.system.web;

/**
 * Response body of {@code GET /api/v1/system/capabilities}. The shape is fixed by API contract
 * section 2.
 */
public record CapabilitiesResponse(int canvasSchemaVersion, Features features, Limits limits) {

  /** A feature is {@code true} only when its backend is implemented and configured. */
  public record Features(
      boolean ai,
      boolean curriculum,
      boolean curriculumSearch,
      boolean pdfImport,
      boolean revisions,
      boolean sharing) {}

  /** Size limits in bytes. */
  public record Limits(long maxDocumentBytes, long maxImageBytes, long maxPdfBytes) {}
}
