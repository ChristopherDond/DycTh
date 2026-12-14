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
    ESP32_WASM_LIBRARIES_DIR=/opt/esp32-wasm-libraries \
    PATH="/emsdk/upstream/emscripten:/emsdk/upstream/bin:${PATH}" \
    NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0 \
    COMPILE_CACHE_DIR=/tmp/dycth-compile-cache

USER dycth

# Install AVR core, best-effort RP2040 core, and popular Arduino libraries.
RUN arduino-cli config init --overwrite \
  && arduino-cli config add board_manager.additional_urls https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json \
  && arduino-cli core update-index \
  && (arduino-cli core install arduino:avr || echo "WARN: arduino:avr unavailable on ${TARGETARCH}") \
  && (arduino-cli core install rp2040:rp2040 || echo "WARN: rp2040:rp2040 unavailable on ${TARGETARCH}") \
  && arduino-cli lib update-index \
  && (arduino-cli lib install "Adafruit SSD1306" "DHT sensor library" "PubSubClient" "ESP32Servo" || echo "WARN: popular arduino-cli libraries partially unavailable") \
  && rm -rf /tmp/arduino-downloads

USER root
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist-server ./dist-server
# Fetch pinned external ESP32-WASM libraries (Adafruit_SSD1306 + deps, PubSubClient; DHT & ESP32Servo are bundled)
# and pre-warm Emscripten, @hdevlop/esp32-wasm object cache, and SHA-256 compile cache for esp32_devkit + esp32_s3.
RUN mkdir -p /opt/emscripten-cache /opt/esp32-wasm-cache /opt/esp32-wasm-libraries /opt/compile-cache \
  && for spec in \
      "Adafruit_BusIO|adafruit/Adafruit_BusIO|1.17.4" \
      "Adafruit_GFX|adafruit/Adafruit-GFX-Library|1.13.0" \
      "Adafruit_SSD1306|adafruit/Adafruit_SSD1306|2.5.18" \
      "PubSubClient|knolleary/pubsubclient|v2.8"; do \
      NAME="${spec%%|*}"; REST="${spec#*|}"; REPO="${REST%%|*}"; TAG="${REST#*|}"; \
      mkdir -p "/opt/esp32-wasm-libraries/${NAME}" \
      && (curl -fsSL "https://github.com/${REPO}/archive/refs/tags/${TAG}.tar.gz" \
          | tar -xz --strip-components=1 -C "/opt/esp32-wasm-libraries/${NAME}" \
          || echo "WARN: failed to fetch ${NAME} ${TAG}"); \
    done \
  && EM_CACHE=/opt/emscripten-cache node -e "import('./dist-server/core/compiler.js').then(async m => { const caps = await m.probeCapabilities(); const coreVer = caps.boards.esp32_devkit.coreVersion || 'default'; await m.prewarmPopularLibraries({ cacheDir: '/opt/compile-cache', esp32CacheDir: '/opt/esp32-wasm-cache', emCacheDir: '/opt/emscripten-cache', esp32LibraryRoots: ['/opt/esp32-wasm-libraries'], coreVersion: coreVer, timeoutMs: 180000 }); })" \
  && chown -R dycth:dycth /app /opt/emscripten-cache /opt/esp32-wasm-cache /opt/esp32-wasm-libraries /opt/compile-cache

USER dycth
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["sh", "-c", "mkdir -p /tmp/xdg-cache /tmp/emscripten-cache /tmp/dycth-esp32-wasm-cache /tmp/dycth-compile-cache && cp -rn /opt/emscripten-cache/. /tmp/emscripten-cache/ 2>/dev/null || true && cp -rn /opt/esp32-wasm-cache/. /tmp/dycth-esp32-wasm-cache/ 2>/dev/null || true && cp -rn /opt/compile-cache/. /tmp/dycth-compile-cache/ 2>/dev/null || true && exec node dist-server/compile-service/server.js"]
