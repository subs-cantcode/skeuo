# syntax=docker/dockerfile:1

# Build the Skeuo API from the repository root so npm can resolve the
# workspace lockfile:
#   docker build -f apps/api/Dockerfile -t skeuo-api .

FROM node:24-bookworm-slim AS build
WORKDIR /app

ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false

# Copy only the manifests first so dependency installation stays cached when
# application source changes. The frontend manifest is required because the
# lockfile describes the whole npm workspace.
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/video/package.json apps/video/package.json

RUN npm ci --workspace=apps/api --include-workspace-root

COPY apps/api/tsconfig.json apps/api/tsconfig.json
COPY apps/api/src apps/api/src

RUN npm run build --workspace=apps/api


FROM node:24-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/video/package.json apps/video/package.json

RUN npm ci --omit=dev --workspace=apps/api --include-workspace-root \
    && npm cache clean --force

COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/drizzle apps/api/drizzle

# Render injects PORT (10000 by default) and expects the process to bind 0.0.0.0.
# API_HOST is set explicitly in render.yaml; API_PORT remains the local default.
EXPOSE 10000

USER node

# Apply pending Drizzle migrations before serving. This is safe for the
# single-instance deployment in render.yaml. When scaling horizontally, move
# migrations to Render's pre-deploy command instead.
CMD ["sh", "-c", "node apps/api/dist/db/migrate-cli.js && exec node apps/api/dist/server.js"]
