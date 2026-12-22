# Contributing to Skeuo

Thanks for helping. Skeuo is a small, deliberate project: apps that recreate the
feel of older software without borrowing proprietary material from anyone.
Anyone is welcome to contribute code, tests, docs, accessibility, security,
operations, and interface or visual changes. You do not need to be a maintainer
to propose or implement a change. Brainstorming ideas, discussing alternatives,
and helping manage the project through issues and discussions is welcome too.

The first application is [Skeuo Video](apps/video/README.md), an open-source
video library inspired by the browsing experience of YouTube around 2008–2010.

## Ground rules

1. **No proprietary material.** Do not contribute source code, screenshots,
   logos, icons, fonts, video files, or scraped data from YouTube or any other
   platform. Interface references must be described in words or rebuilt as
   original CSS/SVG.
2. **No dark patterns.** No infinite feeds, autoplaying recommendations, ranking
   by watch time, notification bait, or sponsored placements.
3. **No fake completeness.** If something is simulated, label it in the UI and
   in the docs. Do not describe client-only behavior as a working backend.
4. **Small dependencies.** Justify any new runtime dependency in the pull
   request. The frontend uses React, React Router and Vite; the API uses Fastify,
   Drizzle, PostgreSQL, Zod and Argon2id.
5. **Keep the 2008–2010 direction.** While Skeuo is being developed, it should
   preserve the originality of the 2008–2010-era product experience: dense,
   information-first pages, gray chrome, thin borders, classic blue links,
   restrained interaction, and original assets. Interface changes are welcome
   when they strengthen that direction. A change to this policy, or to the core
   era/design direction, is only permitted when the project manager (the
   repository owner) explicitly changes it. Other ideas can be brainstormed and
   discussed openly, but should not be implemented in the app unless the policy
   changes.

## AI-assisted contributions

AI coding tools and agents are welcome, including OpenCode, Codex, Gemini, and
others. Open-weight and self-hosted models are always acceptable. Closed-weight
model providers may be used only when their applicable terms:

- do not use contributor inputs for training or pretraining; and
- do not restrict the contributor's ability to use, modify, or contribute the
  resulting work under this repository's MIT license.

Contributors are responsible for confirming that their tool and plan meet these
conditions. You do not need to disclose which tools you used, but you remain
responsible for reviewing, testing, and licensing every change you submit.

## Repository structure

Skeuo is a monorepo. Each app lives under `apps/`. Today there are two apps:

- `apps/video/` — Skeuo Video, the React/Vite video library.
- `apps/api/` — Fastify/PostgreSQL API for accounts, channels and sessions.

Top-level files are for the whole project: this README, license, contributor
docs, issue templates, and CI. Do not put app-specific source at the repository
root.

## Getting set up

From the repository root:

```bash
npm install
cp .env.example .env
npm run db:up      # PostgreSQL 16 via Docker Compose
npm run db:migrate
npm run dev        # API :3001 and apps/video :5173
```

To work on one app directly:

```bash
npm run dev:api    # Fastify on :3001
npm run dev:web    # Vite on :5173
```

API tests require the PostgreSQL service and `TEST_DATABASE_URL` pointing at a
database whose name ends in `_test`.

Before opening a pull request:

```bash
npm run typecheck
npm test
npm run build
npm run test:responsive
```

Install the Playwright browsers once with
`npx playwright install chromium firefox webkit` before running the browser
suite. CI runs typechecking, database migrations, API and frontend tests,
builds, and the Playwright suite on pull requests; run the same checks locally
before opening one.

## What a good change looks like

- **Bug fix:** a failing reproduction described in the PR, the fix, and the test
  or manual check that covers it.
- **Feature:** scoped to one page or component, with the empty, loading, and
  error states handled, keyboard support, and no layout regressions from 280px
  through 1920px including landscape phone sizes and signed-in states.
- **Interface change:** describe the intended user benefit and include
  before/after screenshots when practical. Keep the 2008–2010 product direction
  from the ground rules above.
- **Historical design correction:** when claiming historical behavior, cite the
  dated evidence (such as an Internet Archive capture or documented behavior) in
  `apps/video/docs/historical-research.md`, and label it Observed, Inferred, or
  Decided.
- **Repo-only change:** README, templates, CI, and governance updates should be
  limited to what the change needs.

## Code conventions

- TypeScript strict mode; no `any` unless unavoidable and commented.
- One component per file, one page per file, pure logic in `lib` so it can be
  unit tested without a DOM.
- CSS lives in the app's stylesheet and uses that file's tokens. Do not
  introduce a second styling system.
- User-visible text should be plain, specific, and free of marketing language.
- Keep app code in `apps/video` or `apps/api`. Do not drift app source back to
  the repository root.

## Accessibility

- Every interactive element is reachable by keyboard and shows a visible focus
  ring.
- Images that are decorative use `alt=""`. The link or control around them
  carries the accessible name.
- Form errors are associated with their field and announced.
- Color contrast should meet WCAG AA for body text.
- Do not rely on color alone to convey state.

## Reporting security issues

See [SECURITY.md](../../SECURITY.md). Report vulnerabilities privately rather
than in a public issue.

## License of contributions

By contributing you agree that your work is released under the MIT license of
this repository.
