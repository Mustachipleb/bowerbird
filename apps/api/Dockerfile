# syntax=docker/dockerfile:1

########################
# Build stage — install with frozen lockfile, compile TypeScript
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

# Install only what the API and its workspace dependencies need
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @bowerbird/api...

# Sources, then build contracts + api in topological order
COPY apps/api ./apps/api
COPY packages ./packages
RUN pnpm --filter @bowerbird/api... build

# Keep production dependencies only for the runtime image
RUN pnpm prune --prod

########################
# Runtime stage — small, non-root, Node LTS
########################
FROM node:24-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /repo

COPY --from=build /repo/package.json /repo/pnpm-workspace.yaml /repo/pnpm-lock.yaml /repo/.npmrc ./
COPY --from=build /repo/apps/api/package.json ./apps/api/
COPY --from=build /repo/packages/contracts/package.json ./packages/contracts/
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /repo/packages/contracts/node_modules ./packages/contracts/node_modules
COPY --from=build /repo/apps/api/dist ./apps/api/dist
# Migration SQL ships in the runtime image: the deploy workflow runs
# `node apps/api/dist/db/migrate.js` as a one-shot job before restarting.
COPY --from=build /repo/apps/api/migrations ./apps/api/migrations
COPY --from=build /repo/packages/contracts/dist ./packages/contracts/dist

# Photo storage root for the local driver (M2). Created and owned by `node`
# before USER node: a fresh named volume inherits this ownership when Docker
# first mounts it, so the non-root runtime can write without a root init step.
RUN mkdir -p /data/photos && chown node:node /data/photos

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

# pnpm workspace layout: the API lives in apps/api, so its entry point is
# apps/api/dist/main.js relative to the /repo workdir.
CMD ["node", "apps/api/dist/main.js"]
