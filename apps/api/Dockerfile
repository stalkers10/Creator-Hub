FROM node:22-alpine AS builder

WORKDIR /app

# Copy monorepo root package files and all workspace-level package.json files,
# preserving directory paths so npm workspaces resolves correctly.
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/mobile/package.json ./apps/mobile/

# Install all dependencies, including devDependencies needed for the build.
# --ignore-scripts skips the root postinstall (which builds @content-platform/shared)
# because the full source tree is not yet available at this layer. The build
# steps below build the workspaces after copying their sources.
RUN npm ci --ignore-scripts

# Copy the full source tree.
COPY packages/shared/src/ ./packages/shared/src/
COPY packages/shared/tsconfig*.json ./packages/shared/
COPY apps/api/src/ ./apps/api/src/
COPY apps/api/tsconfig*.json ./apps/api/
COPY apps/api/drizzle/ ./apps/api/drizzle/
COPY tsconfig.base.json ./

# Build shared package first (apps/api depends on it), then build the API.
RUN npm run build -w @content-platform/shared
RUN npm run build -w @content-platform/api

FROM node:22-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production

# Copy package files from builder and install production dependencies only.
COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/mobile/package.json ./apps/mobile/
RUN npm ci --omit=dev --ignore-scripts

# Copy built artifacts.
COPY --from=builder /app/packages/shared/dist/ ./packages/shared/dist/
COPY --from=builder /app/apps/api/dist/ ./apps/api/dist/

# Copy Drizzle migration files.
COPY --from=builder /app/apps/api/drizzle/ ./apps/api/drizzle/

EXPOSE 4000

CMD ["node", "apps/api/dist/server.js"]
