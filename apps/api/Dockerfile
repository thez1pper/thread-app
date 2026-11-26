# syntax=docker/dockerfile:1
# Builds the Thread API. Context must be the repository root:
#   docker build -f apps/api/Dockerfile -t thread-api .

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY apps/api/package.json apps/api/
RUN npm ci --no-audit --no-fund
COPY packages ./packages
COPY apps/api ./apps/api
RUN npm run build -w apps/api

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY apps/api/package.json apps/api/
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/apps/api/dist ./apps/api/dist
# Migrations ship with the image so AUTO_MIGRATE=true can be used; the default is to migrate from CI/locally.
COPY packages/db/migrations ./packages/db/migrations
ENV MIGRATIONS_DIR=/app/packages/db/migrations
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "apps/api/dist/index.mjs"]
