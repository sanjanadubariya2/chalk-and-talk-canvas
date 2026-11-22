package com.chalkandtalk.board.internal;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface BoardRepository extends JpaRepository<Board, UUID> {

  /** The live (not soft-deleted) board with this ID, only if {@code ownerId} owns it. */
  Optional<Board> findByIdAndOwnerIdAndDeletedAtIsNull(UUID id, UUID ownerId);
}
