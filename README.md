# SPLITZ 💸

[![CI](https://github.com/AbdulMoizSoomro/splitz/actions/workflows/ci.yml/badge.svg)](https://github.com/AbdulMoizSoomro/splitz/actions/workflows/ci.yml)

A **Splitwise-like expense splitting application** for friends, roommates and groups — a Spring Boot
microservice backend with a React single-page frontend.

Splitz goes beyond recording who owes what. It computes a **Suggested Settlement Plan** by netting
mutual debts, so a group of four can settle in two transfers instead of six, and it gives users
explicit, enforced control over whether their debts are ever simplified at all.

---

## 📖 Documentation

| Document | Purpose |
|----------|---------|
| [`CONTEXT.md`](./CONTEXT.md) | Domain language and architecture — the source of truth for terminology |
| [`docs/adr/`](./docs/adr/) | Architecture Decision Records — why the design is what it is |

Read `CONTEXT.md` before changing behaviour. Terms like *Temp Friend*, *Settlement Allocation* and
*Effective Opt-Out Set* have precise meanings that the code depends on.

---

## 🚀 Features

### Identity & social graph
- Registration and JWT authentication (BCrypt hashing, stateless tokens held in an `HttpOnly`
  cookie that page scripts cannot read; see [ADR 0005](./docs/adr/0005-httponly-cookie-auth-and-csrf.md))
- Roles (`ADMIN`, `USER`) with method-level security
- User search by username, email or name, plus bulk lookup
- Friend requests: send, accept, reject, cancel; remove friend
- User profiles and activity history

### Groups & membership
- Group creation, update and deletion
- Membership lifecycle with role management (`OWNER` / `ADMIN` / `MEMBER`)
- **Invite links**: anyone with a group's link can join it for seven days, without being looked up by
  username first (see [ADR 0008](./docs/adr/0008-group-invite-links.md))
- Governance: only an `OWNER` can demote an `ADMIN`; `ADMIN`s hold peer-removal authority; the owner
  is untouchable, but can hand the group to another member
- **Settled Membership Invariant** — a user cannot leave while holding a non-zero balance or a pending
  settlement
- A group can only be deleted once it is settled

### Expenses
- Five split types: `EQUAL`, `EXACT`, `PERCENTAGE`, `SHARES`, `ADJUSTMENT`
- Currency-aware precision handling with remainder distribution
- Collaborative editing with an activity log capturing field-level diffs
- Categories and bulk fetch

### Payments & balances
- Two canonical payment types: **group** and **direct** (friend-to-friend)
- Full lifecycle: `PENDING` → `MARKED_PAID` → `COMPLETED`
- Automatic multi-group settlement allocation
- Ledger aggregation pushed down to the database
- Unified activity stream across groups and friendships

### Smart Debt Reduction
- **Greedy net-balance matching** (O(N log N)) guaranteeing at most N−1 transactions for N participants
- Read-only **Suggested Settlement Plan** — never mutates expenses or splits, so the audit trail stays intact
- Each group is simplified on its own: what members owe in other groups never changes its plan (see
  [ADR 0006](./docs/adr/0006-debt-simplification-stays-within-one-group.md))
- Group governance toggle (Admin/Owner)
- **Dual-level opt-out** — per group, and an account-level opt-out that acts as a hard override across
  every group (see [ADR 0003](./docs/adr/0003-account-level-simplification-opt-out.md))

---

## 🛠️ Technology Stack

### Backend

| Layer | Technology |
|-------|------------|
| Language | Java 21 |
| Framework | Spring Boot 3.2.12 |
| Security | Spring Security + JWT (jjwt), shared `common-security` library |
| Database | PostgreSQL (H2 for unit tests) |
| ORM | Spring Data JPA / Hibernate |
| Migrations | Flyway |
| Mapping | MapStruct |
| Messaging | RabbitMQ — transactional outbox for cross-service event delivery |
| Build | Maven |

### Frontend

| Layer | Technology |
|-------|------------|
| Framework | React 19 |
| Language | TypeScript 6 |
| Build | Vite 8 (routes code-split via `React.lazy`) |
| Styling | Tailwind CSS 4 + shadcn/ui (Base UI) |
| Server state | TanStack Query 5 |
| Client state | Zustand 5 |
| Routing | React Router 7 |
| Tests | Vitest 4 (unit) · Playwright 1.59 (end-to-end) |

---

## 📁 Project Structure

```
splitz/
├── pom.xml                        # Parent POM
├── user-service/                  # Identity, profiles, friendships, roles  (:8080)
├── expense-service/               # Groups, expenses, payments, balances, netting  (:8081)
├── common-security/               # Shared security library (authorizer, JWT, filters)
├── frontend-user/                 # React SPA
├── conductor/                     # Agent tooling and product guidelines
├── config/init-db/                # Database bootstrap for the integrated environment
├── docs/                          # ADRs, architecture analysis, diagrams
├── docker-compose.yml             # Integrated environment
├── docker-compose.prod.yml        # The production images, running together
├── docker-compose.ci.yml          # CI only: builds from cached Maven packages
└── CONTEXT.md                     # Domain language (source of truth)
```

### Services

| Service | Port | Responsibility |
|---------|------|----------------|
| `user-service` | 8080 | Users, authentication, roles, friendships |
| `expense-service` | 8081 | Groups, membership, expenses, payments, balances, debt simplification |

They are separate databases with separate schemas. Cross-service consistency is maintained by
publishing domain events through a transactional outbox to RabbitMQ. `expense-service` consumes user
events to maintain local profiles and fetches friendships directly from `user-service`.

---

## 🏃 Getting Started

### Prerequisites

- **Java 21**
- **Maven 3.8+**
- **Node.js 22**
- **Docker** + Docker Compose — required for the integrated environment and the end-to-end tests

### Option 1 — Integrated environment (recommended)

Brings up PostgreSQL, RabbitMQ, both services and the frontend. This is the only configuration the
end-to-end suite exercises, because the tests depend on genuine cross-service event delivery that H2
cannot provide.

```bash
git clone https://github.com/AbdulMoizSoomro/splitz.git
cd splitz

docker compose up -d --build
```

Subsequent starts need only `docker compose up -d`. The `demo-seed` initializer
waits for both APIs and applies a local demo data migration before the frontend starts.
It works with new or existing database volumes, resumes interrupted setup, and skips
a completed migration so restarting does not duplicate data or undo your edits.

| Demo login | Password | Connection |
|------------|----------|------------|
| `yourusername1` | `Password123!` | Owns **Splitz Demo**, confirmed friend of user 2 |
| `yourusername2` | `Password123!` | Confirmed friend of user 1 |
| `yourusername3` | `Password123!` | Temp Friend of user 1 while their shared debt remains |

All three belong to **three groups**. **Splitz Demo** has six expenses covering `EQUAL`, `EXACT`,
`PERCENTAGE`, `SHARES`, `ADJUSTMENT`, and cent rounding, with different payers and
categories. **Weekend Trip** has shared accommodation with simplification disabled.
**Settled Picnic** has lunch and two completed payments, leaving every member settled.
Payments include a completed group payment, a group payment awaiting
confirmation, and a direct payment awaiting confirmation. `PENDING` payments require
an administrator recording another person's payment; the demo accounts are ordinary
users. Simplification starts enabled, so you can try the group and account opt-outs.

Demo accounts are created through the registration API with hashed passwords and
normal replication events. Existing accounts must already accept the demo password;
the initializer never resets credentials. Completion is recorded in the demo group's
description (`Splitz Compose demo data v2: complete`); retain it to preserve the
migration's completion marker, even if you rename the group. This seed runs only in
Compose, not in the production application migrations.

To inspect startup or seed failures, run `docker compose logs demo-seed`. After fixing
the cause, run `docker compose up -d` again. You can explicitly rerun the initializer
with `docker compose run --rm demo-seed`; completed data is left unchanged.

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| User service | http://localhost:8080 |
| Expense service | http://localhost:8081 |
| RabbitMQ management | http://localhost:15672 (`guest` / `guest`) |

The Vite dev server proxies `/api/user` and `/api/expense` to the two backends, so the frontend needs
no CORS configuration.

```bash
docker compose down -v      # stop and discard the database volume
```

### Option 2 — Running services individually (H2)

Fast for backend work. Cross-service features that rely on replicated data will not function.

```bash
mvn -pl user-service spring-boot:run -Dspring-boot.run.profiles=dev
mvn -pl expense-service spring-boot:run -Dspring-boot.run.profiles=dev

cd frontend-user && npm ci && npm run dev
```

---

## 🧪 Testing

| Suite | Command | Count |
|-------|---------|-------|
| Backend (all modules) | `mvn verify` | 713 tests |
| Frontend unit | `cd frontend-user && npx vitest run` | 367 tests |
| End-to-end | `cd frontend-user && npx playwright test` | 67 tests |

```bash
# Backend, single module
mvn -pl expense-service test

# Backend with coverage
mvn verify
# reports land in */target/site/jacoco/

# Frontend, single file
cd frontend-user && npx vitest run src/features/balances

# End-to-end — use workers=1, matching CI
cd frontend-user && npx playwright test --workers=1
```

### ⚠️ A note on running the end-to-end suite

Run it with **`--workers=1`**. The default parallel mode is harsher than CI and produces a shifting
handful of failures — a different subset on each run — that all pass in isolation. This is resource
contention, not product behaviour: CI pins `workers: 1` with `retries: 2` for exactly this reason.

The suite requires the integrated Docker stack to be running.

### Continuous integration

Five jobs. `e2e` and `production-images` run at the same time as `test`:

| Job | Command | Purpose |
|-----|---------|---------|
| `lint` | `mvn validate` | Checkstyle + Spotless |
| `build` | `mvn package -DskipTests` | Compile all modules |
| `test` | `mvn verify` | Backend suite with JaCoCo coverage |
| `e2e` | Playwright | Full stack in Docker, then the end-to-end suite |
| `production-images` | Playwright | The same suite against the images a deployment would use |

---

## 🔑 API

Base URLs: `http://localhost:8080` (user) · `http://localhost:8081` (expense).

All endpoints except registration, login, logout and the preview of an invite link require
authentication. Login sets the JWT in the `HttpOnly` `splitz_token` cookie and returns no body.
Browsers send that cookie automatically. Other clients can read the token from the `Set-Cookie`
header and send it as `Authorization: Bearer <token>` instead.

Any `POST`, `PUT` or `DELETE` authenticated by the cookie must also send
`X-Requested-With: XMLHttpRequest`, or it is rejected with 403. This is the CSRF defence, together
with `SameSite=Strict` on the cookie. Requests authenticated by a bearer token are exempt. See
[ADR 0005](./docs/adr/0005-httponly-cookie-auth-and-csrf.md).

### Authentication & users — `user-service`

| Method | Endpoint | Auth |
|--------|----------|------|
| POST | `/authenticate` | Public; sets the `splitz_token` cookie, 401 on bad credentials |
| POST | `/logout` | Public; expires the `splitz_token` cookie |
| POST | `/users` | Public |
| GET | `/users/me` | Self |
| GET | `/users/{id}` | Authenticated |
| GET | `/users` · `/users/bulk` | Authenticated |
| GET | `/users/search?query=` | Authenticated |
| PUT · DELETE | `/users/{id}` | Owner / ADMIN |
| GET · POST | `/roles` · `/roles/id/{id}` · `/roles/search` | Varies |

### Friendships — `user-service`

| Method | Endpoint | Auth |
|--------|----------|------|
| GET · POST | `/users/{userId}/friends` | Authenticated |
| GET | `/users/{userId}/friends/requests` | Self |
| PUT | `/users/{userId}/friends/{id}/accept` · `/reject` | Recipient |
| DELETE | `/users/{userId}/friends/{friendId}` | Authenticated |

### Groups & membership — `expense-service`

| Method | Endpoint | Auth |
|--------|----------|------|
| GET · POST | `/groups` | Authenticated / ADMIN |
| GET · PUT · DELETE | `/groups/{groupId}` | Member / Admin |
| GET | `/groups/{groupId}/activity` | Member |
| POST | `/groups/{groupId}/members` · `/members/bulk` | Admin (per governance) |
| GET | `/groups/{groupId}/potential-members` | Member |
| PUT | `/groups/{groupId}/members/{userId}/role` | Owner / ADMIN |
| DELETE | `/groups/{groupId}/members/{userId}` | Self / Admin (members per governance) |
| PUT | `/groups/{groupId}/owner` | Owner |
| GET · POST · DELETE | `/groups/{groupId}/invites` | Admin (per governance) |
| GET | `/invites/{token}` | Public; the group's name and who invited, 410 once the link is dead |
| POST | `/invites/{token}/accept` | Authenticated |

### Expenses — `expense-service`

| Method | Endpoint | Auth |
|--------|----------|------|
| POST | `/groups/{groupId}/expenses` | Member |
| GET | `/groups/{groupId}/expenses` · `/groups/expenses/bulk` | Member |
| PUT · DELETE | `/expenses/{id}` | Per collaborative-editing policy |
| GET · PUT · DELETE | `/expenses/{id}` | Member |
| GET · POST · PUT · DELETE | `/categories` · `/categories/{id}` | Member / Admin |

### Payments & balances — `expense-service`

| Method | Endpoint | Auth |
|--------|----------|------|
| POST | `/settlements` · `/payments` | Authenticated |
| POST | `/groups/{groupId}/payments` | Group member |
| POST | `/payments/direct` | Authenticated |
| GET | `/settlements/{id}` · `/groups/{groupId}/settlements` · `/users/{a}/friendships/{b}/settlements` | Party to the payment |
| PUT | `/settlements/{id}` | Payer |
| PUT | `/settlements/{id}/mark-paid` · `/confirm` | Payer / payee |
| GET | `/groups/{id}/balances` · `/users/{id}/balances` | Member / self |
| GET | `/users/{userId}/balances/with/{friendId}` · `/users/{id}/counterparties` | Self |
| GET | `/activity` | Authenticated |

> `/payments` and `/settlements` are interchangeable aliases. Both are live; `/payments` is canonical.
>
> Every `POST` that records a payment accepts an optional `Idempotency-Key` header of 1 to 128
> characters. Repeating a request with the same key returns the original result instead of recording
> the payment again. Reusing a key with different details returns 409. See
> [ADR 0004](./docs/adr/0004-payment-request-idempotency.md).

### Debt simplification — `expense-service`

| Method | Endpoint | Auth |
|--------|----------|------|
| GET | `/groups/{groupId}/simplification-plan` | Group member |
| GET | `/groups/{groupId}/simplification-settings` | Group member |
| PUT | `/groups/{groupId}/simplification-settings` | Group **admin** |
| POST | `/groups/{groupId}/simplification-settings/opt-out` | Group member |
| GET | `/simplification-preferences/me` | Authenticated |
| POST | `/simplification-preferences/me/opt-out` | Authenticated |

The last two are deliberately scoped to the caller with **no group in the path and no admin gate**. An
account-level opt-out is a consent decision about one's own debts, so no role — not even a group owner
— can read or change another user's preference.

### Example

```bash
# Register
curl -X POST http://localhost:8080/users \
  -H "Content-Type: application/json" \
  -d '{"username":"john_doe","email":"john@example.com",
       "password":"securePassword123","firstName":"John","lastName":"Doe"}'

# Login. The token comes back only in the Set-Cookie header.
TOKEN=$(curl -s -o /dev/null -D - -X POST http://localhost:8080/authenticate \
  -H "Content-Type: application/json" \
  -d '{"username":"john_doe","password":"securePassword123"}' \
  | sed -n 's/^[Ss]et-[Cc]ookie: splitz_token=\([^;]*\).*/\1/p')

# Authenticated request
curl http://localhost:8080/users/me -H "Authorization: Bearer $TOKEN"
```

---

## ⚙️ Configuration

| Variable | Used by | Default |
|----------|---------|---------|
| `SPRING_PROFILES_ACTIVE` | Both services | `dev`; `prod` in the production images |
| `JWT_SECRET` | Both services | None in production; a published key in `dev` and `compose` |
| `POSTGRES_URL` | Both services | — |
| `POSTGRES_USER` · `POSTGRES_PASSWORD` | Both services | — |
| `SPRING_RABBITMQ_HOST` · `SPRING_RABBITMQ_PORT` | Both services | — |
| `SPRING_RABBITMQ_USERNAME` · `SPRING_RABBITMQ_PASSWORD` | Both services | `guest` |
| `CORS_ALLOWED_ORIGINS` | Both services | `http://localhost` |
| `AUTH_COOKIE_SECURE` | `user-service` | `true` (keep it; `false` only for a plain-HTTP origin whose browser refuses `Secure` cookies) |
| `VITE_USER_SERVICE_URL` · `VITE_EXPENSE_SERVICE_URL` | Frontend, at build time | `/api/user`, `/api/expense` |
| `USER_SERVICE_ADDR` · `EXPENSE_SERVICE_ADDR` | Production web image | `user-service:8080`, `expense-service:8081` |

See `docker-compose.yml` for the integrated values.

### Login signing key

`JWT_SECRET` signs every login token, and roles are read from the token, so whoever knows the key can
sign in as any user or administrator. Both services refuse to start when it is missing. They also
refuse the key published in this repository unless every active profile is `dev`, `test` or
`compose`. Those profiles are for local use and tests only: never deploy with them.

For a deployment, use `SPRING_PROFILES_ACTIVE=prod` and give both services the same Base64-encoded
key of at least 32 bytes, kept outside the repository. To generate one:

```bash
openssl rand -base64 64 | tr -d '\n'
```

Changing the key signs everyone out. Local development, the tests and Docker Compose need no setup.

### Running the production images

`docker-compose.prod.yml` builds and runs the images a deployment would use: packaged services and an
nginx web server that serves the built app and forwards `/api/user` and `/api/expense`. It starts
empty, without demo data, and stays apart from the development stack.

```bash
cp .env.example .env      # then fill in the secrets
docker compose -f docker-compose.prod.yml up -d --build
```

The app is then on http://localhost:8088. To put it on the internet, run a reverse proxy with HTTPS in
front of that port and set `PUBLIC_ORIGIN` to the address people use. Browsers do not keep the login
cookie over plain HTTP, except on `localhost`. The databases, the broker, and the services' health
details and API documentation stay on the private Docker network.

---

## 🏗️ Architecture

```
                    ┌──────────────────────────┐
                    │   frontend-user  :5173   │
                    │   React SPA (Vite)        │
                    └───────┬─────────┬────────┘
                    /api/user│         │/api/expense
                ┌───────────▼──┐   ┌──▼───────────────┐
                │ user-service │   │ expense-service  │
                │    :8080     │   │     :8081        │
                └───┬───────┬───┘   └───┬─────────┬────┘
                    │       │           │         │
          ┌─────────▼─┐  ┌──▼───────────▼──┐  ┌───▼─────────┐
          │ user_db   │  │   expense_db    │  │  RabbitMQ   │
          │(PostgreSQL)│  │  (PostgreSQL)   │──│ (outbox bus) │
          └───────────┘  └─────────────────┘  └─────────────┘
```

Each service owns its data exclusively. `user-service` publishes domain events through a transactional
outbox; `expense-service` consumes user events to maintain local user profiles. Friendship queries
read from `user-service` through the HTTP client.

---

## ⚠️ Known issues

- **Logout does not revoke a token.** JWTs are stateless. Logout deletes the cookie from the browser,
  but a token copied before logout stays valid until it expires (24 hours by default). See
  [ADR 0005](./docs/adr/0005-httponly-cookie-auth-and-csrf.md).

---

## 🤝 Contributing

1. Read `CONTEXT.md` and any relevant ADR first
2. Create a feature branch (`git checkout -b feature/<name>`)
3. Write tests for the behaviour you intend to add — backend and front-end
4. Make sure the full gate passes before pushing:
   ```bash
   mvn verify                                  # backend
   cd frontend-user && npx vitest run           # front-end unit
   cd frontend-user && npx playwright test --workers=1   # end-to-end
   ```
5. Push and open a pull request

Record any decision that changes the domain model or a service boundary as an ADR in `docs/adr/`.

---

## 📝 License

MIT — see [LICENSE](LICENSE).

---

## 📬 Contact

Maintained by **Abdul Moiz Soomro**
