# syntax=docker/dockerfile:1

FROM emscripten/emsdk:7.0.1 AS emsdk

FROM node:20-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.server.json ./
RUN npm ci
COPY server ./server
RUN npm run build:server

FROM node:20-bookworm-slim AS runtime
ARG TARGETARCH
WORKDIR /app

# Install curl/ca-certificates/python3 (required by em++/wasm-opt) and arduino-cli for linux/amd64 or linux/arm64.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl tar gzip python3 \
  && rm -rf /var/lib/apt/lists/* \
  && CLI_ARCH=$([ "$TARGETARCH" = "arm64" ] && echo "ARM64" || echo "64bit") \
  && curl -fsSL "https://downloads.arduino.cc/arduino-cli/arduino-cli_latest_Linux_${CLI_ARCH}.tar.gz" \
     | tar -xz -C /usr/local/bin arduino-cli \
  && chmod +x /usr/local/bin/arduino-cli

# Copy pinned Emscripten 7.0.1 + Binaryen toolchain for local @hdevlop/esp32-wasm builds (no Docker-in-Docker).
COPY --from=emsdk /emsdk/upstream /emsdk/upstream
COPY --from=emsdk /emsdk/.emscripten /emsdk/.emscripten
COPY --from=emsdk /emsdk/node /emsdk/node

RUN useradd -m -u 10001 -s /usr/sbin/nologin dycth

ENV ARDUINO_DIRECTORIES_DATA=/home/dycth/.arduino15 \
    ARDUINO_DIRECTORIES_DOWNLOADS=/tmp/arduino-downloads \
    ARDUINO_DIRECTORIES_USER=/home/dycth/Arduino \
    XDG_CACHE_HOME=/tmp/xdg-cache \
    EM_CONFIG=/emsdk/.emscripten \
    EM_CACHE=/tmp/emscripten-cache \
    ESP32_WASM_EMSDK=local \
    ESP32_WASM_CACHE_DIR=/tmp/dycth-esp32-wasm-cache \
    PATH="/emsdk/upstream/emscripten:/emsdk/upstream/bin:${PATH}" \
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
# Pre-warm Emscripten system libs and @hdevlop/esp32-wasm core objects so first user compile runs in <1s.
RUN mkdir -p /opt/emscripten-cache /opt/esp32-wasm-cache \
  && EM_CACHE=/opt/emscripten-cache node -e "import('@hdevlop/esp32-wasm/build').then(m => m.buildSketchAsync('void setup(){} void loop(){}', { emsdk: 'local', keep: false, cacheDir: '/opt/esp32-wasm-cache', jobs: 2, timeoutMs: 180000 }))" \
  && chown -R dycth:dycth /app /opt/emscripten-cache /opt/esp32-wasm-cache

USER dycth
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["sh", "-c", "mkdir -p /tmp/xdg-cache /tmp/emscripten-cache /tmp/dycth-esp32-wasm-cache && cp -rn /opt/emscripten-cache/. /tmp/emscripten-cache/ 2>/dev/null || true && cp -rn /opt/esp32-wasm-cache/. /tmp/dycth-esp32-wasm-cache/ 2>/dev/null || true && exec node dist-server/compile-service/server.js"]
