# Deploy — DycTh 3D (Vercel + Serviço de Compilação em VM OCI ARM64)

Arquitetura assumida (**Opção B**):
- **Front-end estático** na **Vercel** (`dist/`).
- **Serviço de compilação** (`server/compile-service/`) em uma VM Oracle Cloud (**ARM64 / `aarch64`**) via Docker, atrás de um reverse proxy com TLS.

Substitua todos os placeholders (`<DOMINIO_COMPILE>`, `<DOMINIO_FRONT>`, `<IP_DA_VM>`) pelos seus valores reais.

---

## 1. Preparar a VM OCI (Ubuntu/Debian ARM64)

1. No console da OCI, na **Security List / NSG** da subnet, libere entrada TCP apenas para:
   - `22` (SSH, idealmente restrito ao seu IP)
   - `80` e `443` (HTTP/HTTPS para o reverse proxy + Let's Encrypt)
   - **Não** abra a porta `8787` para a internet (o `docker-compose.yml` faz bind só em `127.0.0.1:8787`).
2. Na VM, libere `80/tcp` e `443/tcp` no firewall do SO (`ufw` ou `iptables` padrão da OCI):
   ```bash
   sudo ufw allow OpenSSH
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw enable
   ```
3. Instale Docker + Compose plugin (documentação oficial do Docker para `arm64`).

## 2. Subir o serviço de compilação

```bash
git clone <URL_DO_REPOSITORIO> dycth
cd dycth
cp .env.example .env
```

Edite `.env`:
```env
ALLOWED_ORIGINS=https://<DOMINIO_FRONT>
COMPILE_CONCURRENCY=1
COMPILE_TIMEOUT_MS=30000
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=20
```

> Em `NODE_ENV=production`, `ALLOWED_ORIGINS` **não aceita `*`**. Informe a lista separada por vírgulas das origens permitidas (ex.: `https://<DOMINIO_FRONT>,https://preview.<DOMINIO_FRONT>`).

Construa e suba:
```bash
docker compose up -d --build
```

Verifique saúde e placas disponíveis neste host ARM64:
```bash
curl -s http://127.0.0.1:8787/healthz
curl -s http://127.0.0.1:8787/capabilities
```

Se algum core (ex.: `rp2040:rp2040`) ou o toolchain Emscripten (`em++`/`wasm-opt`) não estiver disponível no host, o serviço sobe normalmente e reporta `available: false` em `/capabilities`; o front desabilita aquela placa com explicação.

### Suporte ao ESP32 (`esp32_devkit` vs `esp32_s3`)

- **`esp32_devkit`:** a imagem Docker inclui `emscripten/emsdk:7.0.1` (`linux/arm64` e `linux/amd64`) + `python3` para que `@hdevlop/esp32-wasm/build` compile sketches `.ino` para `.wasm` em modo `emsdk: 'local'` (sem Docker-in-Docker), com cache de objetos em `/tmp/dycth-esp32-wasm-cache`. A primeira compilação após subir o container pode levar ~15–30 s para aquecer os objetos do core; mantenha `COMPILE_TIMEOUT_MS=45000` (ou `60000`) e `COMPILE_CONCURRENCY=1`. **Observação:** o build real do container com `emscripten/emsdk:7.0.1` em ARM64 deve ser validado diretamente na VM alvo.
- **`esp32_s3` e compilação externa manual:** `@hdevlop/esp32-wasm` compila apenas para ESP32 clássico (`GPIO 0–39`), por isso `esp32_s3` continua bloqueado para compilação remota. Para gerar um `.wasm` localmente fora do app (ex.: usando Docker no seu computador):
  ```bash
  node node_modules/@hdevlop/esp32-wasm/tools/build.mjs sketch.ino -o sketch.wasm
  ```
  Em seguida, na aba **Código** do DycTh 3D, use **Carregar .wasm (@hdevlop/esp32-wasm)** ou execute os presets prontos.

## 3. Reverse proxy com TLS (Caddy)

Instale o Caddy e crie `/etc/caddy/Caddyfile`:

```caddy
<DOMINIO_COMPILE> {
  reverse_proxy 127.0.0.1:8787
}
```

Recarregue o Caddy (`sudo systemctl reload caddy`) e teste de fora:
```bash
curl -s https://<DOMINIO_COMPILE>/healthz
curl -s https://<DOMINIO_COMPILE>/capabilities
```

## 4. Configurar o front-end na Vercel

1. Conecte o repositório na Vercel (Build Command: `npm run build`, Output Directory: `dist`).
2. Em **Settings → Environment Variables**, adicione:
   - `VITE_COMPILE_API_URL` = `https://<DOMINIO_COMPILE>/api/compile`
3. Faça um novo deploy para embutir a variável no bundle.

## 5. Atualização e logs

```bash
cd dycth
git pull
docker compose up -d --build
docker compose logs -f --tail=100
```

Os logs são JSON estruturados (sem código-fonte dos usuários). O container roda como usuário não-root (`dycth`), filesystem raiz `read_only` e `/tmp` em `tmpfs` (768 MB para caches SHA-256, `EM_CACHE` e objetos ESP32-WASM), com eviction automática no cache SHA-256.
