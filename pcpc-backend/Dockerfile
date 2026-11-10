# PCPC backend image. Build context is the repository root (see deploy/docker-compose.yml).
# Node 26, as required by package.json ("engines") and .nvmrc.
ARG NODE_VERSION=26
FROM node:${NODE_VERSION}-bookworm-slim

# Same pnpm as in development (package.json "packageManager").
ARG PNPM_VERSION=12.18.0
RUN npm install -g pnpm@${PNPM_VERSION}

WORKDIR /app

# Dependencies first, so rebuilding after a code change reuses this layer.
# Everything is installed, development tools included: the build and the migration,
# seed and user-creation commands need them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Compile once at build time ("pnpm build"); the server then runs the compiled code ("pnpm start").
RUN pnpm build

ENV NODE_ENV=production
EXPOSE 5000
USER node
CMD ["pnpm", "start"]
