/**
 * AI assistant: conversations, provider gateway port, streaming, usage accounting and rate limits.
 *
 * <p>Layout: {@code api} is the only package other modules may use (public services, DTOs and
 * events); {@code web} holds controllers; {@code internal} holds the implementation. Allowed
 * dependencies follow docs/architecture/module-boundaries.md section 4.
 */
@ApplicationModule(
    allowedDependencies = {"shared :: api", "identity :: api", "board :: api", "curriculum :: api"})
package com.chalkandtalk.ai;

import org.springframework.modulith.ApplicationModule;
