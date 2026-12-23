# ADR 0002: Membership Lifecycle Module

## Status
Accepted

## Context
Membership logic (roles, removals, authorization) was previously scattered throughout `GroupService.java`. This led to shallow methods, duplicated checks, and inconsistent enforcement of domain invariants (e.g., "admin wars" protections and "zero balance" requirements for leaving).

## Decision
We will extract a **Membership Module** within the `expense-service`. This module will own the `GroupMember` lifecycle and enforce all governance and financial invariants.

### Key Invariants
- **Peer Authority**: Admins have authority over other Admins, but the Owner is untouchable.
- **Strict Settlement**: A user cannot leave or be removed unless their balance is zero and they have no pending settlements.
- **Ownership Continuity**: A group must always have exactly one Owner.

### Interface
The module will provide a high-leverage interface for all membership changes:
- `initializeGroupMembers(...)`
- `addMember(...)`
- `updateRole(...)`
- `transferOwnership(...)`
- `removeMember(...)`
- `leaveGroup(...)`

## Consequences
- **Locality**: All membership rules are now in one place, making them easier to audit and test.
- **Leverage**: `GroupService` is simplified to managing group metadata and delegates initial membership creation and validation to `MembershipService`.
- **Dependency**: The Membership Module depends on the `BalanceService` (or a future Debt Module) to verify the Settlement Invariant.

## Addendum (2026-12-23): ownership transfer and group deletion

`transferOwnership(...)` was listed above but not built until now, so an Owner with other members in the group could never leave.

- **Ownership stays in `Group.createdBy`.** Nothing reads it as a record of who created the group. A separate owner column would only add a second value to keep in step.
- **The new Owner becomes an `ADMIN`; the former Owner stays one.** Most governance rules go by role, so an Owner without it could not run the group. The new Owner can demote the former one.
- **Changes that depend on the Owner lock the group row first**: transfer, removal, role change, update and deletion. Two at once could each pass their check and leave a group without an Owner. Load the group with `findByIdWithLock` before anything else reads it in the transaction.
- **Deletion needs a settled group**, judged on the balances and debts the group itself shows plus its unconfirmed payments. It is a soft delete. The rows stay, and the per-person balances leave deleted groups out.
- **A deleted group is not found** in every `GroupGovernance` rule, so nothing can be recorded in it afterwards.
- **A retried payment still gets its original answer after the group is gone.** `/payments` and `/settlements` look up the request key (ADR 0004) before the group. `/groups/{groupId}/payments` is for current members only, so there a retry is refused with 403 once the group is deleted or the payer has left; the saved payment stays and no second one is created.

- **Every change to a group's money takes the same lock before it checks anything** (`GroupRepository.lockForMoneyChange`): saving, editing and deleting an expense, and recording, changing, marking and confirming a payment. Deletion and removal are decided on balances, so an overlapping change is either finished first and counted, or refused afterwards. Changes to one group therefore happen one at a time. New code that writes expenses or payments has to do the same.
- **Locks are taken in one order**, so that requests cannot block each other: an existing payment first, then its groups by ascending ID.
- **Nobody gets a new share of an expense after leaving.** The lock alone would not prevent that, because the shares were never checked against the members. Someone already on an expense may stay on it, so that old expenses remain editable.
