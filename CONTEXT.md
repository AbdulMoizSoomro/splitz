# Project Context

This file serves as the primary source of truth for the Splitz project's domain language and architecture.

## Domain Language

- **User**: A person who can create and participate in groups.
- **Group**: A collection of users who share expenses.
- **Expense**: A financial transaction where one or more users pay and the cost is split among group members.
- **Currency**: Splitz works in one currency, the euro. An Expense carries a currency code, but balances are added up without conversion, so every amount is shown in euros whatever that code says.
- **Payment**: An actual transaction representing the transfer of money from a payer to a payee (with statuses: `PENDING`, `MARKED_PAID`, `COMPLETED`).
- **Payment Request Key**: An identifier for one Payment recording attempt by a User. Repeating that attempt returns its original result. Changing its payment details requires a new key. Separate keys represent separate attempts, even when their amounts are identical.
- **Settlement Allocation**: An assignment of a portion of a **Payment** to a specific group (or globally) to resolve a portion of debt between users.
- **Friend Request**: An invitation sent from one user to another to establish a connection.
- **Cancellation**: The act of revoking a sent friend request before it is accepted or rejected, resulting in the removal of the request record.
- **Invite Link**: A link that lets whoever holds it join one **Group** as a `MEMBER`, without being found by username first. It is worth as much as its creator's own authority to manage members. It is **live** until it expires after seven days, someone who may manage members turns off the Group's links, its creator can no longer manage members, the Group is deleted, or someone removes another member. Before joining it shows only the Group's name and who created it. See ADR 0008.
- **Shared Security Authorizer**: A centralized module in `common-security` that provides stateless authorization logic (e.g., identity checks, role verification) across all microservices.
- **Identity-based Ownership**: A security check verifying if the authenticated user is the owner of a resource by comparing user IDs (e.g., a user modifying their own profile).
- **Resource-based Ownership**: Domain-specific security logic verifying if a user has rights to a resource based on complex relationships (e.g., being a group admin or the payer of an expense).
- **Group Governance Setting**: Configuration within a Group that defines the permissions and capabilities of regular members. For the MVP, this specifically controls whether users with the `MEMBER` role can manage (add/remove) other members, including bulk addition of **Friends** and **Temp Friends**. A `MEMBER` can only add people as `MEMBER` and only remove other `MEMBER` users, never an `ADMIN`. Users with `OWNER` or `ADMIN` roles are exempt from these restrictions. In terms of authority, `ADMIN` users have **Peer Removal Authority** (meaning they can remove other `ADMIN` users), but only the `OWNER` can demote an `ADMIN` user to a `MEMBER`. The `OWNER` is the only role that cannot be demoted or removed by others.
- **Settled Membership Invariant**: A policy invariant enforced by the Membership Module: a user cannot leave a group, nor can anyone remove them, while they have a non-zero balance or any `PENDING` or `MARKED_PAID` settlements. While strictly enforced for the MVP to ensure financial integrity, the architecture allows for future relaxation where debt could "follow" a user into their personal activity after leaving.
- **Ownership Invariant**: A group must always have exactly one Owner. The Owner role cannot be demoted or removed. To leave a group, an Owner must first transfer their ownership to another member, whom only the Owner can choose. The new Owner becomes an `ADMIN` if they were not one, and the former Owner stays on as an `ADMIN`. An Owner who is alone in a group cannot leave it, only delete it. `Group.createdBy` holds the current Owner, not a record of who created the group.
- **Group Deletion**: Closing a group for all its members. It is refused while anyone in the group has a non-zero balance, while the group still lists a debt (debts can cancel out in the balances and still be kept apart, see **Debt Projection**), or while a payment in it is `PENDING` or `MARKED_PAID`, because the debt would outlive the only place to settle it. The API lets the Owner and any `ADMIN` delete a group; the app offers it to the Owner only. A deleted group is treated as not found and nothing can be recorded in it, not even by a request that was already on its way when the group was deleted, but its expenses and payments remain in each member's personal activity.
- **Account Deletion**: Removing a User for good. It is refused while the User has an open balance in any group or directly with another person, is part of a payment that is `PENDING` or `MARKED_PAID`, or owns a group. `user-service` asks `expense-service` first and deletes nothing unless it clearly agrees. API only; the app does not offer it. See ADR 0009.
- **Suggested Settlement Plan**: A read-only list of payments that would settle a Group, computed from the balances inside that one Group. What a member owes or is owed in another Group never changes it. Only the balances inside a Group are sure to add up to zero; add anything from outside and the plan leaves somebody's debt out. There is deliberately no debt simplification across Groups. See ADR 0006.
- **Account Simplification Opt-Out**: A user's account-level preference to be excluded from debt netting in **every** group they belong to. It is a **hard override**, not an inherited default: once set, it excludes the user even from groups configured before the opt-out existed, so a group's pre-existing configuration can never weaken consent the user already gave. Opting back in requires turning the account-level opt-out off and then using the per-group control. A group's **Effective Opt-Out Set** is the union of its own configured opt-outs with the account-level opt-outs of its current members; it is what the Debt Simplification Plan computes against, and it is reported whether or not netting is enabled for the group. See ADR 0003.
- **Debt Projection**: A read-only view of debts that preserves original pairwise debts involving Users in the **Effective Opt-Out Set** and simplifies only the remaining debts. Preserved debts are removed from the balances eligible for netting, so consent cannot be bypassed by transferring debts through an opted-out User. The Suggested Settlement Plan computed for a Group contains only eligible simplified debts; Group balances and counterparties also include the preserved debts, and the Group's Balances tab lists both together so that nobody's debt is missing from it. The balance with one person uses the same per-group figures, so the friends list and that person's own page always agree; payments outside a group are added on top as the direct balance.
- **Temp Friend**: A user who shares at least one group with the current user but is not in their friend list, and with whom the current user has a non-zero balance. They are "tracked" for the purpose of expense splitting and balance settlement, and appear on the global Friends page inside the **same unified connections list** as confirmed friends, not in a section of their own. They are visually distinguished by an orange avatar badge and card styling rather than by placement in a separate list. While a balance exists they cannot be hidden or removed from that list: the per-connection action menu (which carries "View Details" and "Remove Friend") is rendered only for confirmed friends, so a Temp Friend exposes only the friend-request controls — "Add Friend", or "Cancel Request" once an outgoing request exists. A Temp Friend is included only while `|balance| > 0.01` (`MONEY_TOLERANCE`), so once all mutual debts are cleared they drop off the list automatically. The Friends page filters are `ALL`, `YOU_OWE`, `OWED_TO_YOU`, and `SETTLED`; there is deliberately no `TEMPORARY` filter, so Temp Friends are selected by their balance rather than by a separate category.

## Architecture

Splitz is a microservices-based application.

- **user-service**: Manages user profiles, roles, and authentication.
- **expense-service**: Handles groups, expenses, categories, and settlements.
- **common-security**: Shared library for security configurations and utilities.
- **frontend-user**: React/TypeScript web application for end-users to manage expenses, groups, and friends.

`expense-service` keeps local user replicas from user events and fetches friendships from
`user-service` through `UserClient`. In the other direction, `user-service` asks `expense-service`
before it deletes an account. Suggested Settlement Plans are computed on demand as
in-memory values; they are never persisted.

## Environments

- **Dev**: Local development environment. Services run independently. Backend services use H2 in-memory databases for speed and zero-setup.
- **Integrated**: High-fidelity local environment using Docker Compose. Services run in containers. Uses a shared PostgreSQL instance with persistent volumes to simulate production behavior and support E2E testing.
- **Prod**: Production environment. Managed infrastructure with persistent PostgreSQL.
