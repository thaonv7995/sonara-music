FROM node:20-alpine AS deps
WORKDIR /app
COPY web/package*.json ./
RUN npm install

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY web/package.json ./package.json
COPY web/tsconfig.json ./tsconfig.json
COPY tsconfig.base.json ./tsconfig.base.json
COPY tsconfig.base.json /tsconfig.base.json
COPY web/vite.config.ts ./vite.config.ts
COPY web/index.html ./index.html
COPY web/src ./src
COPY web/public ./public

# Copy parent .env for build-time environment variables
COPY .env ../.env

RUN npm run build


FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/nginx.conf
