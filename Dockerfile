# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS node-base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM node-base AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
RUN npm ci

FROM dependencies AS development
COPY . .
RUN npm run db:generate
ENV NODE_ENV=development

FROM development AS api-build
ENV NODE_ENV=production
RUN npm run build -w @stockflow/api
RUN npm prune --omit=dev

FROM node-base AS api-production
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001
WORKDIR /app
COPY --from=api-build --chown=node:node /app/node_modules ./node_modules
COPY --from=api-build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=api-build --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=api-build --chown=node:node /app/packages/contracts/package.json ./packages/contracts/package.json
USER node
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/main.js"]

FROM development AS web-build
ENV NODE_ENV=production
RUN npm run build -w @stockflow/web

FROM nginxinc/nginx-unprivileged:1.28-alpine AS web-production
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
