FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /workspace
COPY package.json pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages/audio-core/package.json packages/audio-core/
COPY packages/db/package.json packages/db/
COPY services/worker-media/package.json services/worker-media/
RUN pnpm install

COPY packages/audio-core packages/audio-core
COPY packages/db packages/db
COPY services/worker-media services/worker-media
RUN pnpm turbo run build --filter=@music/worker-media...
RUN pnpm --filter=@music/worker-media --prod deploy --legacy /prod/worker-media

FROM node:22-alpine AS runner
RUN apk add --no-cache ffmpeg python3 yt-dlp
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /prod/worker-media ./
CMD ["node", "dist/index.js"]
