package com.chalkandtalk.identity.internal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/** A registered user ({@code app_user}, database design section 3.1). */
@Entity
@Table(name = "app_user")
public class AppUser {

  /** Values of the {@code role} column. */
  public enum Role {
    TEACHER,
    ADMIN
  }

  /** Values of the {@code status} column. */
  public enum Status {
    ACTIVE,
    DISABLED
  }

  @Id private UUID id;

  /** Always lower-case (enforced by a CHECK constraint). */
  @Column(nullable = false, length = 320)
  private String email;

  @Column(name = "display_name", nullable = false, length = 100)
  private String displayName;

  /** {@link org.springframework.security.crypto.password.DelegatingPasswordEncoder} format. */
  @Column(name = "password_hash", nullable = false)
  private String passwordHash;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20)
  private Role role;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20)
  private Status status;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  protected AppUser() {
    // for JPA
  }

  AppUser(UUID id, String email, String displayName, String passwordHash, Instant now) {
    this.id = id;
    this.email = email;
    this.displayName = displayName;
    this.passwordHash = passwordHash;
    this.role = Role.TEACHER;
    this.status = Status.ACTIVE;
    this.createdAt = now;
    this.updatedAt = now;
  }

  public UUID getId() {
    return id;
  }

  public String getEmail() {
    return email;
  }

  public String getDisplayName() {
    return displayName;
  }

  String getPasswordHash() {
    return passwordHash;
  }

  public Role getRole() {
    return role;
  }

  public Status getStatus() {
    return status;
  }

  public boolean isActive() {
    return status == Status.ACTIVE;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  void upgradePasswordHash(String newHash, Instant now) {
    this.passwordHash = newHash;
    this.updatedAt = now;
  }
}
