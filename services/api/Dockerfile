FROM node:22-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /workspace
COPY package.json pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages/audio-core/package.json packages/audio-core/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY services/api/package.json services/api/
RUN pnpm install

COPY packages ./packages
COPY services/api ./services/api
RUN pnpm turbo run build --filter=@music/api...
RUN pnpm --filter=@music/api --prod deploy --legacy /prod/api

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV AI_PROVIDER_DATA_DIR=/data/ai-providers
ENV PATH="/usr/local/bin:/root/.local/bin:$PATH"

# Runtime tools for OpenDocs-style CLI provider tmux logins (agy, claude, codex) & lightweight Discovery search
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      python3 \
      tmux \
    && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp \
    && npm install -g @anthropic-ai/claude-code @openai/codex || true \
    && (curl -fsSL https://antigravity.google/cli/install.sh | bash -s -- --dir /usr/local/bin || true) \
    && mkdir -p /data/ai-providers \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /prod/api ./
EXPOSE 8080
CMD ["node", "dist/server.js"]
