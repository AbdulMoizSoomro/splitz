# ADR 0004: Payment Request Keys Commit with Their Results

## Status
Accepted

## Context
A Payment can commit even when its response never reaches the browser. Retrying the request then creates duplicate Payments. Checking amounts cannot distinguish a retry from a separate, legitimate payment of the same amount. An in-memory lock cannot coordinate separate service processes or survive restarts.

## Decision
All Payment creation routes accept an optional `Idempotency-Key`, containing 1 to 128 characters. Keys belong to the authenticated User, rather than the payer or payee. Legacy requests without a key keep their existing behavior.

`PaymentRecordingService` owns the key claim, request fingerprint, creation, and response replay in one database transaction. The unique `(actor_id, request_key)` constraint coordinates simultaneous requests. The first transaction stores every Payment and its response together. If it fails, its claim rolls back too. A waiting request then either replays the committed response or records the attempt after rollback.

The fingerprint covers route scope, parties, amount, Group scope, and ordered allocations. Decimal scale is normalized; null and empty allocation lists are equivalent. The `/payments` and `/settlements` aliases share a scope. Reusing a key with changed details returns HTTP 409 without creating Payments.

The stored response is a snapshot: replay returns the original result even if a Payment has since been confirmed. Keys currently have no expiry. Deleting a key would let a late retry create a duplicate, so retention must be an explicit future policy.

Payment forms retain failed attempts' keys and original payloads through rerenders and reuse them when the same details are submitted again. A successful attempt releases the browser's key; the next submission is a new attempt. Friendship forms identify an attempt by the user's inputs, so background balance changes cannot change its automatic allocation during retry. A refusal because the group is gone or someone is no longer in it also ends the attempt: the key is looked up before the group is checked, so nothing was saved, and the form can allocate the amount again from fresh balances. Browser state lasts for the mounted form. Requests from other clients must preserve their own keys across retries.

## Consequences
- Database storage grows with keyed recording attempts.
- A simultaneous retry may wait for the first transaction to finish.
- The database, rather than a process-local cache, owns duplicate protection.
- Saved response JSON must remain readable when response DTOs evolve.
- Requests without a key cannot be deduplicated safely.

PostgreSQL's [Read Committed behavior](https://www.postgresql.org/docs/16/transaction-iso.html) permits a conflicting insert to wait for another transaction, after which the next statement can read its committed result. Test H2 runs in [PostgreSQL compatibility mode](https://h2database.github.io/html/features.html), which supports `ON CONFLICT DO NOTHING` without a conflict target.
