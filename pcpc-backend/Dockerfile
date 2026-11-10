# PCPC backend image. Build context is the repository root (see deploy/docker-compose.yml).
ARG NODE_VERSION=22
FROM node:${NODE_VERSION}-bookworm-slim

# Use the same pnpm you use in development (run `pnpm --version` and change this if it differs).
ARG PNPM_VERSION=12.18.0
RUN npm install -g pnpm@${PNPM_VERSION}

WORKDIR /app

# Dependencies first, so rebuilding after a code change reuses this layer.
# Everything is installed, development tools included: the migration and user-creation commands need them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

ENV NODE_ENV=production
EXPOSE 5000
USER node
CMD ["pnpm", "exec", "tsx", "src/server.ts"]
