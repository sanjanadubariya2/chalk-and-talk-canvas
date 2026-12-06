package com.chalkandtalk.board.internal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * Board metadata ({@code board}, database design section 3.2). The canvas document lives in {@code
 * board_document} and is accessed through {@link BoardDocumentStore}, so metadata queries never
 * read the large {@code jsonb} value.
 */
@Entity
@Table(name = "board")
class Board {

  @Id private UUID id;

  @Column(name = "owner_id", nullable = false, updatable = false)
  private UUID ownerId;

  @Column(nullable = false, length = 200)
  private String title;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "deleted_at")
  private Instant deletedAt;

  @Version private long version;

  protected Board() {
    // for JPA
  }

  Board(UUID id, UUID ownerId, String title, Instant now) {
    this.id = id;
    this.ownerId = ownerId;
    this.title = title;
    this.createdAt = now;
    this.updatedAt = now;
  }

  UUID getId() {
    return id;
  }

  UUID getOwnerId() {
    return ownerId;
  }

  String getTitle() {
    return title;
  }

  void rename(String newTitle, Instant now) {
    this.title = newTitle;
    this.updatedAt = now;
  }

  void softDelete(Instant now) {
    this.deletedAt = now;
    this.updatedAt = now;
  }
}
