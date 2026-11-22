package com.chalkandtalk.identity.web;

import com.chalkandtalk.identity.internal.AppUser;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** Request and response bodies of the auth endpoints (API contract section 3). */
final class AuthDtos {

  private AuthDtos() {}

  /** {@code POST /auth/register}. {@code email} and {@code displayName} are trimmed. */
  record RegisterRequest(
      @NotBlank @Email @Size(max = 320) String email,
      @NotNull @Size(min = 12, max = 128) String password,
      @NotBlank @Size(max = 100) String displayName) {

    RegisterRequest {
      email = email == null ? null : email.trim();
      displayName = displayName == null ? null : displayName.trim();
    }
  }

  /**
   * {@code POST /auth/login}. Only presence and an upper bound are validated, so the rules of the
   * stored password are not revealed; the bound caps hashing work.
   */
  record LoginRequest(
      @NotBlank @Size(max = 320) String email, @NotNull @Size(max = 1024) String password) {}

  /** The {@code User} type of API contract section 3. */
  record UserResponse(
      UUID id, String email, String displayName, AppUser.Role role, Instant createdAt) {

    static UserResponse of(AppUser user) {
      return new UserResponse(
          user.getId(),
          user.getEmail(),
          user.getDisplayName(),
          user.getRole(),
          user.getCreatedAt());
    }
  }
}
