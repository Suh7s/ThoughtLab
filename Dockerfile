# syntax=docker/dockerfile:1

# Stage 1: Build client bundle and server TypeScript
FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json tsconfig.server.json ./
COPY src ./src

RUN npm run typecheck && npm run build

# Stage 2: Minimal non-root production runtime
FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV PORT=8080

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder --chown=node:node /app/dist ./dist

USER node

EXPOSE 8080

CMD ["node", "dist/server/server/index.js"]
