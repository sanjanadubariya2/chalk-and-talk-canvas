package com.chalkandtalk.asset.internal;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Persistence of {@code asset}. Every read is scoped to the owner and excludes {@code DELETED}
 * rows, so another user's asset and a deleted asset are indistinguishable (404).
 *
 * <p>{@code storage_key} is not unique (database design 3.3). Code that adds or removes a reference
 * to a key, now {@link #markDeleted} and later Copy board (A3-T9), first takes {@link
 * #lockStorageKey}, so "is this the last live reference?" cannot race with a new reference.
 */
@Repository
class AssetStore {

  private static final String COLUMNS =
      "id, owner_id, kind, mime_type, byte_size, sha256, storage_key, original_filename, status,"
          + " width, height, page_count, created_at";

  private final JdbcClient jdbc;

  AssetStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  void insert(AssetView asset) {
    jdbc.sql(
            "INSERT INTO asset ("
                + COLUMNS
                + ") VALUES (:id, :ownerId, :kind, :mimeType, :byteSize, :sha256, :storageKey,"
                + " :originalFilename, :status, :width, :height, :pageCount, :createdAt)")
        .param("id", asset.id())
        .param("ownerId", asset.ownerId())
        .param("kind", asset.kind().name())
        .param("mimeType", asset.mimeType())
        .param("byteSize", asset.byteSize())
        .param("sha256", asset.sha256())
        .param("storageKey", asset.storageKey())
        .param("originalFilename", asset.originalFilename())
        .param("status", asset.status().name())
        .param("width", asset.width())
        .param("height", asset.height())
        .param("pageCount", asset.pageCount())
        .param("createdAt", OffsetDateTime.ofInstant(asset.createdAt(), ZoneOffset.UTC))
        .update();
  }

  /** The caller's asset unless it is deleted. */
  Optional<AssetView> findOwned(UUID id, UUID ownerId) {
    return jdbc.sql(
            "SELECT "
                + COLUMNS
                + " FROM asset WHERE id = :id AND owner_id = :ownerId AND status <> 'DELETED'")
        .param("id", id)
        .param("ownerId", ownerId)
        .query(AssetStore::map)
        .optional();
  }

  /** The caller's live assets among {@code ids}, without locks. */
  List<AssetView> findAllOwned(Collection<UUID> ids, UUID ownerId) {
    if (ids.isEmpty()) {
      return List.of();
    }
    return jdbc.sql(
            "SELECT "
                + COLUMNS
                + " FROM asset WHERE id IN (:ids) AND owner_id = :ownerId AND status <> 'DELETED'")
        .param("ids", ids)
        .param("ownerId", ownerId)
        .query(AssetStore::map)
        .list();
  }

  /** {@link #findOwned} with a row lock held until the transaction ends. */
  Optional<AssetView> findOwnedForUpdate(UUID id, UUID ownerId) {
    return jdbc.sql(
            "SELECT "
                + COLUMNS
                + " FROM asset WHERE id = :id AND owner_id = :ownerId AND status <> 'DELETED'"
                + " FOR UPDATE")
        .param("id", id)
        .param("ownerId", ownerId)
        .query(AssetStore::map)
        .optional();
  }

  /**
   * The source owner's live assets among {@code ids}, with a share lock on each row (taken in ID
   * order) held until the transaction ends. A concurrent delete waits; an already-deleted row is
   * not returned.
   */
  List<AssetView> findOwnedForShare(Collection<UUID> ids, UUID ownerId) {
    if (ids.isEmpty()) {
      return List.of();
    }
    return jdbc.sql(
            "SELECT "
                + COLUMNS
                + " FROM asset WHERE id IN (:ids) AND owner_id = :ownerId AND status <> 'DELETED'"
                + " ORDER BY id FOR SHARE")
        .param("ids", ids)
        .param("ownerId", ownerId)
        .query(AssetStore::map)
        .list();
  }

  /** A transaction-scoped advisory lock on {@code storageKey}. Must run inside a transaction. */
  void lockStorageKey(String storageKey) {
    jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
        .param("key", storageKey)
        .query((rs, row) -> 1)
        .single();
  }

  void markDeleted(UUID id) {
    jdbc.sql("UPDATE asset SET status = 'DELETED' WHERE id = :id").param("id", id).update();
  }

  /** Rows that still need the stored object: any status other than {@code DELETED}. */
  long countLiveReferences(String storageKey) {
    return jdbc.sql("SELECT count(*) FROM asset WHERE storage_key = :key AND status <> 'DELETED'")
        .param("key", storageKey)
        .query(Long.class)
        .single();
  }

  /** How many rows reference a storage key, and how many of them are not {@code DELETED}. */
  record KeyReferences(long total, long live) {}

  /** Reference counts for each of {@code keys} that at least one row references. */
  Map<String, KeyReferences> references(Collection<String> keys) {
    if (keys.isEmpty()) {
      return Map.of();
    }
    Map<String, KeyReferences> result = new HashMap<>();
    jdbc.sql(
            "SELECT storage_key, count(*) AS total,"
                + " count(*) FILTER (WHERE status <> 'DELETED') AS live"
                + " FROM asset WHERE storage_key IN (:keys) GROUP BY storage_key")
        .param("keys", keys)
        .query(rs -> {
          result.put(
              rs.getString("storage_key"),
              new KeyReferences(rs.getLong("total"), rs.getLong("live")));
        });
    return result;
  }

  private static AssetView map(ResultSet rs, int row) throws SQLException {
    return new AssetView(
        rs.getObject("id", UUID.class),
        rs.getObject("owner_id", UUID.class),
        AssetKind.valueOf(rs.getString("kind")),
        rs.getString("mime_type"),
        rs.getLong("byte_size"),
        rs.getString("sha256"),
        rs.getString("storage_key"),
        rs.getString("original_filename"),
        AssetStatus.valueOf(rs.getString("status")),
        rs.getObject("width", Integer.class),
        rs.getObject("height", Integer.class),
        rs.getObject("page_count", Integer.class),
        rs.getObject("created_at", OffsetDateTime.class).toInstant());
  }
}
