package com.chalkandtalk.identity.internal;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface AppUserRepository extends JpaRepository<AppUser, UUID> {

  /** Looks up a user by lower-cased email. */
  Optional<AppUser> findByEmail(String email);

  boolean existsByEmail(String email);
}
