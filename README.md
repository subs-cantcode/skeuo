# Skeuo

**The internet, like it used to feel.**

![Skeuo Video — just videos. Like the old days.](apps/video/public/branding/skeuo_video_wordmark.png)

Skeuo is an independent open-source project that recreates the simplicity and
nostalgic experience of older applications. The goal is not retro decoration for
its own sake. The goal is to recover the parts of older software that felt
quiet, direct, and respectful of attention.

The project is organized as a small monorepo. Each app lives under `apps/`.
Today there is one app:

- [Skeuo Video](apps/video/) — a video library inspired by YouTube between 2008
  and 2010.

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

Skeuo Video is the first Skeuo application. The browser prototype now connects to
a Fastify API for accounts and channels. Social activity and simulated uploads
still live in browser storage.

### What works today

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
- **Accounts and channels** — register, sign in and out, and open a persistent
  public channel. Profiles and sessions use PostgreSQL; comments, votes,
  subscriptions and playlists remain local to the browser.

All navigation, pagination, and controls are functional. Sample videos are
openly licensed stand-in clips, and every thumbnail is generated SVG.

### Deliberately absent

Shorts-style vertical feeds, livestreaming, AI assistants or summaries,
AI/engagement recommendations, advertising or sponsorship, monetization,
premium tiers, infinite scrolling, autoplaying recommendation feeds, and
watch-time analytics.

### Status

Milestone 2 adds accounts, database-backed profiles, and channels. Real video
uploads and server-backed social activity are not included.

## Quick start

Requirements: Node.js 24+ and npm. See the
[local and Vercel Preview setup](apps/api/docs/preview.md) for PostgreSQL,
migrations, and the two development servers.

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## Documentation

- [apps/video/docs/historical-research.md](apps/video/docs/historical-research.md)
  — what was observed in archived 2008–2010 pages, and what was inferred or
  decided.
- [apps/video/docs/feature-analysis.md](apps/video/docs/feature-analysis.md)
  — component-by-component comparison, including deliberate omissions.
- [apps/video/docs/design-reference.md](apps/video/docs/design-reference.md)
  — color tokens, typography, layout grid, components, and accessibility rules.
- [apps/video/docs/architecture.md](apps/video/docs/architecture.md) — code map,
  state model, trade-offs, and the milestone plan.
- [apps/video/THIRD_PARTY.md](apps/video/THIRD_PARTY.md) — dependencies, sample
  media, and licensing.

## Project roadmap

- **Milestone 1 — frontend prototype.** Done. Browsing, search, channels,
  playlists, comments, votes, and local uploads work in the browser.
- **Milestone 2 — accounts and data.** Account registration, session-based
  sign-in and persistent profiles/channels. Preview requires an isolated database.
- **Milestone 3 — uploads and playback.** Not started. Real file intake,
  transcoding, and poster selection.
- **Milestone 4 — deployment readiness.** Not started. Moderation, rate limits,
  and hardening.

Future Skeuo apps such as Skeuo Music and Skeuo Chat are contemplated but not
implemented.

## Contributing

See [the contribution guide](apps/video/CONTRIBUTING.md). The short version:

```bash
npm install
npm run dev
```

Before opening a pull request:

```bash
npm run typecheck
npm test
npm run build
```

## License

[MIT](LICENSE). Skeuo is an independent open-source project and is not
affiliated with, endorsed by, or sponsored by YouTube or Google.
