# Comunicação HTTP com Hardware Físico (Etapa C3)

O simulador DycTh 3D já inclui suporte a HTTP no ESP32 virtual via `httpOverFetch` (`@hdevlop/esp32-wasm`), encaminhando chamadas HTTP do firmware simulado através do `fetch()` do navegador.

## Limitações do Navegador (Mixed Content e CORS)

Quando o DycTh 3D está publicado em **HTTPS** (ex.: `https://dycth.vercel.app`), duas políticas de segurança do navegador impedem chamadas diretas para IPs locais como `http://192.168.1.50`:

1. **Mixed Content:** navegadores bloqueiam requisições `http://` disparadas a partir de páginas `https://`.
2. **CORS (Cross-Origin Resource Sharing):** mesmo em rede local ou HTTPS, o dispositivo físico precisa responder com cabeçalhos CORS liberando a origem do aplicativo (`Access-Control-Allow-Origin`).

> **Por que não há proxy HTTP no serviço de compilação?**
> Expor um proxy genérico que receba URLs arbitrárias e faça requisições a partir do servidor criaria uma vulnerabilidade **SSRF** (*Server-Side Request Forgery*) aberta para a rede interna do servidor. Por segurança, o DycTh 3D **não** oferece proxy HTTP genérico.

## Caminhos Suportados

### 1. Recomendado: MQTT bidirecional sobre WebSocket (`wss://`) — Etapa C2
Use um broker MQTT com WebSocket TLS (`wss://`, como Mosquitto com TLS ou HiveMQ Cloud/público) na aba **Lab & IoT**:
- O ESP32/Pico W/RPi simulado publica e assina tópicos normalmente.
- O dispositivo físico na sua bancada conecta-se ao mesmo broker via TCP/TLS (`1883`/`8883`) ou WebSocket (`wss://`), sem problemas de mixed content ou CORS e funcionando mesmo fora da rede local.

### 2. HTTP direto quando o dispositivo serve HTTPS + CORS
Se você precisa que o firmware simulado faça `GET`/`POST` direto em um dispositivo ou gateway próprio:
1. Sirva o endpoint em **HTTPS** (por exemplo, atrás de Caddy, Nginx ou Cloudflare Tunnel com certificado válido).
2. Responda às requisições (incluindo `OPTIONS` preflight) com os cabeçalhos CORS adequados:

```http
Access-Control-Allow-Origin: https://dycth.vercel.app
Access-Control-Allow-Methods: GET, POST, OPTIONS
Access-Control-Allow-Headers: Content-Type
```

Em desenvolvimento local (`http://localhost:5174`), requisições `http://` para a rede local não sofrem bloqueio de mixed content, mas ainda exigem os cabeçalhos CORS acima no dispositivo físico.
