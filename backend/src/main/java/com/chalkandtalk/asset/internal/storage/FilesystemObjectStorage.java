package com.chalkandtalk.asset.internal.storage;

import java.io.File;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.Channels;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/**
 * {@link ObjectStorage} on the local filesystem, for development and tests (ADR-007). Each key maps
 * to a file under {@code root}. Writes go to a temporary file in the same directory and are moved
 * into place, so a reader never sees a partial object.
 */
public final class FilesystemObjectStorage implements ObjectStorage {

  private final Path root;

  public FilesystemObjectStorage(Path root) throws IOException {
    this.root = Files.createDirectories(root.toAbsolutePath().normalize());
  }

  @Override
  public void put(String key, Path source, String contentType) throws IOException {
    Path target = resolve(key);
    Files.createDirectories(target.getParent());
    Path temp = Files.createTempFile(target.getParent(), ".upload-", ".tmp");
    try {
      Files.copy(source, temp, StandardCopyOption.REPLACE_EXISTING);
      Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    } finally {
      Files.deleteIfExists(temp);
    }
  }

  @Override
  public InputStream open(String key, long offset, long length) throws IOException {
    FileChannel channel;
    try {
      channel = FileChannel.open(resolve(key), StandardOpenOption.READ);
    } catch (NoSuchFileException e) {
      throw new ObjectNotFoundException(key);
    }
    try {
      channel.position(offset);
    } catch (IOException | RuntimeException e) {
      channel.close();
      throw e;
    }
    return new LimitedInputStream(Channels.newInputStream(channel), length);
  }

  /**
   * Walks the whole tree on every call: fine for development, not meant for large stores. An object
   * deleted while the page is being built is left out of it.
   */
  @Override
  public List<StoredObject> list(String prefix, String startAfter, int limit) throws IOException {
    List<String> keys;
    try (Stream<Path> files = Files.walk(root)) {
      keys =
          files
              .filter(Files::isRegularFile)
              .map(file -> root.relativize(file).toString().replace(File.separatorChar, '/'))
              .filter(key -> KEY_PATTERN.matcher(key).matches()) // skips in-progress temp files
              .filter(key -> key.startsWith(prefix))
              .filter(key -> startAfter == null || key.compareTo(startAfter) > 0)
              .sorted()
              .limit(limit)
              .toList();
    }
    List<StoredObject> objects = new ArrayList<>(keys.size());
    for (String key : keys) {
      try {
        objects.add(new StoredObject(key, Files.getLastModifiedTime(resolve(key)).toInstant()));
      } catch (NoSuchFileException e) {
        // Deleted since the walk.
      }
    }
    return objects;
  }

  @Override
  public boolean exists(String key) {
    return Files.isRegularFile(resolve(key));
  }

  @Override
  public void delete(String key) throws IOException {
    Files.deleteIfExists(resolve(key));
  }

  /** The file for {@code key}; keys cannot escape {@code root}. */
  private Path resolve(String key) {
    Path path = root.resolve(ObjectStorage.checkKey(key)).normalize();
    if (!path.startsWith(root)) {
      throw new IllegalArgumentException("Invalid storage key");
    }
    return path;
  }

  /** Reads at most {@code remaining} bytes. */
  private static final class LimitedInputStream extends FilterInputStream {

    private long remaining;

    LimitedInputStream(InputStream in, long limit) {
      super(in);
      this.remaining = limit;
    }

    @Override
    public int read() throws IOException {
      if (remaining <= 0) {
        return -1;
      }
      int b = super.read();
      if (b >= 0) {
        remaining--;
      }
      return b;
    }

    @Override
    public int read(byte[] buffer, int off, int len) throws IOException {
      if (remaining <= 0) {
        return -1;
      }
      int n = super.read(buffer, off, (int) Math.min(len, remaining));
      if (n > 0) {
        remaining -= n;
      }
      return n;
    }

    @Override
    public long skip(long n) throws IOException {
      long skipped = super.skip(Math.min(n, remaining));
      remaining -= skipped;
      return skipped;
    }

    @Override
    public int available() throws IOException {
      return (int) Math.min(super.available(), remaining);
    }
  }
}
