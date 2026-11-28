FROM node:22-bookworm AS builder
ARG BUILD_ENV=production
# Builder harus memasang devDependencies (typescript/tsx) supaya `npm run build` bisa jalan.
ENV NODE_ENV=development
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
   ca-certificates wget \
   python3 python3-pip python-is-python3 pkg-config \
   build-essential \
   libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
   libvips libvips-dev libglib2.0-dev libexpat1-dev \
   speedtest-cli \
 && ln -s /usr/bin/python3 /usr/bin/python \
 && update-ca-certificates || true \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /usr/src/app
COPY package*.json ./
ENV npm_config_build_from_source=false \
    npm_config_ignore_scripts=false \
    SHARP_IGNORE_GLOBAL_LIBVIPS=1
RUN npm ci --verbose
COPY . .
RUN npm run build
RUN test -f dist/index.js
RUN if [ "$BUILD_ENV" = "production" ]; then npm prune --omit=dev; fi

FROM node:22-bookworm-slim AS runtime
ARG BUILD_ENV=production
ENV NODE_ENV=${BUILD_ENV}
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
   ca-certificates wget curl \
   python3 python3-pip python-is-python3 \
   ffmpeg \
   libcairo2 libpango-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 \
   libvips libglib2.0-0 libexpat1 yt-dlp \
   fonts-dejavu-core fonts-noto-color-emoji \
   speedtest-cli \
 && update-ca-certificates || true \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /usr/src/app
COPY --from=builder --chown=node:node /usr/src/app /usr/src/app
USER node
CMD ["sh","-c","if [ \"$NODE_ENV\" = \"development\" ]; then npm run dev; else npm start; fi"]
