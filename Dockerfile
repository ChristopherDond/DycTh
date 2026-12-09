# syntax=docker/dockerfile:1

FROM node:20-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.server.json ./
RUN npm ci
COPY server ./server
RUN npm run build:server

FROM node:20-bookworm-slim AS runtime
ARG TARGETARCH
WORKDIR /app

# Install curl/ca-certificates, then arduino-cli for linux/amd64 or linux/arm64.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl tar gzip \
  && rm -rf /var/lib/apt/lists/* \
  && CLI_ARCH=$([ "$TARGETARCH" = "arm64" ] && echo "ARM64" || echo "64bit") \
  && curl -fsSL "https://downloads.arduino.cc/arduino-cli/arduino-cli_latest_Linux_${CLI_ARCH}.tar.gz" \
     | tar -xz -C /usr/local/bin arduino-cli \
  && chmod +x /usr/local/bin/arduino-cli

RUN useradd -m -u 10001 -s /usr/sbin/nologin dycth

ENV ARDUINO_DIRECTORIES_DATA=/home/dycth/.arduino15 \
    ARDUINO_DIRECTORIES_DOWNLOADS=/tmp/arduino-downloads \
    ARDUINO_DIRECTORIES_USER=/home/dycth/Arduino \
    NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0 \
    COMPILE_CACHE_DIR=/tmp/dycth-compile-cache

USER dycth

# Install AVR core and best-effort RP2040 core. If a core has no aarch64 package, the image still builds
# and GET /capabilities reports the board as unavailable instead of crashing the service.
RUN arduino-cli config init --overwrite \
  && arduino-cli config add board_manager.additional_urls https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json \
  && arduino-cli core update-index \
  && (arduino-cli core install arduino:avr || echo "WARN: arduino:avr unavailable on ${TARGETARCH}") \
  && (arduino-cli core install rp2040:rp2040 || echo "WARN: rp2040:rp2040 unavailable on ${TARGETARCH}") \
  && rm -rf /tmp/arduino-downloads

USER root
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist-server ./dist-server
RUN chown -R dycth:dycth /app

USER dycth
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist-server/compile-service/server.js"]
