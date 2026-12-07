package com.chalkandtalk.asset.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.chalkandtalk.IntegrationTest;
import com.chalkandtalk.TestUsers;
import com.chalkandtalk.TestUsers.Session;
import com.chalkandtalk.asset.AssetFixtures;
import com.chalkandtalk.asset.internal.storage.ObjectStorage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

/** {@link OrphanObjectSweeper} against PostgreSQL and the filesystem adapter. */
@IntegrationTest
class OrphanObjectSweeperTest {

  @Autowired MockMvc mvc;
  @Autowired ObjectStorage storage;
  @Autowired AssetStore store;
  @Autowired JdbcClient jdbc;
  @Autowired OrphanObjectSweeper sweeper;
  @Autowired TransactionTemplate transactions;

  @TempDir Path scratch;

  Session alice;
  Session bob;

  @BeforeEach
  void users() throws Exception {
    alice = TestUsers.register(mvc);
    bob = TestUsers.register(mvc);
  }

  @Test
  void removesAnObjectThatOnlyDeletedRowsReference() throws IOException {
    // A delete whose post-commit object removal failed: the row is DELETED, the object remains.
    String orphan = storedAsset(alice, AssetStatus.DELETED);

    assertThat(sweeper.sweep()).isGreaterThanOrEqualTo(1);
    assertThat(storage.exists(orphan)).isFalse();

    // Idempotent: a second run finds nothing more to do for this key and does not fail.
    sweeper.sweep();
    assertThat(storage.exists(orphan)).isFalse();
  }

  @Test
  void keepsObjectsThatAnyLiveRowReferences() throws IOException {
    String live = storedAsset(alice, AssetStatus.READY);
    String shared = storedAsset(alice, AssetStatus.DELETED);
    insertRow(bob, shared, AssetStatus.READY); // a Copy board reference that is still live

    sweeper.sweep();

    assertThat(storage.exists(live)).isTrue();
    assertThat(storage.exists(shared)).isTrue();
    storage.delete(live); // the storage root is shared by all integration tests
    storage.delete(shared);
  }

  @Test
  void keepsObjectsThatNoRowReferencesYet() throws IOException {
    // An upload in progress stores its object before inserting its row.
    String inFlight = unreferencedObject();

    sweeper.sweep();
    assertThat(storage.exists(inFlight)).isTrue();

    // Still too young just short of the minimum age.
    sweeper.sweep(
        Instant.now().plus(OrphanObjectSweeper.UNREFERENCED_MIN_AGE).minus(Duration.ofHours(1)));
    assertThat(storage.exists(inFlight)).isTrue();
    storage.delete(inFlight);
  }

  @Test
  void removesAnObjectThatNoRowReferencesOnceOlderThanTheMinimumAge() throws IOException {
    // An upload that stored its object and then failed before its row committed.
    String abandoned = unreferencedObject();
    String referenced = storedAsset(alice, AssetStatus.READY);
    Instant later =
        Instant.now().plus(OrphanObjectSweeper.UNREFERENCED_MIN_AGE).plus(Duration.ofHours(1));

    assertThat(sweeper.sweep(later)).isGreaterThanOrEqualTo(1);

    assertThat(storage.exists(abandoned)).isFalse();
    assertThat(storage.exists(referenced)).as("a live row keeps an object of any age").isTrue();
    sweeper.sweep(later); // idempotent
    assertThat(storage.exists(abandoned)).isFalse();
    storage.delete(referenced);
  }

  @Test
  void rechecksAnOldUnreferencedObjectUnderTheStorageKeyLock() throws Exception {
    String key = unreferencedObject();
    CountDownLatch locked = new CountDownLatch(1);
    CountDownLatch release = new CountDownLatch(1);

    // A row for the key commits while the sweeper waits for the lock.
    Future<?> writer =
        Executors.newVirtualThreadPerTaskExecutor()
            .submit(() ->
                transactions.executeWithoutResult(status -> {
                  store.lockStorageKey(key);
                  insertRow(alice, key, AssetStatus.READY);
                  locked.countDown();
                  await(release);
                }));
    assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

    Instant later =
        Instant.now().plus(OrphanObjectSweeper.UNREFERENCED_MIN_AGE).plus(Duration.ofHours(1));
    Future<Integer> sweep =
        Executors.newVirtualThreadPerTaskExecutor().submit(() -> sweeper.sweep(later));
    Thread.sleep(300);
    assertThat(sweep).isNotDone();
    release.countDown();
    writer.get(10, TimeUnit.SECONDS);
    sweep.get(30, TimeUnit.SECONDS);

    assertThat(storage.exists(key)).isTrue();
    storage.delete(key);
  }

  @Test
  void rechecksUnderTheStorageKeyLock() throws Exception {
    String key = storedAsset(alice, AssetStatus.DELETED);
    CountDownLatch locked = new CountDownLatch(1);
    CountDownLatch release = new CountDownLatch(1);

    // Another transaction (as Copy board will) takes the key lock and adds a live reference.
    Future<?> copier =
        Executors.newVirtualThreadPerTaskExecutor()
            .submit(() ->
                transactions.executeWithoutResult(status -> {
                  store.lockStorageKey(key);
                  insertRow(bob, key, AssetStatus.READY);
                  locked.countDown();
                  await(release);
                }));
    assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

    // The sweeper saw only the DELETED row when it listed, so it blocks on the lock and must
    // re-check once the reference has committed.
    Future<Integer> sweep =
        Executors.newVirtualThreadPerTaskExecutor().submit(() -> sweeper.sweep());
    Thread.sleep(300);
    assertThat(sweep).isNotDone();
    release.countDown();
    copier.get(10, TimeUnit.SECONDS);
    sweep.get(30, TimeUnit.SECONDS);

    assertThat(storage.exists(key)).isTrue();
    storage.delete(key);
  }

  private static void await(CountDownLatch latch) {
    try {
      latch.await(10, TimeUnit.SECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  @Test
  void sweepsAcrossSeveralPages() throws IOException {
    int count = OrphanObjectSweeper.PAGE_SIZE + 3;
    String[] orphans = new String[count];
    for (int i = 0; i < count; i++) {
      orphans[i] = storedAsset(alice, AssetStatus.DELETED);
    }

    assertThat(sweeper.sweep()).isGreaterThanOrEqualTo(count);
    for (String key : orphans) {
      assertThat(storage.exists(key)).as(key).isFalse();
    }
  }

  /** A stored object that no row references; returns the key. */
  private String unreferencedObject() throws IOException {
    String key = AssetService.KEY_PREFIX + UUID.randomUUID();
    storage.put(key, file(AssetFixtures.png(1, 1)), "image/png");
    return key;
  }

  /** A stored object plus one row in {@code status} that references it; returns the key. */
  private String storedAsset(Session owner, AssetStatus status) throws IOException {
    String key = AssetService.KEY_PREFIX + UUID.randomUUID();
    storage.put(key, file(AssetFixtures.png(1, 1)), "image/png");
    insertRow(owner, key, status);
    return key;
  }

  private void insertRow(Session owner, String key, AssetStatus status) {
    store.insert(
        new AssetView(
            UUID.randomUUID(),
            owner.userId(),
            AssetKind.IMAGE,
            "image/png",
            100,
            "0".repeat(64),
            key,
            "test.png",
            status,
            1,
            1,
            null,
            Instant.now().truncatedTo(ChronoUnit.MICROS)));
  }

  private Path file(byte[] content) throws IOException {
    Path file = Files.createTempFile(scratch, "object", ".bin");
    Files.write(file, content);
    return file;
  }
}
