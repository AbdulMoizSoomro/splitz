# ADR 0006: Debt Simplification Stays Within One Group

## Status
Accepted. Supersedes points 2 and 3 of the resolution of
[issue #65](https://github.com/AbdulMoizSoomro/splitz/issues/65), which added a cross-group scope.

## Context
Every group had a simplification scope. `INTRA_GROUP`, the default, netted the balances inside the
group. `CROSS_GROUP` first added up each member's balance over all the groups they belong to, and
netted those totals instead.

The second one produced wrong plans. Balances inside one group always add up to zero, because
whatever one member is owed, the others owe. Totals over several groups stop adding up to zero as
soon as one member also shares a group with someone who is not in this one. `DefaultDebtNettingEngine`
matches debtors with creditors until one side runs out, and drops whatever the other side has left.

An example: Alice paid 90 for the flat she shares with Bob and Charlie, so each of them owes her 30.
Bob also owes Dora 30 from a trip the other two were not on.

| | Inside the flat | Over all groups |
|---|---|---|
| Alice | +60 | +60 |
| Bob | −30 | −60 |
| Charlie | −30 | −30 |

The right plan for the flat is two payments: Bob pays Alice 30, and Charlie pays Alice 30. The
cross-group plan was one payment: Bob pays Alice 60. Charlie's debt was missing from it.

Following that plan made things worse. A payment belongs to one group or to none, so all 60 were
booked to the flat. Bob had then paid 30 too much, Charlie still owed 30, and the group listed no open
debts at all. Dora had not received anything.

## Decision
The cross-group scope is removed. A Suggested Settlement Plan is computed from the balances inside one
group and from nothing else. That leaves one way to simplify, so the setting is gone from the API and
the UI too.

### Clients that still send a scope
`PUT /groups/{groupId}/simplification-settings` ignores a `simplificationScope` in the request. A
browser tab opened before this change sends one with every click on the on/off switch, and rejecting
it would break that switch until the tab is reloaded. Responses no longer contain
`simplificationScope` (settings) or `scope` (plan).

### Stored settings
Migration `V23` moves every group from `CROSS_GROUP` to `INTRA_GROUP`. The `simplification_scope`
column stays, unmapped. Its default covers new rows, and a build from before this change can still
start against a migrated database, because `ddl-auto=validate` fails on a missing column but not on an
extra one. A later migration can drop the column once no such build is in use.

## Alternatives considered
1. **Net across groups correctly.** Totals only add up to zero over a closed set of people: everyone in
   the groups involved, everyone in *their* other groups, and so on. Each payment would have to be
   split over several groups, and the plan would show members what others owe in groups they are not
   in.
2. **Count only the groups whose members are all in this one.** Those totals do add up to zero, but a
   payment would still settle one group and leave the others open.
3. **Keep the scope and warn about it.** A note that the amounts can differ does not make a wrong
   payment safe to make.

## Consequences
- **A plan never drops a debt.** The only debts it leaves out are those of members who opted out, which
  is deliberate (ADR 0003). The group's balances still list them.
- **Groups that used the scope see different amounts after the upgrade.** Payments they already made
  from a cross-group plan need no correction. They count in the group they were booked to, so in the
  example the flat's plan becomes: Charlie pays Bob 30.
- **Two people can still settle several groups at once.** The friend page shows their combined balance
  and splits one payment over the groups they share. That is sound because it only involves the two of
  them: what one is owed, the other owes.
