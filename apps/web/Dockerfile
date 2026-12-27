# syntax=docker/dockerfile:1

########################
# Build stage — install with frozen lockfile, build the SPA
########################
FROM node:24-alpine AS build

ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"
RUN corepack enable && corepack prepare pnpm@12.10.0 --activate

WORKDIR /repo

# Workspace manifests first for dependency-layer caching
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/config/package.json ./packages/config/

# Install only what the web app and its workspace dependencies need
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @bowerbird/web...

# Sources, then build contracts + web in topological order
COPY apps/web ./apps/web
COPY packages ./packages
RUN pnpm --filter @bowerbird/web... build

# CSP with per-build script hashes (TODO P4-6): generated from the exact
# index.html that ships in this image — see apps/web/scripts/csp.mjs.
RUN node apps/web/scripts/csp.mjs --emit-nginx > /repo/csp.conf

########################
# Runtime stage — small, non-root static server (image runs as user `nginx`)
########################
FROM nginxinc/nginx-unprivileged:alpine AS runtime

COPY --from=build /repo/apps/web/build/client /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/csp.conf /etc/nginx/csp.conf

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/ || exit 1
