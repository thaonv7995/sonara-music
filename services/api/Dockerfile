FROM node:22-alpine AS base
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

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /prod/api ./
EXPOSE 8080
CMD ["node", "dist/server.js"]
