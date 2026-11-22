package com.chalkandtalk.shared.api;

/** Facts about the canvas document contract (docs/architecture/canvas-document-schema.md). */
public final class CanvasSchema {

  /** The only {@code schemaVersion} the backend accepts for writes. */
  public static final int CURRENT_VERSION = 1;

  /** Largest serialised document, in bytes (schema section 5.6, database CHECK constraint). */
  public static final int MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

  /** Largest number of pages per board (schema section 5.6). */
  public static final int MAX_PAGES = 100;

  /** Largest number of elements per page (schema section 5.6). */
  public static final int MAX_ELEMENTS_PER_PAGE = 10_000;

  private CanvasSchema() {}
}
