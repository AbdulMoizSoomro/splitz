package com.splitz.expense.repository;

import com.splitz.expense.model.GroupInvite;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GroupInviteRepository extends JpaRepository<GroupInvite, Long> {

  Optional<GroupInvite> findByTokenHash(String tokenHash);

  /**
   * Holds the invite until the transaction ends. A second submit of the same join, or someone
   * turning the link off meanwhile, waits and then sees the outcome instead of racing it.
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select i from GroupInvite i where i.tokenHash = :tokenHash")
  Optional<GroupInvite> findByTokenHashForUpdate(@Param("tokenHash") String tokenHash);

  List<GroupInvite> findByGroupIdAndRevokedAtIsNullAndExpiresAtAfterOrderByExpiresAtDesc(
      Long groupId, Instant now);

  @Modifying
  @Query(
      "update GroupInvite i set i.revokedAt = :now where i.groupId = :groupId and i.revokedAt is null")
  void revokeAll(@Param("groupId") Long groupId, @Param("now") Instant now);
}
