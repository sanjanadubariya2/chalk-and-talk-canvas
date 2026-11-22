package com.chalkandtalk.identity.internal;

import com.chalkandtalk.shared.api.ApiException;
import com.chalkandtalk.shared.api.ErrorCode;
import com.chalkandtalk.shared.api.Ids;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Registration, credential checks and user lookup. */
@Service
public class AccountService {

  private final AppUserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final Clock clock;

  /**
   * Hash compared against when the email is unknown, so a login for a non-existent account costs
   * the same time as a wrong password and does not reveal which emails are registered.
   */
  private final String dummyHash;

  AccountService(AppUserRepository users, PasswordEncoder passwordEncoder, Clock clock) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.clock = clock;
    this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
  }

  /** Lower-cases and trims an email, as stored in {@code app_user.email}. */
  public static String normalizeEmail(String email) {
    return email.trim().toLowerCase(Locale.ROOT);
  }

  /**
   * Creates an active teacher account.
   *
   * @throws ApiException {@code CONFLICT} if the email is already registered
   */
  @Transactional
  public AppUser register(String email, String rawPassword, String displayName) {
    String normalized = normalizeEmail(email);
    if (users.existsByEmail(normalized)) {
      throw emailTaken();
    }
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    AppUser user =
        new AppUser(
            Ids.newId(clock), normalized, displayName, passwordEncoder.encode(rawPassword), now);
    try {
      return users.saveAndFlush(user);
    } catch (DataIntegrityViolationException e) {
      // Lost a race with a concurrent registration of the same email (ux_app_user_email).
      throw emailTaken();
    }
  }

  /**
   * Returns the active user with these credentials, or empty for any failure (unknown email, wrong
   * password, disabled account). Callers must not tell these cases apart in responses.
   */
  @Transactional
  public Optional<AppUser> authenticate(String email, String rawPassword) {
    Optional<AppUser> candidate = users.findByEmail(normalizeEmail(email));
    if (candidate.isEmpty()) {
      passwordEncoder.matches(rawPassword, dummyHash);
      return Optional.empty();
    }
    AppUser user = candidate.get();
    if (!passwordEncoder.matches(rawPassword, user.getPasswordHash()) || !user.isActive()) {
      return Optional.empty();
    }
    if (passwordEncoder.upgradeEncoding(user.getPasswordHash())) {
      user.upgradePasswordHash(passwordEncoder.encode(rawPassword), clock.instant());
    }
    return Optional.of(user);
  }

  /** The active user with this ID, if any. */
  @Transactional(readOnly = true)
  public Optional<AppUser> findActive(UUID id) {
    return users.findById(id).filter(AppUser::isActive);
  }

  private static ApiException emailTaken() {
    return new ApiException(ErrorCode.CONFLICT, "An account with this email already exists.");
  }
}
