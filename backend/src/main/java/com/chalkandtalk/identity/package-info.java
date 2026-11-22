/**
 * Identity: users, registration, login and logout, sessions, current user.
 *
 * <p>Layout: {@code api} is the only package other modules may use (public services, DTOs and
 * events); {@code web} holds controllers; {@code internal} holds the implementation. Allowed
 * dependencies follow docs/architecture/module-boundaries.md section 4.
 */
@ApplicationModule(allowedDependencies = {"shared :: api"})
package com.chalkandtalk.identity;

import org.springframework.modulith.ApplicationModule;
