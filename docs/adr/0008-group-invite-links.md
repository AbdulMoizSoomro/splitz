# ADR 0008: Invite Links Let People Join a Group by Themselves

## Status
Accepted

## Context
The only way into a group was to be added by someone who had found your username. Everyone had to
register, and then be looked up, before a group could start. Comparable apps such as Spliit and
Tricount get people in through a link.

A link changes who decides. Adding by username means a member picks one specific person. With a link,
whoever holds it lets themselves in, and a member sees every expense in the group, old ones included.
So the design has to settle who may hand out a link, how long it works, who can stop it, and what it
shows before someone joins.

## Decision

### A link works for seven days and for any number of people
Links are mostly posted in a group chat, so a single-use link would serve only the first person to
click. Seven days covers that use and limits how long a forwarded link can do harm. Whoever joins
becomes a `MEMBER`, never an `ADMIN`.

### A link is worth as much as its creator's own authority
Creating links, listing them and turning them off needs `@security.canManageMembers`. That is the
rule that already governs adding members: the owner, admins, and regular members while
`allowMembersToManageMembers` is on.

Accepting a link is the link's creator adding the visitor. `GroupInviteService` calls
`MembershipService.addMember` with the creator as the acting user, so membership keeps its single
owner (ADR 0002). The creator's authority is checked when the link is used, not only when it is made.
A link therefore stops working when:

- it expires
- someone who may add members turns off the group's links, which covers all of them at once
- its creator leaves the group or may no longer add members
- the group is deleted
- someone who may remove members removes another person from the group

The last rule exists because a removed person has usually seen the link and could walk back in with
it. Leaving by yourself turns nothing off.

Handing the group over (ADR 0002) turns nothing off either. The former owner stays an admin, so their
links go on working until they are demoted while only admins may add members, or leave. The new owner
can turn them off like anyone else who may add members.

A link is judged by its creator's authority at that moment, so it is not switched off for good when that
authority ends. If the creator gets it back within the seven days, by rejoining or because the owner lets
members add people again, the link works again. Turning links off and removing someone are permanent.

A platform admin who is not in the group can turn its links off but cannot create one. The link would
rest on a membership that does not exist.

### Only a hash of the token is stored
The token is 256 random bits, and the database keeps its SHA-256 hash. A leaked table or backup
contains no usable link. BCrypt would add nothing: it slows down guessing, which is hopeless here
anyway, and its salt would make it impossible to look an invite up by its token.

The price is that a link cannot be shown again later. Every "Copy invite link" makes a new link and
leaves earlier ones working. Replacing the earlier link would keep the list shorter, but it would
silently break a link that someone has already sent.

### Before joining, a link shows two names and nothing else
`GET /invites/{token}` is public and returns the group's name and the inviter's name. It returns no
amounts, expenses or members. Asking the visitor to sign in first would protect nothing, because
whoever holds the link can register and join. It would only leave them unsure what they are
registering for.

Opening a link changes nothing. Joining is a separate `POST` that needs an account and a click. A chat
app that fetches the page for a preview joins nobody, and no one ends up in a group by opening a page.

An unknown token returns 404. A link that no longer works returns 410 and does not say why. Someone
who is in the group already is sent to it, even by a link that no longer works, because people reopen
the old message to find the group.

### Nobody has to approve a newcomer
Letting an admin confirm each person would be stricter. It would also bring back the waiting that
links are meant to remove. Instead, the Members tab shows who joined, and whoever may remove members
can remove them, which turns off the link they came through as well.

### An account is required
Expenses, payments and the ledger all key on a user id, so a guest without an account would still need
one. Guests are a later step. The likely route is a user without credentials, created by the person who
adds them, who takes part in expenses like anyone else and whom the real person takes over by
registering through an invite link. That needs accounts without a password in `user-service` and rules
for acting on a guest's behalf, so it should be its own decision.

## Consequences
- **A forwarded link admits strangers** while it works, and they see the group's whole history.
- **The token is part of the page address** (`/join/:token`), so it reaches browser histories and
  server access logs. Expiry and turning links off limit what it is worth there.
- **Accepting locks the group row first**, with `GroupRepository.findByIdWithLock` (ADR 0002), and
  looks at the link and the members only afterwards. Creating a link and turning links off do the same.
  Group deletion, removals, role changes and settings changes already take that lock, so a join is
  either finished before them or refused after them. A double click adds the person once.
- **`user-service` is asked about a newcomer before that lock is taken.** Every expense and payment in the
  group waits for the lock, so a slow answer must not hold it. The answer is kept in the local replica,
  committed before the join begins.
- **The inviter's name comes from the local user replica.** A signed-out visitor has no token with
  which `user-service` could be asked. Creating a link makes sure the replica exists, and the page
  leaves the name out if it does not.
- **Expired and turned-off invites stay in the table.** Nothing deletes them yet.
