# Skeuo Video Accounts: local setup and Vercel Preview

The web app and API share one origin, so sign-in works without cross-origin cookies. Vite proxies `/api` to Fastify in development. On Vercel, the video project routes requests to its Node function at `apps/video/api/handler.ts`; it uses the same Fastify routes.

## Local setup

Use Node.js 24+. From the repository root:

1. Run `npm ci` and `docker compose up -d --wait postgres` (or create a local PostgreSQL database yourself).
2. Copy `apps/api/.env.example` to `apps/api/.env`. The sample points at the development-only Docker database.
3. Run `npm run db:migrate`.
4. In two terminals run `npm run dev:api` and `npm run dev`. Open `http://localhost:5173`. If you use a different hostname, set `PUBLIC_ORIGIN` in the API env to match the browser exactly and restart the API.
5. Check `http://localhost:5173/api/health`. Create an account, refresh, open your channel, sign out and sign in again.

## Hosted Preview setup (not Production)

1. In the existing Skeuo Video Vercel project, keep Root Directory at `apps/video` and include source files outside that directory so the npm workspace can resolve `apps/api`. Use Node.js 24.
2. Create a separate PostgreSQL database or isolated branch for this preview (for example, Neon or Supabase). Do not use an existing production or DataForge database.
3. Apply migrations to that database from a trusted terminal. Set `DATABASE_MIGRATION_URL` privately to its direct, TLS-enabled connection string, then run `npm ci` and `npm run db:migrate` from the branch. The migration command uses `DATABASE_URL` as a fallback. Avoid pasting secrets into chat, Git, or commands saved to shell history.
4. In Vercel, add the database connection as `DATABASE_URL` under **Preview**, scoped to the accounts branch. Prefer a pooled TLS connection string for runtime. Deploy or redeploy the branch as a **Preview**.
5. Open that deployment's generated HTTPS URL. If using a custom or branch alias rather than the generated URL, set `PUBLIC_ORIGIN` to the exact browser origin (scheme and hostname, no trailing slash), scoped to this Preview, then redeploy. By default the API uses Vercel's deployment hostname.
6. Check `/api/health` for `{"status":"ok"}`. Register with a disposable account, refresh, check the channel URL in a separate browser context, sign out, and sign in again. Do not promote the preview to Production just to test it.

A missing Preview database returns 503 rather than pretending auth works. Profile and channel data are server-backed. Votes, comments, subscriptions, playlists and simulated uploads are still browser-only. There is no email verification, password reset, or real upload storage in this milestone; keep test registration private until those launch requirements are handled.
