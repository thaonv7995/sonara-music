FROM node:20-alpine AS deps
WORKDIR /app
COPY services/api/package*.json ./
RUN npm install

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY services/api/package.json ./package.json
COPY services/api/tsconfig.json ./tsconfig.json
COPY tsconfig.base.json ./tsconfig.base.json
COPY tsconfig.base.json /tsconfig.base.json
COPY services/api/src ./src
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY services/api/package.json ./package.json
COPY --from=deps /app/node_modules ./node_modules
# Copy migrations directory so migration runner can find it
COPY database/migrations ./database/migrations
RUN npm prune --omit=dev
EXPOSE 8080
CMD ["node", "dist/server.js"]
