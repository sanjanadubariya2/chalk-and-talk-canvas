package com.chalkandtalk.shared.api;

/**
 * A feature whose availability is decided by the module that owns it, at runtime. The {@code
 * system} module reports these in {@code GET /capabilities} without depending on the owning module
 * (module-boundaries section 4: {@code system} depends on {@code shared} only).
 */
public interface FeatureAvailability {

  /** The {@code features} key, for example {@code "ai"}. */
  String feature();

  /** Whether the feature works on this server now. */
  boolean enabled();
}
