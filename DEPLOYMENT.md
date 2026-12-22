# Deploying Skeuo

Skeuo v0.3.0 has two deployable pieces:

| Piece | Host | Configuration |
|-------|------|---------------|
| Skeuo Video frontend | Vercel | `apps/video/vercel.json` |
| Skeuo API | Render (Docker) | `render.yaml`, `apps/api/Dockerfile` |
| PostgreSQL | Render Postgres | `render.yaml` |

The browser talks to `/api/*` on the Vercel origin. Vercel rewrites those
requests to the Render API, so the session cookie stays first-party and works in
Safari and Firefox as well as Chromium. Do not point the production frontend at
the Render hostname directly unless you also change the cookie policy; see
[Cookie and CORS modes](#cookie-and-cors-modes).

API responses send `Cache-Control: no-store`, and `vercel.json` disables
external-rewrite caching for `/api/*`, so session responses are never stored by
the CDN or browser cache.

## One-time setup

1. Push the repository to GitHub.
2. In the Render dashboard, choose **New → Blueprint**, select the repository,
   and apply [`render.yaml`](render.yaml).
3. Wait for the first API deploy. The service is reachable at
   `https://skeuo-video-api.onrender.com` unless Render reports that the name is
   already taken and assigns a suffix.
4. If Render assigned a different hostname, update the `/api/:path*`
   destination in [`apps/video/vercel.json`](apps/video/vercel.json) and redeploy
   the frontend.
5. Confirm the Vercel production origin. The blueprint defaults to
   `https://skeuo-video.vercel.app`. If you use a custom domain, add it to
   `CORS_ORIGINS` in the Render service's environment variables.
6. Leave `VITE_API_BASE_URL` empty in Vercel. The frontend then uses the
   same-origin `/api` path handled by the rewrite.

The API container applies pending Drizzle migrations before it starts. The first
boot creates the `users`, `channels`, and `sessions` tables.

## Smoke test

Run these checks against the deployed frontend, not the API hostname directly:

```bash
curl -i https://skeuo-video.vercel.app/api/health
```

Expect `200` with `{"status":"ok","database":"ok",...}`. Then open the site and:

1. Register a new account.
2. Reload the page and confirm the account menu still shows the signed-in user.
3. Sign out and confirm the cookie is cleared.
4. Sign in again.
5. Import a local video and confirm the **Local — Only you** label still appears.

If `/api/health` returns the Vercel HTML shell instead of JSON, the rewrite did
not match. Check that `/api/:path*` is the first rewrite in
`apps/video/vercel.json` and that the destination hostname matches the Render
service.

If registration returns `403 FORBIDDEN_ORIGIN`, the browser's origin is not in
`CORS_ORIGINS`. Add the exact `https://…` origin, including a custom domain if
you use one.

## Cookie and CORS modes

The default deployment is same-origin:

- `VITE_API_BASE_URL` is empty.
- Vercel proxies `/api/*` to Render.
- `COOKIE_SAME_SITE=lax`, `COOKIE_SECURE=true`.
- `CORS_ORIGINS` still lists the frontend origin because the API checks the
  `Origin`/`Referer` header on unsafe methods.

If you must call the API directly on a different site:

- Set `VITE_API_BASE_URL=https://your-api-host` for the frontend build.
- Set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` on the API.
- Add the frontend origin to `CORS_ORIGINS`.

`SameSite=None` cookies are third-party cookies when the API is on another
site. Safari and Firefox may block them, so the proxy is the recommended setup.

## Render notes

The blueprint uses free instances so the first deploy does not require a payment
method. Free instances are for trials, not production:

- Free Render Postgres **expires 30 days after creation**. Upgrade the database
  to a paid plan before storing accounts you want to keep.
- Free web services spin down after 15 minutes without traffic and take about a
  minute to wake.
- Free web services run one instance, so migrations-on-start do not race.
- Free web services do not support shell access or one-off jobs.

For a long-lived deployment, upgrade both the web service and the database to a
paid plan. When you run more than one API instance, move migrations out of the
container command and into Render's **pre-deploy command**:

```text
node apps/api/dist/db/migrate-cli.js
```

`preDeployCommand` is available on paid services. The Docker `CMD` can then run
only `node apps/api/dist/server.js`.

### Database access

The blueprint sets `ipAllowList: []`, which allows only Render's private network.
The API reaches Postgres through the internal `connectionString`. If you need to
run migrations or queries from your laptop, temporarily add your IP to the
database allow list, or use a one-off job on a paid plan.

### Environment variables

`render.yaml` sets the production values. The important ones are:

| Variable | Production value |
|----------|------------------|
| `NODE_ENV` | `production` |
| `API_HOST` | `0.0.0.0` |
| `PORT` | Injected by Render |
| `TRUST_PROXY` | `true` |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAME_SITE` | `lax` |
| `CORS_ORIGINS` | The exact Vercel/custom frontend origin |
| `DATABASE_URL` | Referenced from the Render database |
| `SESSION_TTL_HOURS` | `168` (7 days) |

Never commit `.env` or paste production secrets into the repository.

## Preview deployments

Vercel preview deployments use a different origin, such as
`https://skeuo-video-git-branch-name.vercel.app`. The API only accepts exact
origins in `CORS_ORIGINS`, so account requests from a preview URL will return
`403 FORBIDDEN_ORIGIN` until you add that preview origin. The shared catalog and
local library still work because they do not require the API. Add preview
origins temporarily when you need to test auth from a preview build.

## Rollback

- **Render:** open the service, choose **Rollbacks**, and select the previous
  deploy. Database migrations are forward-only; review a migration before
  rolling back code that depends on it.
- **Vercel:** open the project's deployments and promote the previous production
  deployment.

## Before calling it production-ready

- Upgrade the database to a paid plan and enable backups.
- Attach a custom domain and add it to `CORS_ORIGINS`.
- Review the rate limits for your traffic.
- Decide whether to keep `trustProxy: true` and confirm the proxy sets
  `X-Forwarded-For` as expected.
- Add uptime monitoring for `/api/health`.
- Re-run `npm run test:responsive` and the API tests after any infrastructure
  change that affects origins, cookies, or TLS.
