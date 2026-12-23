package com.splitz.expense.repository;

import com.splitz.expense.model.GroupInvite;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GroupInviteRepository extends JpaRepository<GroupInvite, Long> {

  Optional<GroupInvite> findByTokenHash(String tokenHash);

  /** Which group to lock, without loading the invite before that lock is held. */
  @Query("select i.groupId from GroupInvite i where i.tokenHash = :tokenHash")
  Optional<Long> findGroupIdByTokenHash(@Param("tokenHash") String tokenHash);

  List<GroupInvite> findByGroupIdAndRevokedAtIsNullAndExpiresAtAfterOrderByExpiresAtDesc(
      Long groupId, Instant now);

  @Modifying
  @Query(
      "update GroupInvite i set i.revokedAt = :now where i.groupId = :groupId and i.revokedAt is null")
  void revokeAll(@Param("groupId") Long groupId, @Param("now") Instant now);
}
