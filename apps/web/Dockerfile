FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /workspace
COPY package.json pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages/audio-core/package.json packages/audio-core/
COPY packages/contracts/package.json packages/contracts/
COPY apps/web/package.json apps/web/
RUN pnpm install

COPY packages/audio-core packages/audio-core
COPY packages/contracts packages/contracts
COPY apps/web apps/web
RUN pnpm turbo run build --filter=@music/web...

FROM caddy:2.9-alpine AS runner
COPY --from=build /workspace/apps/web/dist /srv
EXPOSE 80
CMD ["caddy", "file-server", "--root", "/srv", "--listen", ":80"]
