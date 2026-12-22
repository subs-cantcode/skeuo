# Skeuo

**The internet, like it used to feel.**

![Skeuo Video — just videos. Like the old days.](apps/video/public/branding/skeuo_video_wordmark.png)

Skeuo is an independent open-source project that recreates the simplicity and
nostalgic experience of older applications. The goal is not retro decoration for
its own sake. The goal is to recover the parts of older software that felt
quiet, direct, and respectful of attention.

The project is organized as a small monorepo. Each app lives under `apps/`:

- [Skeuo Video](apps/video/) — a video library inspired by YouTube between 2008
  and 2010, served by the React/Vite frontend.
- [Skeuo API](apps/api/) — a Fastify + PostgreSQL backend for real accounts,
  channels and cookie sessions.

## Skeuo philosophy

- Dense, information-first pages, not hero imagery or empty branding space.
- Gray chrome, white content, thin borders, and classic blue links.
- Compact thumbnails, numbered pagination, and pages that end.
- No engagement machinery whose only purpose is to lengthen sessions.
- No recommendation feeds, no infinite scroll, no autoplaying suggestions, no
  watch-time ranking.
- No ads, sponsorship, monetization, or premium tiers.
- Original branding and assets only. No logos, screenshots, trademarks, or
  proprietary code from other platforms.

This is a design and product stance, not a claim about any other company's
history. Where we describe older behavior, we label it Observed, Inferred, or
Decided in the app's docs.

## Skeuo Video

**Just videos. Like the old days.**

Skeuo Video is the first Skeuo application. As of **v0.3.0** it has real
server-backed accounts and channels. Sign-in uses secure server-side sessions in
an HttpOnly cookie; passwords are hashed with Argon2id. The catalog, subscriptions,
votes, comments, playlists, drafts and the IndexedDB **My Videos** library remain
local to the browser and are labelled as such. There is still no public video
hosting or real upload pipeline.

### What works today

- **Accounts and sessions** — register, sign in, sign out, restore a session
  with `GET /api/auth/me`, and view your own server-backed channel at
  `/channel/me`. Email and handle are unique after normalization; registration
  creates the user, channel and session transactionally.
- **Homepage** — a "Videos Being Watched Now" strip, featured videos, a
  paginated "Recently Uploaded" grid, most popular by category, and subscription
  updates.
- **Search** — title, description, channel, category, and tag matching with
  relevance, newest, oldest, and most-viewed sorting, plus a category filter and
  numbered pagination. Every refinement is in the URL.
- **Watch page** — HTML5 playback, title, byline, subscribe, likes/dislikes,
  share panel, description with category and tags, add-to-playlist, comments
  with sort, mark-as-spam, and delete, and related videos chosen by
  channel/category/tags.
- **Channels** — themed header, avatar, bio, stats, subscribe toggle, and
  Videos / Playlists / Subscribers / About tabs.
- **Channels index**, **Subscriptions** feed, **Browse** and **Category** pages,
  **Playlists**, **Upload**, **Sign in**, and **Not found** pages.
- **My Videos** — a local-first library at `/my-videos`: import your own video
  files, play them, edit titles and descriptions, and delete them. Files live in
  IndexedDB in this browser only and are marked **Local — Only you**.
- **Local library data** — subscriptions, votes, comments, playlists, drafts and
  imported videos are stored in this browser (`localStorage` / IndexedDB).
  Signing out does not upload or erase them; another device will not see them.

### Server-side versus local data

| Data | Where it lives | Shared? |
|------|----------------|---------|
| Account, normalized email, Argon2id password hash | PostgreSQL (`users`) | Yes, private to the API |
| Channel name, handle, bio | PostgreSQL (`channels`) | Yes |
| Session | PostgreSQL (`sessions`, SHA-256 token hash) + HttpOnly cookie | Yes, tied to one browser |
| Subscriptions, votes, comments, playlists, upload drafts | Browser `localStorage` | No |
| Imported videos and posters | Browser IndexedDB | No |

### Security summary

- Argon2id password hashes (OWASP baseline settings: 19 MiB, two passes).
- Random 256-bit session tokens; only their SHA-256 hashes are stored. Sessions
  expire and are revoked on sign-out.
- Cookies are `HttpOnly`, `Path=/`, and forced `Secure` in production.
  `COOKIE_SAME_SITE` defaults to `Lax` for the same-origin Vercel proxy; `None`
  is available for a deliberately cross-site API and requires `Secure`.
- Zod validation on every request body, generic login errors, and timing-resistant
  handling for unknown emails.
- Origin/Referer allowlist checks on unsafe `/api` methods plus a CORS allowlist
  with exact origins and credentials.
- Security headers via Helmet, structured JSON logs with credential redaction,
  request-size limits, and rate limits on registration and login.
- No password hashes, raw session tokens or cookies are ever returned to the
  frontend; auth state is never stored in `localStorage`.

### Deliberately absent

Shorts-style vertical feeds, livestreaming, AI assistants or summaries,
AI/engagement recommendations, advertising or sponsorship, monetization,
premium tiers, infinite scrolling, autoplaying recommendation feeds, and
watch-time analytics.

### Status

v0.3.0 adds the account backend and integrates it with the existing frontend.
The catalog, community features and local video library remain honest local
features. See [apps/video/docs/architecture.md](apps/video/docs/architecture.md)
and [CHANGELOG.md](CHANGELOG.md).

## Quick start

Requirements: Node.js 24+, npm, and Docker (for local PostgreSQL).

```bash
npm install
cp .env.example .env          # local-only settings; never commit .env
npm run db:up                 # PostgreSQL 16 + local test database
npm run db:migrate            # apply Drizzle migrations to the dev database
npm run db:test:migrate       # optional: apply migrations to the test database
npm run dev                   # API :3001 + web app :5173
```

Open <http://localhost:5173> for the app and <http://localhost:3001/api/health>
for the API health check. Vite proxies `/api` to the API in development.

You can also run the apps separately:

```bash
npm run dev:api               # Fastify on http://localhost:3001
npm run dev:web               # Vite on http://localhost:5173
npm run db:down               # stop PostgreSQL
```

## Tests and builds

```bash
npm run typecheck             # frontend + backend TypeScript
npm test                      # frontend Vitest + API integration tests
npm run build                 # frontend bundle + API TypeScript build
npm run test:responsive       # Playwright layout/accessibility suites
```

The Playwright suite runs against Chromium, Firefox, and WebKit after the
browsers are installed with `npx playwright install chromium firefox webkit`. It
covers widths from 280px to 1920px, landscape phones, signed-out and signed-in
states, long account names and form errors, and the main routes.

`npm run test:api` requires PostgreSQL and `TEST_DATABASE_URL`. Tests use a
dedicated database whose name ends in `_test` and refuse to run against any
other database name. The Docker Compose setup creates `skeuo_video_test`
alongside the development database.

## Environment

Copy [.env.example](.env.example) to `.env`. The important variables are:

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Development PostgreSQL connection string |
| `TEST_DATABASE_URL` | Isolated test database (must end in `_test`) |
| `API_HOST`, `API_PORT` | API bind address and port (default `127.0.0.1:3001`) |
| `PORT` | Hosting-platform port fallback; `API_PORT` wins when both are set |
| `TRUST_PROXY` | Trust `X-Forwarded-*` headers from a hosting proxy (default `false`) |
| `CORS_ORIGINS` | Comma-separated allowed browser origins |
| `COOKIE_NAME`, `COOKIE_SECURE` | Session cookie name and Secure flag (forced on in production) |
| `COOKIE_SAME_SITE` | `lax` (default), `none`, or `strict`; `none` requires Secure |
| `SESSION_TTL_HOURS` | Session lifetime (default 168 = 7 days) |
| `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX` | Global and auth endpoint rate limits per minute |
| `VITE_API_BASE_URL` | Optional cross-origin API base; leave empty to use the Vite `/api` proxy |

## Deployment

The frontend is configured for Vercel and the API for Render. The API blueprint,
container image, proxy settings, smoke tests and production checklist are in
[DEPLOYMENT.md](DEPLOYMENT.md).

The important production detail is that Vercel rewrites `/api/*` to the Render
service. That keeps the session cookie first-party, so `SameSite=Lax` works in
all supported browsers. Do not set `VITE_API_BASE_URL` in production unless you
deliberately switch to a cross-site cookie setup.

## Documentation

- [DEPLOYMENT.md](DEPLOYMENT.md) — Render/Vercel setup, migrations, smoke tests,
  and the production checklist.
- [apps/video/docs/historical-research.md](apps/video/docs/historical-research.md)
  — what was observed in archived 2008–2010 pages, and what was inferred or
  decided.
- [apps/video/docs/feature-analysis.md](apps/video/docs/feature-analysis.md)
  — component-by-component comparison, including deliberate omissions.
- [apps/video/docs/design-reference.md](apps/video/docs/design-reference.md)
  — color tokens, typography, layout grid, components, and accessibility rules.
- [apps/video/docs/architecture.md](apps/video/docs/architecture.md) — code map,
  state model, backend design, trade-offs, and the milestone plan.
- [apps/video/THIRD_PARTY.md](apps/video/THIRD_PARTY.md) — dependencies, sample
  media, and licensing.
- [CHANGELOG.md](CHANGELOG.md) — release notes.

## Project roadmap

- **Milestone 1 — frontend prototype.** Done. Browsing, search, channels,
  playlists, comments, votes, and local uploads work in the browser.
- **v0.2.0 — personal video library.** Done. Import, play, edit, and delete your
  own files, stored in this browser with IndexedDB.
- **v0.3.0 — accounts and sessions.** Done. Fastify API, PostgreSQL/Drizzle
  schema and migrations, Argon2id passwords, cookie sessions, registration and
  sign-in integrated with the existing UI.
- **Backup and export (planned).** Export the local library as one archive and
  re-import it, so clearing a browser profile does not lose the collection.
- **Milestone 2 (remaining) — shared data.** Move channels catalogue, videos,
  subscriptions, comments, votes and playlists into PostgreSQL with server-side
  authorization.
- **Milestone 3 — uploads and playback.** Not started. Real file intake,
  transcoding, and poster selection.
- **Milestone 4 — deployment readiness.** Not started. Production moderation,
  quotas, backups and hardening beyond the v0.3.0 auth controls.

Future Skeuo apps such as Skeuo Music and Skeuo Chat are contemplated but not
implemented.

## Contributing and project direction

Skeuo is open source, and anyone is welcome to contribute: code, tests,
documentation, accessibility, security, operations, and interface or visual
changes included. You do not need to be a maintainer to propose or implement a
change. Brainstorming ideas, discussing alternatives, and helping manage the
project through issues and discussions is welcome as well.

While Skeuo is being developed, it should stay true to its original 2008–2010-era
product identity: dense, information-first pages; gray chrome and thin borders;
classic blue links; restrained interaction; and original assets only.
Contributions should preserve that direction. A change to this policy or to the
core era/design direction is only permitted when the project manager (the
repository owner) explicitly changes the policy. Until then, departures from it
can be brainstormed and discussed, but should not be applied to the app.

AI-assisted contributions are welcome. Contributors may use AI coding tools and
agents such as OpenCode, Codex, Gemini, and others. Open-weight and self-hosted
models are always acceptable. Closed-weight model providers may be used only
when their applicable terms do not use contributor inputs for training or
pretraining and do not restrict the contributor's ability to use, modify, or
contribute the resulting work under the project's MIT license. Contributors are
responsible for confirming that their tool and plan meet those conditions.

Read [apps/video/CONTRIBUTING.md](apps/video/CONTRIBUTING.md) for setup, coding
conventions, accessibility rules, and the checks to run before opening a pull
request:

```bash
npm run typecheck
npm test
npm run build
npm run test:responsive
```

## License

[MIT](LICENSE). Skeuo is an independent open-source project and is not
affiliated with, endorsed by, or sponsored by YouTube or Google.
