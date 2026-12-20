# Changelog

All notable changes to Skeuo are documented here.

## v0.3.0 — Accounts and backend auth (2026-12-20)

### Added

- `apps/api`: Fastify 5 + TypeScript API with PostgreSQL, Drizzle ORM and Zod.
- Endpoints: `POST /api/auth/register`, `POST /api/auth/login`,
  `POST /api/auth/logout`, `GET /api/auth/me`, and `GET /api/health`.
- PostgreSQL schema and migration for `users`, `channels` and `sessions`,
  including normalized unique email/handle constraints and cascading ownership.
- Argon2id password hashing, SHA-256 session-token storage, expiring/revocable
  sessions, and HttpOnly/SameSite/Secure session cookies.
- Transactional registration that creates a user, their channel and a session
  together.
- Security controls: centralized error envelopes, Helmet headers, CORS allowlist,
  Origin/Referer checks for unsafe API methods, rate limits on auth endpoints,
  generic login errors, body limits, and redacted structured logs.
- Docker Compose PostgreSQL 16 service with a separate `skeuo_video_test`
  database, Drizzle migration scripts and root convenience scripts.
- Backend unit, integration, security and migration tests against PostgreSQL.
- Frontend API client and auth store integration while keeping existing local
  subscriptions, votes, comments, playlists, drafts and IndexedDB My Videos
  library intact.
- CI runs frontend and backend typecheck, tests (with PostgreSQL) and builds.

### Changed

- Sign-in and registration now use the Skeuo API and real server sessions. The
  legacy browser-local profile value is ignored and removed from persistence.
- `/channel/me` now resolves to the authenticated account's server-backed
  channel, and drafts/community features use its UUID.
- Mobile header truncates long signed-in display names and closes the account
  menu after navigation, with responsive auth checks at 320px and 390px.
- Version metadata, documentation, environment examples, privacy/about/terms
  copy and QA auth fixtures now reflect v0.3.0.

### Not changed

- Catalog metadata, subscriptions, votes, comments, playlists and upload drafts
  remain local to the browser. Imported videos still live only in IndexedDB.
- Uploads remain simulated; there is no public video hosting or transcoding.
- No production deployment, production migration or shared community data store.
