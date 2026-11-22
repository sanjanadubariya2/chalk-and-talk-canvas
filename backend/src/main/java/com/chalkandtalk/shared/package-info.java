/**
 * Shared kernel: IDs, problem-details error handling, clock and pagination types. No business
 * logic.
 *
 * <p>Layout: {@code api} is the only package other modules may use (public services, DTOs and
 * events); {@code web} holds controllers; {@code internal} holds the implementation. Allowed
 * dependencies follow docs/architecture/module-boundaries.md section 4.
 */
@ApplicationModule(allowedDependencies = {})
package com.chalkandtalk.shared;

import org.springframework.modulith.ApplicationModule;
