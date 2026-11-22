package com.chalkandtalk.shared.api;

/** Facts about the canvas document contract (docs/architecture/canvas-document-schema.md). */
public final class CanvasSchema {

  /** The only {@code schemaVersion} the backend accepts for writes. */
  public static final int CURRENT_VERSION = 1;

  private CanvasSchema() {}
}
