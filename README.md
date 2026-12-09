# GEMBA — Event Registration System API

A REST API for creating events, registering people for them, and reading
back who's registered. The CRUD part is the easy half of this assignment —
the half that actually took work is what happens when two requests land on
the same event's last open seat at the same instant, so that's where most
of the design effort went.

🇦🇿 **[Azərbaycan dilində README → README.az.md](README.az.md)**

**Stack:** Node.js 20 · TypeScript · Express 5 · PostgreSQL · Knex.js · Zod · Jest/Supertest · Swagger/OpenAPI

A few things worth knowing before you dig in. Every endpoint works both
under `/api/v1/events…` and as the plain `/events…` path the brief itself
uses (`POST /events`, `GET /events/{id}`, `POST /events/{id}/registrations`)
— use whichever you're already testing against. Registration accepts any
syntactically valid e-mail out of the box; there's an optional allowlist,
but it stays off unless you set `ENFORCE_EMAIL_ALLOWLIST=true`, so a plain
`curl` registering `test@gmail.com` against a fresh checkout just returns
`201`. And strictly speaking, only three of the endpoints below are
required by the brief — `POST /events`, `POST /events/{id}/registrations`,
`GET /events/{id}` — everything else here (listing, updates, deletes,
cancellation, the admin/session endpoints, the whole test panel) is extra
I built on top of that.

---

## Table of contents

- [Quick start](#quick-start)
- [Project structure](#project-structure)
- [Test panel](#test-panel)
- [API reference](#api-reference)
- [Design decisions & technical Q&A](#design-decisions--technical-qa)
- [Testing](#testing)
- [Error format](#error-format)

---

## Quick start

Takes a few minutes either way. You need Docker, or Node.js ≥ 20 plus a
PostgreSQL 14+ instance — not both.

```bash
git clone https://github.com/221AP221/gemba-event-registration-api.git
cd gemba-event-registration-api
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

`.env.example` ships with working local defaults, including a demo admin key
(`ADMIN_API_KEY=local-admin-key`). **Change it for anything other than local
use.**

### Option A — Docker (fastest, nothing else to install)

```bash
docker compose up --build
```

Starts Postgres and the API together, applies all migrations automatically
and serves everything on `http://localhost:3000`:

| URL | What |
|---|---|
| `http://localhost:3000/` | Landing page |
| `http://localhost:3000/app` | Interactive test panel |
| `http://localhost:3000/docs` | Swagger UI (OpenAPI) |
| `http://localhost:3000/health` | Health check |

The admin key is read from `.env` (`ADMIN_API_KEY`). Stop with `Ctrl+C`;
`docker compose down -v` also wipes the database volume.

### Option B — Local Node + local/remote Postgres

```bash
createdb gemba_dev          # once; or use any existing Postgres database
npm install
# edit DATABASE_URL in .env if Postgres isn't postgres:postgres@localhost:5432
npm run migrate             # creates the events / registrations / users tables
npm run dev                 # http://localhost:3000, hot reload
```

Production build:

```bash
npm run build
npm start
```

### First steps in the test panel

1. Open `http://localhost:3000/app`.
2. **Admin** tab → enter the value of `ADMIN_API_KEY` from your `.env`
   (`local-admin-key` with the shipped example) → create an event.
3. Log out, then use the **İstifadəçi (User)** tab with any e-mail address
   (e.g. `ali@example.com`) and register for the event.
4. *(Optional)* To try the registrant allowlist, set
   `ENFORCE_EMAIL_ALLOWLIST=true` in `.env`, restart, and use the admin
   **"İstifadəçilər"** button (see "Registrant allowlist" below). The
   migration pre-approves `*@example.com`.

### Running tests

Tests run against a **real** Postgres database (see [Testing](#testing) for
why), not mocks:

```bash
createdb gemba_test         # once, if it doesn't exist yet
npm run migrate:test
npm test
```

`.env.test` already points at `gemba_test` on `localhost:5432`.

### Troubleshooting

| Symptom | Fix |
|---|---|
| `ECONNREFUSED 127.0.0.1:5432` | Postgres isn't running, or `DATABASE_URL` is wrong |
| `relation "users" does not exist` / unexpected 500 on register | Migrations are missing — run `npm run migrate` |
| Admin login rejected | `ADMIN_API_KEY` is empty in `.env`, or the server wasn't restarted after editing it |
| Panel looks outdated | Hard-refresh (Ctrl+F5) |
| Port 3000 / 5432 already in use | Change `PORT` in `.env`, or the host port mapping in `docker-compose.yml` |

---

## Project structure

```
src/
  app.ts                 Express app wiring (middleware, routes, error handling)
  server.ts               Process entrypoint (listen, graceful shutdown)
  config/env.ts           Typed environment config
  db/knex.ts               Shared connection pool
  db/types.ts              DB row <-> API DTO mapping
  schemas/                 Zod request validation schemas
  middleware/              validate, errorHandler, rateLimiter
  routes/ controllers/ services/   Standard layered REST structure
  docs/openapi.yaml        Hand-written OpenAPI 3.0 spec (served at /docs)
migrations/                Knex migrations (schema + CHECK constraints)
tests/                     Jest + Supertest, incl. concurrency stress tests
```

Layering: **routes** (HTTP + validation wiring) → **controllers** (request/response
shaping) → **services** (business logic + transactions) → **knex** (SQL). Each
layer only knows about the one below it.

---

## Test panel

`GET /` serves a landing page. `GET /app` serves something more useful for
actually poking at the API: a small bundled test panel (`public/app.html`,
same origin, no setup needed) I built while developing this, mostly because
clicking through flows is faster than writing `curl` by hand every time.
It's a convenience, not part of the API contract.

It opens on a login screen, checked server-side rather than just trusted:
**İstifadəçi** logs in with an e-mail — the e-mail itself is the identity,
there's no password anywhere in this system — **Admin** logs in with the
`ADMIN_API_KEY` value, and there's a read-only guest option if you just
want to look around. Once in, the events board shows everything,
paginated 12 at a time, searchable across the full set, and clicking a
card opens a **Tədbir təfərrüatı** modal with the full details, capacity,
and participant list.

One rule holds everywhere a participant's row shows up: the real e-mail
and the cancel ("✕") button only appear to the admin or to that
participant looking at their own registration — nobody else sees them.
Cancelling always asks for confirmation first. A logged-in user gets a
**"Qeydiyyatlarım"** view listing everything they're registered for across
events, and the admin gets an **"İstifadəçilər"** button for managing the
optional allowlist.

![GEMBA test panel](docs/screenshot.png)

## API reference

Full interactive spec: `GET /docs` (Swagger UI) or `GET /openapi.json`
(raw spec). Summary:

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/events` | Create an event |
| GET | `/api/v1/events` | List events (paginated — `?page=&pageSize=`, default `pageSize=12`, newest-created first; `?upcomingOnly=true`; `?search=` matches title/location/description, case-insensitive; `?sort=createdAt_desc\|startsAt_asc\|startsAt_desc`) |
| GET | `/api/v1/events/:id` | Get one event |
| PATCH | `/api/v1/events/:id` | Update an event |
| DELETE | `/api/v1/events/:id` | Delete an event (cascades registrations) |
| GET | `/api/v1/events/:id/registrations` | List an event's registrations |
| POST | `/api/v1/events/:id/registrations` | Register a participant |
| DELETE | `/api/v1/events/:id/registrations/:registrationId` | Cancel a registration |
| GET | `/health`, `/health/ready` | Liveness / DB-readiness probes |
| GET | `/api/v1/admin/session` | Verify an `X-Admin-Key` (used by the panel's login screen — not one of the 3 required endpoints) |
| GET | `/api/v1/users/session` | Verify an `X-Participant-Email` is well-formed, or — in allowlist-enforcing mode — is allowlisted or has at least one registration (used by the panel's login screen — not one of the 3 required endpoints) |
| GET | `/api/v1/users/registrations` | List every registration for an `X-Participant-Email`, across all events (used by the panel's "Mənim qeydiyyatlarım" view — not one of the 3 required endpoints) |
| POST | `/api/v1/admin/users` | Add an email or `*@domain.tld` wildcard to the registrant allowlist (requires `X-Admin-Key` — see "Registrant allowlist") |
| GET | `/api/v1/admin/users` | List the registrant allowlist (requires `X-Admin-Key`) |

> **Field name aliases.** The task-brief naming (`name`/`date` on events,
> `name`/`email` on registrations) is accepted as an alias for this API's
> richer field names (`title`/`startsAt`, `participantName`/`participantEmail`)
> — use whichever convention your client prefers. `date` accepts either a
> full ISO 8601 datetime or a bare `YYYY-MM-DD` date. Responses always
> include both names for the same value, so either naming also works for
> reading the response back.

> Every path above is also available without the `/api/v1` prefix
> (e.g. `POST /events`, `GET /events/{id}`).

### Example: create an event

```bash
curl -X POST http://localhost:3000/api/v1/events \
  -H 'Content-Type: application/json' \
  -d '{
    "title": "Tech Meetup Baku",
    "description": "Monthly meetup for backend engineers",
    "location": "WeWork, Baku",
    "startsAt": "2027-03-15T17:00:00.000Z",
    "capacity": 100
  }'
```

Equivalently, using the task brief's own field names (`name`/`date` instead
of `title`/`startsAt` — both are accepted, see "Field name aliases" above):

```bash
curl -X POST http://localhost:3000/events \
  -H 'Content-Type: application/json' \
  -d '{"name": "Tech Meetup Baku", "date": "2027-03-15T17:00:00.000Z", "capacity": 100}'
```

```json
{
  "id": "422ff583-2b89-4e51-a576-4b561ded8b38",
  "title": "Tech Meetup Baku",
  "description": "Monthly meetup for backend engineers",
  "location": "WeWork, Baku",
  "startsAt": "2027-03-15T17:00:00.000Z",
  "capacity": 100,
  "registeredCount": 0,
  "remainingSpots": 100,
  "createdAt": "2026-12-07T18:49:32.647Z",
  "updatedAt": "2026-12-07T18:49:32.647Z"
}
```

### Example: get an event

```bash
curl http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38
```

```json
{
  "id": "422ff583-2b89-4e51-a576-4b561ded8b38",
  "title": "Tech Meetup Baku",
  "name": "Tech Meetup Baku",
  "description": "Monthly meetup for backend engineers",
  "location": "WeWork, Baku",
  "startsAt": "2027-03-15T17:00:00.000Z",
  "date": "2027-03-15T17:00:00.000Z",
  "capacity": 100,
  "registeredCount": 1,
  "remainingSpots": 99,
  "createdAt": "2026-12-07T18:49:32.647Z",
  "updatedAt": "2026-12-07T18:49:32.685Z"
}
```

Unknown id → `404 NOT_FOUND`; malformed id → `400 VALIDATION_ERROR`.

### Example: register a participant

```bash
curl -X POST http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations \
  -H 'Content-Type: application/json' \
  -d '{ "participantName": "Fuad Mammadov", "participantEmail": "fuad@example.com" }'
```

Or with the brief's `name`/`email` field names, on the unversioned path:

```bash
curl -X POST http://localhost:3000/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations \
  -H 'Content-Type: application/json' \
  -d '{"name": "Fuad Mammadov", "email": "fuad@example.com"}'
```

Success → `201`:

```json
{
  "id": "c1db99e4-1cbf-440c-8713-b7a958514143",
  "eventId": "422ff583-2b89-4e51-a576-4b561ded8b38",
  "participantName": "Fuad Mammadov",
  "participantEmail": "fuad@example.com",
  "createdAt": "2026-12-07T18:49:32.685Z",
  "cancellationToken": "e3c43e3c-778f-4c8a-838a-7a02ebcc8bd6"
}
```

If the event is full → `409 EVENT_FULL`. If the email already registered
for this event → `409 DUPLICATE_REGISTRATION`. If the event already
started → `409 EVENT_IN_PAST`. (Only if the optional allowlist is enabled —
`ENFORCE_EMAIL_ALLOWLIST=true` — an e-mail that isn't on it gets
`403 EMAIL_NOT_ALLOWED`; see "Registrant allowlist" below.)

**Save `cancellationToken`** — it's returned only once, right here, and is
required to cancel this registration later. See the next section.

### Example: cancel a registration

Using the saved token (works from the same browser that registered):

```bash
curl -X DELETE http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations/c1db99e4-1cbf-440c-8713-b7a958514143 \
  -H 'X-Cancellation-Token: e3c43e3c-778f-4c8a-838a-7a02ebcc8bd6'
```

Or "logging in" with just the email you registered with (works from any
device, no saved token needed):

```bash
curl -X DELETE http://localhost:3000/api/v1/events/422ff583-2b89-4e51-a576-4b561ded8b38/registrations/c1db99e4-1cbf-440c-8713-b7a958514143 \
  -H 'X-Participant-Email: fuad@example.com'
```

Success → `204 No Content`. Neither credential present/matching →
`403 FORBIDDEN`. See **"Ownership model for cancellation"** below for why
this exists, the third (organizer) option, and how email visibility in
the list endpoint is locked down the same way.

---

## Design decisions & technical Q&A

The brief is explicit that concurrent registration and performance under
load are what actually get graded here, so that's what this section digs
into — these are the "additional technical questions" it asked to have
answered in the README.

### How is overbooking prevented under concurrent registration?

`events` carries a `registered_count` column, kept in sync with the real
number of registration rows. Registering is a single SQL statement inside a
transaction:

```sql
UPDATE events
SET registered_count = registered_count + 1
WHERE id = $1 AND registered_count < capacity
RETURNING *;
```

Postgres takes a row-level write lock on the target event for the duration
of this statement. If two requests race for the same event, the second
one's `UPDATE` **blocks** until the first transaction commits or rolls
back — it then re-reads the now-current `registered_count` to re-evaluate
the `WHERE` clause. This means:

- Capacity can never be exceeded, no matter how many requests arrive at
  the same instant (verified in `tests/concurrency.test.ts` by firing 30
  simultaneous requests at a capacity-5 event and asserting exactly 5
  succeed).
- Only requests for the **same event** serialize against each other.
  Registrations for different events run fully in parallel — there's no
  global lock, so this scales with the number of distinct events, not with
  total traffic.
- No separate `SELECT ... FOR UPDATE` + `COUNT(*)` round trip is needed —
  one statement does the check-and-claim atomically, which is both simpler
  and keeps the lock held for less time (a single UPDATE vs. a
  select-then-maybe-insert sequence) than the classic pessimistic-locking
  pattern.

### How is a duplicate registration prevented?

A unique index on `(event_id, participant_email)` is the actual guarantee
— not application-level checking, which would itself be a race condition
(two requests could both pass a "does this email exist?" check before
either inserts). The registration INSERT is in the **same transaction** as
the capacity UPDATE above; if the INSERT violates the unique constraint,
the whole transaction rolls back, including the capacity increment — so a
rejected duplicate never consumes a spot. This is also covered by a
concurrency test: 15 simultaneous requests with the identical email
against the same event result in exactly one registration.

### What happens if two people try to take the last spot at the same time?

Exactly one of them gets it. Not "probably" — the design guarantees it.
Registration is one atomic conditional `UPDATE ... WHERE registered_count
< capacity` inside a transaction, so Postgres serializes the two requests
on the event's row lock rather than letting them both read stale state.
Walk through it with capacity 100, 99 already registered, and A and B
submitting at the same millisecond:

1. A and B each open their own transaction and send the same conditional
   `UPDATE` (above). Postgres lets one of them (say A) take the row lock.
2. A's `WHERE registered_count < capacity` is `99 < 100` → true. The counter
   becomes 100, A's registration `INSERT` succeeds, A commits → **`201`**.
3. B's `UPDATE` was blocked on the lock. Once A commits, Postgres
   re-evaluates B's `WHERE` against the new row: `100 < 100` → false. Zero
   rows are updated.
4. The service sees zero updated rows and answers **`409 EVENT_FULL`**;
   nothing is written for B.

Exactly one of them gets the spot, never both. The unsafe alternative —
`SELECT COUNT(*)` then `INSERT` — would let both read "99" and both insert
(101/100). Here check and claim are one atomic statement, and the
`CHECK (registered_count <= capacity)` database constraint is a second line
of defense. Verified by `tests/concurrency.test.ts` (30 simultaneous
requests, capacity 5 → exactly 5 succeed, 25 get `EVENT_FULL`; the counter,
the row count and the HTTP results all agree).

### What if 100,000 people register within one minute?

Correctness survives this just fine — the capacity check above doesn't
care how many requests show up. What doesn't survive is throughput, and
it's worth being honest about why before listing fixes.

The arithmetic: 100,000 requests over 60 seconds is roughly 1,700/s on
average, and almost certainly a much sharper spike the instant
registration opens. Every one of those lands on the **same event row**,
and that row is locked per transaction, so the writes queue up one after
another rather than running in parallel. If a single registration
transaction takes a few milliseconds, one row can probably clear a few
hundred registrations per second — which means draining the full burst
takes minutes, not the one minute people showed up expecting. I want to
flag that this is an estimate: the project has a concurrency correctness
test, not a 100k-scale load test, so I'd measure before trusting these
numbers in a real decision.

What actually breaks first isn't correctness — capacity never gets
exceeded and duplicates never get in. It's throughput and availability:

1. Requests queue on the row lock, each holding a database connection.
2. The connection pool (`connection_limit`) is exhausted; further requests
   wait in the pool, latency climbs, clients time out.
3. Timed-out clients retry, multiplying the load (retry storm), and because
   the pool is shared, unrelated endpoints (event list, etc.) slow down too.

**How I would address it, in order:**

1. **PgBouncer + right-sized pool + short timeouts** — protects the database
   and the rest of the API from the burst.
2. **Idempotency keys and a stricter per-client rate limit** — a client's
   retries stop counting as new load.
3. **Decouple "accept" from "commit"**: put a virtual waiting room and/or a
   queue in front (`202 Accepted` → workers insert registrations at the
   rate the row can sustain → client learns the outcome by polling/e-mail).
   This is the actual fix for a single hot row, because it removes the
   thousands of simultaneously blocked connections.
4. **If still not enough:** an atomic in-memory counter (Redis `DECR`) as a
   fast gatekeeper with the database as the source of truth, or splitting the
   capacity into several counter rows (sharded counters) so the burst spreads
   over multiple locks.

I wouldn't reach for Redis or sharding first. The current design has one
source of truth — Postgres — and that's genuinely easier to reason about;
both of those alternatives add consistency risk that's only worth taking
on once measurements actually show the simpler steps aren't enough. Also
worth noticing: when capacity equals demand (100,000 seats, 100,000
people), an "early reject when full" shortcut barely helps anyway — almost
every request is a legitimate success, so the cost really is just the
serialized writes themselves, not wasted rejections.

### Registrant allowlist

This one's optional and off by default — out of the box, any syntactically
valid e-mail can register, exactly as the brief describes. Set
`ENFORCE_EMAIL_ALLOWLIST=true` in `.env` and restart, and it switches to a
stricter mode where no e-mail can register for anything unless it's on the
allowlist first, full stop — that applies to every caller, including an
admin registering someone else. The check runs at the very top of
`RegistrationService.register`, before the capacity-claiming transaction
even starts, and a failure comes back as `403 EMAIL_NOT_ALLOWED`.

The allowlist lives in a dedicated `users` table (migration
`20260101000004_create_users_table.js`) managed via two admin-only
endpoints (they work in either mode):

- `POST /api/v1/admin/users` — add an entry. `email` is either a literal
  address (`"jane@acme.test"` — exactly that person) or a `"*@domain.tld"`
  wildcard (`"*@acme.test"` — anyone at that domain).
- `GET /api/v1/admin/users` — list the current allowlist.

Both require `X-Admin-Key`. Adding a duplicate entry returns
`409 DUPLICATE_USER`. The migration seeds one wildcard row,
`*@example.com`, so the bundled panel and `npm test` work in enforcing
mode without extra setup (`.env.test` enables enforcement so the allowlist
is covered by tests). The panel's admin **"İstifadəçilər"** button manages
entries without touching the API directly.

In enforcing mode `GET /api/v1/users/session` (panel login) accepts an
allowlisted e-mail or one with an existing registration; in the default mode
it accepts any well-formed e-mail.

### Ownership model for cancellation

The brief's three required endpoints don't mention authentication at all,
and a full user-account system (signup, login, sessions, password resets)
is a lot of surface area for an assignment that's scoped around
registration/capacity logic. But shipping `DELETE .../registrations/:id`
with **no check at all** has a real, obvious problem: anyone who can see or
guess a registration id can cancel a stranger's registration. That's not a
hypothetical — registration ids are returned in the public `GET
/events/:id/registrations` listing, so they're not even secret.

The fix doesn't need full auth, just **proof of ownership of this one
write**, so the design is a lightweight three-path check, enforced in
`RegistrationService.cancel` (`src/services/registration.service.ts`):

1. **Self-service, device-bound — `X-Cancellation-Token`.** Every
   registration gets a random UUID (`cancellation_token`, generated with
   `crypto.randomUUID()` and stored in the `registrations` table) returned
   **once**, in the `201` response body of `POST .../registrations`. To
   cancel, the caller presents that same value as the
   `X-Cancellation-Token` header. It's never returned again afterwards —
   not in `GET /events/:id`, not in the registrations list — so there's
   nothing to leak to other viewers of the same event. Comparison is
   constant-time (`crypto.timingSafeEqual`) so a cancellation attempt
   can't be used to brute-force a token one byte at a time via
   response-timing differences.
2. **Self-service, "login by email" — `X-Participant-Email`.** The token
   above only works from the browser that registered (it's saved in that
   browser's `localStorage`). To let someone manage their registration
   from *any* device with no saved state, the server also accepts the
   email they registered with, sent as `X-Participant-Email`, matched
   case-insensitively against the stored `participant_email`. This isn't
   a password — anyone who knows a participant's email could use this —
   but it's the same trust level as "the email you signed up with," which
   is the familiar mental model for a no-password registration flow, and
   it's no weaker than the fact that duplicate-registration checking
   already treats that email as the participant's identity.
3. **Organizer override — `X-Admin-Key`.** If the request instead presents
   `X-Admin-Key` matching the `ADMIN_API_KEY` environment variable, it can
   cancel **any** registration, regardless of token or email. This is the
   "I'm the organizer, let me cancel on someone's behalf" path.
   `ADMIN_API_KEY` is optional and unset by default — if you never set
   it, this path is simply never satisfiable. The comparison trims both
   sides before comparing, so a stray trailing space or `\r` from a
   `.env` file edited on Windows can't make an otherwise-correct key
   silently fail to match.

None of the three present/matching → `403 FORBIDDEN`. The same
`X-Admin-Key` / `X-Participant-Email` pair also gates **reading** emails:
`GET /events/:id/registrations` shows every registrant's **name** to
anyone (that's the brief's own "who's registered" requirement), but
redacts every `participantEmail`/`email` field to a fixed placeholder
unless the request is from an admin or is the registrant's own email
(`X-My-Email`, matched the same way) — so one attendee can't harvest
another attendee's email address just by opening the list. See
`maskEmailsUnlessAuthorized` in `src/controllers/event.controller.ts`.

The test panel (`public/app.html`) wraps this in an actual **login
screen** (see "Test panel" above) rather than exposing the headers
directly: logging in as a user stores the typed email and sends it as
`X-My-Email` on every list request (to unmask their own row) and as
`X-Participant-Email` on cancel (fallback when there's no saved token);
logging in as admin verifies the key against `GET /api/v1/admin/session`
first, then stores it and sends it as `X-Admin-Key` on both list and
cancel requests, unmasking every email and authorizing any cancellation.
The panel also auto-remembers each registration's token right after
creating it, so cancelling something you just registered through the
panel works with no extra step regardless of which role is logged in.

`GET /api/v1/admin/session` (`src/routes/admin.routes.ts`) is NOT one of
the assignment's three required endpoints — it exists purely so the login
screen can reject a wrong admin key immediately, with a clear message,
instead of accepting it and only failing later on the first cancel
attempt. It does no more than the check `isValidAdminKey` already performs
inline on every admin-gated request; it creates no session, token, or
cookie of its own.

To be clear about the limits here: there are no user accounts, no
passwords, no JWTs, no roles or sessions, and `POST /events` /
`PATCH /events/:id` stay completely unauthenticated — matching the brief,
which only describes the three registration-flow endpoints. A single
shared admin key isn't real multi-organizer authorization; it's one
secret, checked once, with no per-user audit trail. And e-mail-as-credential
is obviously not a password — it's just an identity claim at the same
trust level the rest of the system already places on that e-mail address.
A production system would replace all of this with real auth (next
section). For an assignment-scoped API, though, it closes the holes that
actually mattered — impersonating a stranger's cancellation, harvesting
other attendees' e-mails — without inventing requirements nobody asked for.

### Why a counter column instead of `COUNT(*)` on read?

`COUNT(*)` would require scanning the registrations table on every
capacity check, and still needs a `FOR UPDATE` lock on the event row to be
race-free — so it buys nothing over the counter approach while being
slower under load. The counter is kept consistent with the actual rows by
only ever changing both inside the same transaction (register: insert +
increment; cancel: delete + decrement), with `CHECK (registered_count <=
capacity)` and `CHECK (registered_count >= 0)` constraints as a last line
of defense against any future code path that forgets this invariant.

### What happens under high traffic / what are the bottlenecks?

- **Per-event hot spots:** a single very popular event with its capacity
  row being hit by thousands of concurrent requests will serialize those
  requests against each other (by design — that's what prevents
  overbooking). This is the one place that doesn't scale horizontally; it's
  inherent to "correctly enforce a shared limit," not specific to this
  implementation. For ordinary events this is fine; for a
  very large burst see "What if 100,000 people register within one minute?"
  below.
- **Connection pool sizing:** the Knex pool size is driven by
  `DATABASE_URL`'s `connection_limit` param (`src/db/knex.ts`). Under load,
  pool exhaustion — not the database itself — is usually the first
  bottleneck; this is deliberately exposed as config rather than hardcoded.
- **Indexes:** `events(starts_at)` for listing, `registrations(event_id)`
  and the unique `(event_id, participant_email)` index cover every query
  this API runs; there's no table scan on any hot path.
- **Rate limiting** (`express-rate-limit`) protects against a single
  client overwhelming the service, independent of the above.
- **Horizontal scaling:** the API is stateless (no in-memory session or
  cache), so it scales horizontally behind a load balancer with no code
  changes; Postgres itself would be the next thing to scale (read
  replicas for `GET` traffic, since all writes need the primary anyway).

### What would change for a larger production system?

- **Real auth/authorization** — cancellation now has a lightweight
  ownership check (see "Ownership model for cancellation" above), but
  `POST /events` / `PATCH /events/:id` / `DELETE /events/:id` are still
  wide open; a production system needs real accounts and roles
  (organizer vs. attendee) before those go further, replacing today's
  single shared `ADMIN_API_KEY` with per-user credentials and an audit
  trail.
- **Idempotency keys** on the registration endpoint, so a client's network
  retry can't be misread as a second concurrent request (functionally
  harmless today since duplicates are already rejected, but it would let
  the client distinguish "my retry hit the duplicate guard" from "someone
  else already has this spot").
- **Outbox pattern / events** if registration needs to trigger side
  effects (confirmation emails, analytics) — currently out of scope, and
  deliberately not bolted on synchronously, since a flaky email provider
  shouldn't be able to fail a registration.
- **Soft deletes** for events/registrations if an audit trail or
  "undo" matters; currently hard deletes, which is simpler and matches
  what the brief asked for.

### Why Knex instead of an ORM like Prisma/TypeORM?

Knex gives full control over the exact SQL in the one place
(`registration.service.ts`) where the precise statement shape is the whole
point — most ORMs' query builders can't express a single conditional
`UPDATE ... WHERE counter < other_column` without dropping into raw SQL
anyway, at which point the ORM is adding indirection without adding
safety. Elsewhere (plain CRUD) Knex's query builder keeps things just as
readable as an ORM would.

---

## Testing

If I had to point at one test that matters most here, it's
`tests/concurrency.test.ts`. It fires a batch of genuinely concurrent HTTP
requests — `Promise.all`, not a loop of awaits that just pretends to be
concurrent — at the same event, through the real Express app and a real
Postgres instance, then checks that three independent sources of truth
agree: the HTTP response codes, the actual row count in `registrations`,
and the `registered_count` counter. No mocks, no in-memory store. The risk
being tested is a database race condition, and a mock literally can't
reproduce one.

`events.test.ts` / `registrations.test.ts` cover CRUD, validation,
pagination, 404s, cascade deletes, case-insensitive duplicate-email
detection, and cancellation (which correctly frees a capacity slot).

```bash
npm test          # all tests, single worker (shared test DB)
npm run test:watch
```

---

## Error format

All errors share one shape:

```json
{ "error": { "code": "EVENT_FULL", "message": "This event has reached its registration capacity" } }
```

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Request body/query/params failed schema validation (see `error.details`) |
| `NOT_FOUND` | 404 | Event or registration doesn't exist |
| `FORBIDDEN` | 403 | On cancel: none of `X-Cancellation-Token`, `X-Participant-Email`, `X-Admin-Key` matched — see "Ownership model for cancellation" |
| `EMAIL_NOT_ALLOWED` | 403 | Only with `ENFORCE_EMAIL_ALLOWLIST=true`: `participantEmail` isn't on the registrant allowlist — see "Registrant allowlist" |
| `EVENT_FULL` | 409 | Event has reached capacity |
| `DUPLICATE_REGISTRATION` | 409 | This email already registered for this event |
| `DUPLICATE_USER` | 409 | That email/domain is already on the allowlist |
| `EVENT_IN_PAST` | 409 | Event's `startsAt` has already passed |
| `CAPACITY_BELOW_REGISTERED_COUNT` | 409 | `PATCH` tried to set `capacity` below the number already registered |
| `RATE_LIMITED` | 429 | Too many requests from this client |
| `INTERNAL_ERROR` | 500 | Unexpected server error (logged server-side, details hidden from client) |
