FROM node:20-alpine AS deps
WORKDIR /app
COPY services/worker/package*.json ./
RUN npm install

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY services/worker/package.json ./package.json
COPY services/worker/tsconfig.json ./tsconfig.json
COPY tsconfig.base.json ./tsconfig.base.json
COPY tsconfig.base.json /tsconfig.base.json
COPY services/worker/src ./src
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
# Install system dependencies for audio processing
RUN apk add --no-cache \
    ffmpeg \
    python3 \
    py3-pip \
    yt-dlp \
    libsndfile-dev \
    gcc \
    g++ \
    make \
    musl-dev \
    fftw-dev \
    && python3 -m pip install --upgrade pip setuptools wheel

# Copy Python requirements and install
COPY services/worker/requirements.txt ./requirements.txt
RUN pip3 install --no-cache-dir -r requirements.txt

# Copy Python scripts directory
COPY services/worker/scripts ./scripts

COPY --from=build /app/dist ./dist
COPY services/worker/package.json ./package.json
COPY --from=deps /app/node_modules ./node_modules
# Copy migrations directory so migration runner can find it
COPY database/migrations ./database/migrations
RUN npm prune --omit=dev
CMD ["node", "dist/index.js"]
