package com.chalkandtalk.shared.api;

import java.util.List;
import java.util.function.Function;

/**
 * The paginated response envelope of API contract section 1: {@code { items, page, size, totalItems
 * }}.
 */
public record PageResponse<T>(List<T> items, int page, int size, long totalItems) {

  /** Default page size when the client does not send {@code size}. */
  public static final int DEFAULT_SIZE = 20;

  /** Largest page size a client may request. */
  public static final int MAX_SIZE = 100;

  public PageResponse {
    items = List.copyOf(items);
  }

  public <R> PageResponse<R> map(Function<? super T, ? extends R> mapper) {
    return new PageResponse<>(items.stream().<R>map(mapper).toList(), page, size, totalItems);
  }
}
