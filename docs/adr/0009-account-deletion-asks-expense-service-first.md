# ADR 0009: Deleting an Account Asks expense-service First

## Status
Proposed

## Context
`DELETE /users/{id}` in `user-service` removed the account without looking at anything else. Debts and
group ownership live in `expense-service`, which only heard about it afterwards, through the
`USER_DELETED` event. Whoever owed the person money, or was owed money by them, was left with a balance
that could no longer be settled. A group they owned kept an owner who no longer existed, so no member
could hand it over.

## Decision

### Refuse, and say what to do first
An account cannot be deleted while the person:

- has an open balance in any group they are in, or a direct one with another person
- is part of a payment that is `PENDING` or `MARKED_PAID`
- owns a group

These are the rules that already govern leaving a group and deleting one (ADR 0002). Each group counts on
its own, so debts in two groups do not cancel out, and debts that a group keeps apart count even when they
add up to zero. Deleted groups do not count, because nothing in them can be settled any more.

The refusal is a 409 whose detail lists every obstacle at once. Ownership is not handed over automatically,
because only the owner may choose the next one. An admin deleting someone else's account is refused too: the
debt is just as real.

### Ask directly, and do not delete without an answer
`user-service` calls `GET /users/{id}/deletion-check` in `expense-service` with the caller's own token. The
rules stay where the money is. Only an explicit `"deletable": true` lets the deletion go ahead. A timeout, an
error status or an unreadable answer results in a 503, and the account stays.

Keeping a copy of balances in `user-service` would avoid the call, but a copy that lags behind would allow
exactly the deletions this is meant to stop.

## Consequences
- **Accounts cannot be deleted while `expense-service` is down.** Everything else in `user-service` still
  works.
- **The two services now call each other.** The check itself never calls back, so one request cannot wait on
  itself.
- **A small gap remains.** An expense recorded between the check and the deletion is not seen. Closing it
  would take a reservation that both services honour.
- **The person stays listed in settled groups they did not leave**, as before. Others can still add an expense
  for them there.
