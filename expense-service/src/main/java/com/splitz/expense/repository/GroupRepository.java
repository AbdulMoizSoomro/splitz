package com.splitz.expense.repository;

import com.splitz.expense.model.Group;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.lang.NonNull;

public interface GroupRepository extends JpaRepository<Group, Long> {

  // Fetch ALL members for each group (left join fetch) while filtering the groups
  // to those the user belongs to via a subquery. Previously this used a derived
  // query name (MembersUserId) together with @EntityGraph(attributePaths =
  // "members"), which made Hibernate generate a fetch join on `members` *with a
  // WHERE clause on the member's userId*. That filters the loaded `members`
  // collection to only the current user's membership, so callers like the friend
  // detail page and the expense modal only ever saw themselves as a member.
  // Moving the membership test into a subquery keeps it separate from the
  // collection fetch, so every member is loaded correctly in a single query.
  @Query(
      "select distinct g from Group g "
          + "left join fetch g.members "
          + "where g.active = true "
          + "and g.id in (select gm.group.id from GroupMember gm where gm.userId = :userId)")
  List<Group> findDistinctByMembersUserIdAndActiveTrue(@Param("userId") Long userId);

  @Override
  @NonNull
  @EntityGraph(attributePaths = "members")
  Optional<Group> findById(@NonNull Long id);

  /**
   * Loads the group and locks its row until the transaction ends. Must be the first read of the
   * group in that transaction: an already loaded group is returned as it was, not re-read.
   *
   * <p>Leaves {@code members} out of the query, because PostgreSQL refuses to lock the optional
   * side of an outer join.
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select g from Group g where g.id = :id")
  Optional<Group> findByIdWithLock(@Param("id") Long id);

  /**
   * Locks groups for a change to the money in them. Deleting a group and removing a member take the
   * same lock before they look at the balances, so neither can be decided on money that is about to
   * change. Check that the group still exists, and who is in it, only after this returns.
   *
   * <p>Always locks in the same order, so that two changes to the same groups cannot each hold one
   * and wait for the other. A change to an existing payment locks the payment before its groups.
   */
  default void lockForMoneyChange(Collection<Long> groupIds) {
    groupIds.stream().filter(Objects::nonNull).distinct().sorted().forEach(this::findByIdWithLock);
  }

  boolean existsByIdAndActiveTrue(Long id);

  /** The groups this person owns now; {@code createdBy} moves when ownership does. */
  List<Group> findByCreatedByAndActiveTrueOrderByNameAsc(Long ownerId);
}
