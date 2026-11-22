package com.chalkandtalk.identity.api;

import java.io.Serial;
import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;
import org.springframework.security.core.AuthenticatedPrincipal;

/**
 * The principal stored in the server-side session after login. It holds only the user ID and email;
 * everything else is read from the database when needed. {@link #getName()} is the user ID, which
 * Spring Session indexes ({@code PRINCIPAL_NAME varchar(100)}).
 */
public record AuthenticatedUser(UUID id, String email)
    implements AuthenticatedPrincipal, Serializable {

  @Serial private static final long serialVersionUID = 1L;

  public AuthenticatedUser {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(email, "email");
  }

  @Override
  public String getName() {
    return id.toString();
  }
}
