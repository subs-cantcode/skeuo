# Architecture

This document explains how Skeuo v0.3.0 is built, which decisions are
deliberate, and what later milestones will change.

## 1. Scope and honesty

Skeuo has two apps:

- `apps/video` — a React/Vite video library that is complete as a browsing
  experience and a local-first personal video library.
- `apps/api` — a Fastify/TypeScript API backed by PostgreSQL that provides real
  accounts, channels and server-side cookie sessions.

Since v0.3.0, registration, sign-in, sign-out and session restoration are real
server authentication. The catalog, channels directory, subscriptions, votes,
comments, playlists and simulated uploads are still local browser data and are
labelled as such. Imported files in **My Videos** are written to IndexedDB on
the device and never uploaded to the API. There is no public video hosting or
transcoding.

The UI states these boundaries on the sign-in page, subscriptions gate, upload
page, My Videos, Privacy, Terms, About and the homepage notice. Mocked catalog
data is labelled in `src/data/*.ts` and in this document.

## 2. Stack and why

| Choice | Rationale |
|--------|-----------|
| React 18 + TypeScript | The interface is a set of repeated modules (video cards, rails, forms). React models that cleanly and TypeScript keeps the data shapes honest. |
| React Router 6 | The era's sites were page-based and linkable. Routes and query strings preserve that: `?page=3`, `?sort=newest`, `?list=…`, `?tab=…`. |
| Vite | Minimal configuration, fast HMR, small static output, and a dev proxy for `/api`. |
| Hand-written CSS | The target is a 2009 stylesheet: fixed 970px width, 1px borders, system fonts. A utility framework or component library would fight the design and add weight for no benefit. |
| React context + localStorage | Enough for single-user local social data; account identity is restored from the API instead of trusted from storage. |
| Fastify + TypeScript | Small, fast HTTP framework with schema-free JSON handling, hooks for origin checks, and close integration with `light-my-request` for tests. |
| PostgreSQL + Drizzle ORM | Relational constraints for normalized identities, unique handles and foreign keys; Drizzle gives a typed schema and SQL migrations. |
| Argon2id (`argon2`) | Memory-hard password hashing at the OWASP baseline. |
| Zod | Server-side request validation with structured field errors. |
| Vitest + Testing Library | Pure logic is tested directly; navigation is tested through the real router; backend routes are tested with `app.inject` against real PostgreSQL. |

## 3. Code map

```
apps/video/
index.html
src/
  main.tsx                 React root, router, store provider
  App.tsx                  Route table (exported for tests)
  types.ts                 Domain types + the 15 era categories
  styles/retro.css         Design tokens and all component styles
  components/
    Layout.tsx             Skip link, header, nav, main, footer, toasts
    Header.tsx             Wordmark, search, session-aware account menu
    NavBar.tsx             Primary navigation + upload
    Footer.tsx             Era-style link columns and disclaimer
    VideoCard.tsx          grid / row / compact / feature variants
    Thumbnail.tsx          Generated artwork, duration chip, Local badge
    Pagination.tsx         Numbered paging driven by the query string
    SortTabs.tsx           Tab strip above a listing
    SidebarBox.tsx         Bordered module with gray header strip
    SubscribeButton.tsx    Auth-aware subscribe toggle (local subscriptions)
    SignInPrompt.tsx       Sign-in wall for signed-out actions
    Avatar.tsx             Square initials avatar
    EmptyState.tsx         Reusable empty-state block
    ToastRegion.tsx        Polite live region for local actions
  pages/
    HomePage.tsx           Watching Now, Featured, Recent, rails
    SearchPage.tsx         Results + refinements
    BrowsePage.tsx         /videos (category index and browsing)
    CategoryPage.tsx       /videos/:category with sort tabs
    WatchPage.tsx          Player, byline, actions, description,
                           playlist adder, comments, related rail
    ChannelPage.tsx        Channel header, stats, four tabs
    ChannelsPage.tsx       Channel index
    SubscriptionsPage.tsx  Chronological feed grouped by day
    PlaylistsPage.tsx      Create/rename/delete/reorder/play all
    UploadPage.tsx         Local upload, validation, simulated pipeline
    MyVideosPage.tsx       Local library: import, play, edit, delete
    SignInPage.tsx         Real sign-in / registration against the API
    NotFoundPage.tsx       404
  lib/
    api.ts                 Cookie-based fetch client for /api/auth/*
    channel.ts             Name / tint fallbacks for a missing channel
    format.ts              Counts, dates, durations, relative time, plurals
    pagination.ts          Clamp-and-slice, page tokens, page parsing
    search.ts              Transparent scoring + sorting + pagination
    sort.ts                Newest / oldest / most-viewed comparators
    related.ts             Related / more-from selection
    stats.ts               Deterministic vote counts, day grouping
    thumbnails.ts          Deterministic SVG data URIs
    validate.ts            Upload rules shared with the UI copy
    library.ts             IndexedDB library, media probing, poster capture
    usePageTitle.ts        Per-route document titles
  data/
    channels.ts            Seven fictional channels
    videos.ts              24 fictional videos + sample media URLs
    comments.ts            Ten seeded comments
  store/
    AppStore.tsx           Context state, auth restoration, local mutations
    persistence.ts         Guarded localStorage access
    useLibrary.ts          Library state, import pipeline, object URLs
  test/
    setup.ts               jest-dom + jsdom shims
    mockApi.ts             Shared fetch/session mocks for Vitest

apps/api/
src/
  server.ts                Loads env, starts Fastify, graceful shutdown
  app.ts                   Plugin registration, hooks, health, error handler
  config/env.ts            dotenv root loading + Zod env validation
  db/
    schema.ts              users, channels, sessions + constraints
    client.ts              pg Pool + Drizzle wrapper with ping/close
    migrate.ts             Drizzle migrator helper
    migrate-cli.ts         npm run db:migrate entry
  lib/
    errors.ts              AppError + error envelope helpers
    password.ts            Argon2id hash/verify + dummy verification
    session.ts             Random token, SHA-256 hash, cookie options
  auth/routes.ts           Register, login, logout, me
  drizzle/                 Generated SQL migration + Drizzle metadata
  test/                    Env, crypto, auth, security, migration tests
```

Top-level `docker-compose.yml` runs PostgreSQL 16, mounts
`apps/api/db/init/01-create-test-db.sql` to create the test database on first
volume initialization, and exposes port 5432. Environment values come from a
gitignored root `.env`; `.env.example` is the template.

## 4. Frontend state model

```
profile        from GET /api/auth/me           server identity
authStatus     loading | authenticated | anonymous
ownChannel     mapped from API channel         server channel UUID
subscriptions  string[]                        channel ids (local)
votes          Record<videoId, up|down>        one vote per video (local)
comments       Comment[]                       locally added (local)
playlists      Playlist[]                      ordered video id lists (local)
drafts         Video[]                         local uploads (local)
toasts         transient UI feedback           not persisted
```

Only the local fields are written to `localStorage` under
`skeuo.video.state.v1`. A legacy `profile` field in older stored state is
ignored and the next write drops it. Auth state is never persisted to
`localStorage`: on load the store calls `GET /api/auth/me` with
`credentials: 'include'`, treats 401/network errors as signed out, and exposes
loading, signed-in and anonymous states. Registration/login responses update
the in-memory auth session; logout calls the API and clears it.

The API channel is mapped into the existing `Channel` shape with its PostgreSQL
UUID as the channel id. `/channel/me` resolves through the store's own channel;
draft uploads and local comments use that real channel id / handle. Legacy
local `'me'` references remain accepted as an alias when reading drafts.

Writes are guarded: if storage is unavailable (private mode, quota), the app
keeps working in memory.

Imported videos are **not** part of that JSON. `lib/library.ts` keeps them in
IndexedDB (`skeuo.video.library`): metadata in a `videos` store, the file and
poster blobs in a `media` store, so editing a title never rewrites video bytes.
`useLibrary` turns each record into a `Video` with object URLs and merges it into
the same list the rest of the app reads, which is why cards, search and the watch
page need no parallel code path. Object URLs are revoked on delete and on
unmount; the bytes stay on disk and are re-exposed on the next load.

Derived values are computed on read rather than stored: seeded comments are
merged with local ones, drafts are prepended to the catalog, channels include
the authenticated account's own channel, and vote counts come from a stable hash
of the video id plus the visitor's own vote.

Two consequences worth stating:

- **Object URLs do not survive a reload.** A saved draft keeps its metadata but
  loses its `blob:` source; the watch page explains this instead of showing a
  broken player. `readState` strips stale blob URLs on load.
- **Seeded comments are constants.** Marking them as spam is refused with a
  toast rather than pretending to persist a change.

## 5. Backend data model

PostgreSQL tables from `apps/api/drizzle/0000_last_arclight.sql`:

| Table | Key columns | Constraints |
|-------|-------------|-------------|
| `users` | `id uuid`, `email varchar(254)`, `handle varchar(20)`, `display_name varchar(60)`, `password_hash text`, timestamps | unique `email`, unique `handle`; check both stored lowercase |
| `channels` | `id uuid`, `owner_id uuid`, `name`, `handle`, `bio`, timestamps | unique `owner_id` (one channel per user) and unique `handle`; lowercase handle check; `owner_id` FK → `users.id` `ON DELETE CASCADE` |
| `sessions` | `id uuid`, `user_id uuid`, `token_hash varchar(64)`, `expires_at`, `revoked_at`, `created_at` | unique `token_hash`; `user_id` FK → `users.id` `ON DELETE CASCADE`; indexes on `user_id` and `expires_at` |

Email is trimmed and lowercased, handles are trimmed, stripped of a leading `@`
and lowercased before validation/storage. Registration runs user insert, channel
insert and session insert inside one transaction; a duplicate email or handle
rolls the whole transaction back and maps the `23505` constraint error to a 409
field error. Login returns the same generic `Invalid email or password.` for an
unknown email and a wrong password, and verifies against a throwaway hash when
the account is missing to reduce timing differences.

## 6. Auth and security flow

1. `POST /api/auth/register` validates input, hashes the password with Argon2id,
   creates user + channel + session in one transaction, sets the session cookie
   and returns `{ user, channel }` with status 201.
2. `POST /api/auth/login` normalizes email, verifies the hash, creates a new
   session row and sets the cookie; returns `{ user, channel }`.
3. Session tokens are 32 random bytes (base64url). Only their SHA-256 hex digest
   is stored in `sessions.token_hash`.
4. The `skeuo_session` cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`,
   `Max-Age` from `SESSION_TTL_HOURS` (default 168h), and `Secure` in production
   (production refuses to start with `COOKIE_SECURE=false`).
5. `GET /api/auth/me` looks up an unrevoked, unexpired session by token hash and
   joins user + channel. Missing, invalid or expired cookies return 401 and clear
   the cookie.
6. `POST /api/auth/logout` revokes the matching session row (`revoked_at = now()`)
   and clears the cookie. Calling it again is idempotent.
7. Unsafe `/api` methods (`POST`, `PUT`, `PATCH`, `DELETE`) require an `Origin`
   or `Referer` origin in `CORS_ORIGINS`; missing or untrusted origins get 403.
8. CORS reflects only exact allowed origins with `Access-Control-Allow-Credentials`;
   unlisted origins receive no CORS allowance.
9. Helmet sets security headers. The body limit is 16 KiB. Fastify rate limiting
   applies a global per-IP limit (`RATE_LIMIT_MAX`, default 120/min) and separate
   10/min limits on register and login (`AUTH_RATE_LIMIT_MAX`).
10. Structured request logs redact `cookie`, `authorization`, `set-cookie`,
    `password`, `passwordHash` and `token` fields. Request bodies (which contain
    emailed passwords) are not logged. Error responses use one envelope:
    `{ "error": { "code", "message", "fields?" } }`.

`GET /api/health` runs `SELECT 1` and returns `{ status: "ok", database: "ok" }`
with 200, or 503 when PostgreSQL is unreachable.

## 7. Search and related videos

Search is intentionally explainable. `lib/search.ts` scores each video by
counting query terms in, in descending weight: exact title, title, channel name,
tags, category, description; ties break on view count. Sorts are applied after
filtering, then pagination. No history, profile or popularity decay is involved.

Related videos use fixed rules: same channel (+8), same category (+4), shared
tags (up to +4), then view count. The rail states that it is not based on what
you watched.

Subscriptions are a filter plus a date sort. There is no ranking step to disable,
because none exists.

## 8. Routing and URL state

| Route | Page |
|-------|------|
| `/` | Homepage (`?page=`) |
| `/results` | Search (`?q=&sort=&category=&page=`) |
| `/videos` | Browse (category index + recent) |
| `/categories`, `/categories/*` | Replace-history redirects to the corresponding `/videos` URL, preserving query and fragment |
| `/videos/:category` | Category listing (`?sort=&page=`) |
| `/watch/:id` | Watch page (`?list=` for a playlist queue) |
| `/channel/:id` | Channel (`?tab=`) |
| `/channels` | Channel index |
| `/subscriptions` | Chronological feed |
| `/playlists` | Playlist management (`?list=`, `?add=`) |
| `/upload` | Upload (simulated) |
| `/my-videos` | Personal library (import, edit, delete) |
| `/signin` | Sign in / register (`?next=`, `?mode=register`) |
| `/about` | Project, demonstration catalog and local-library overview |
| `/privacy` | Server account, browser storage, deletion and external request disclosures |
| `/terms` | Preview use, media rights and software license summary |
| `*` | Not found |

Every list keeps its state in the URL, so results are shareable and browser
back/forward work. Pagination clamps out-of-range pages instead of showing an
empty screen.

## 9. Accessibility decisions

- Semantic landmarks with one `h1` per page and a skip link.
- Visible `:focus-visible` outlines using a dedicated focus token.
- All controls are native elements: buttons, links, inputs, `details`/`summary`.
  No custom dropdowns, no focus traps.
- Decorative thumbnails use empty alt text; the surrounding link carries the
  video title as its accessible name.
- Vote buttons expose `aria-pressed`; the active pagination cell carries
  `aria-current="page"`.
- Progress uses `role="progressbar"` with live values; toasts use a polite live
  region.
- Auth loading states expose `role="status"` and form errors `role="alert"`.
- Direction findings such as 11px muted metadata are kept at AA contrast, and
  `prefers-reduced-motion` disables transitions.

## 10. Deliberate trade-offs

- **No CSS modules or Tailwind.** One stylesheet with tokens is easier to audit
  against the design reference and mirrors the era's approach.
- **No client state library.** One context with a handful of setters is enough;
  auth adds one fetch-on-load effect, not a query cache.
- **No tokens in JavaScript storage.** Sessions are cookie-only; the frontend
  never reads or stores session tokens.
- **Local-first social features.** Moving subscriptions, votes, comments,
  playlists and videos into PostgreSQL requires server-side authorization for
  every mutation and a shared catalog model; v0.3.0 keeps them local and labelled
  honestly instead of pretending they sync.
- **Simulated upload.** A real upload needs streaming, FFmpeg transcoding and
  storage; the page says exactly what is simulated.
- **Single-session-per-login rows.** Login creates a new session row rather than
  replacing existing ones, so signing in on another browser does not log out the
  first. Logout revokes the current cookie's session.
- **No rotation yet.** Sessions have fixed expiry and explicit revocation; rolling
  token rotation can be added with a separate migration without changing routes.

## 11. Roadmap

### v0.2.0 — personal video library (done)

- Import local files into IndexedDB, capture a poster frame with canvas in the
  browser, edit title/description, delete with confirmation. No server, no
  account, no network request carrying file bytes.
- Files are private to the browser profile and labelled **Local — Only you** on
  the thumbnail, the card, the watch page and in search results.
- 200 MB per file; quota is the browser's for this origin.
- **Backup and export is deliberately deferred.** It needs a container decision
  (one archive vs. loose files) and an import path that validates a manifest
  before writing anything.

### v0.3.0 — accounts and sessions (done)

- Fastify + TypeScript API, PostgreSQL + Drizzle, migrations and Docker Compose
  development database.
- Register/login/logout/me/health endpoints, Argon2id passwords, hashed session
  tokens, expiring/revocable sessions, HttpOnly/SameSite/Secure cookies.
- Centralized errors, CORS and origin checks, Helmet headers, rate limits,
  redacted structured logs, body-size limits.
- Frontend sign-in/registration UI and store integration; `/channel/me` uses the
  server channel; QA auth fixtures and responsive suites updated.

### Milestone 2 (remaining) — shared data

- Move channels catalogue, videos, subscriptions, comments, votes, playlists and
  playlist items into PostgreSQL with server-side authorization for every
  mutation and pagination in SQL.
- Add account/profile management (display name, bio, handle changes) and
  cross-device sync for local social data.
- Consider session rotation/cleanup jobs and account recovery once mail delivery
  exists.

### Milestone 3 — uploads and playback

- Multipart upload to local disk in development, S3-compatible storage in
  production.
- FFmpeg probe/transcode to H.264/AAC MP4 plus a WebM derivative; HLS for long
  videos.
- Thumbnail extraction at several timestamps; poster selection.
- Job states (`uploaded → validating → transcode → ready/failed`) surfaced in
  the UI; uploaded files are private until `ready`.
- Range requests and CDN-friendly cache headers.

### Milestone 4 — deployment readiness

- Production secrets management, TLS termination and proxy trust configuration.
- Upload quotas, MIME sniffing and file signature checks.
- Moderation queue, copyright/takedown workflow, audit logging.
- Backups, monitoring, dependency scanning and a staging environment.

## 12. Research process

Historical observations were taken from dated Internet Archive captures of
public pages, read at normal page level. The REA skill is installed in
`.agents/skills/reverse-engineer-anything`; it targets shipped artifacts and
live runtime observation, neither of which exists for a 2009 website whose
servers are gone. Its MCP server was not registered in this environment and its
CLI requires a newer Node.js than the host provides, so no REA analysis was
run. Nothing in this repository comes from YouTube source code, private
endpoints or copied assets. See `docs/historical-research.md` for the source
list and the Observed / Inferred / Decided tagging used throughout.
