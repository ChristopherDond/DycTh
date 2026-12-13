# Catálogo de Assets 3D (`public/models/`)

Documento de referência e inventário de modelos `.glb` do **DycTh 3D** (estrutura inicial criada na subetapa **E0**, antes da geração em lote dos `.glb` da Etapa E).

---

## 1. Convenções Geométricas e Técnicas

- **Caminho e nomeação:** `public/models/<tipo-do-componente>.glb` (ex.: `public/models/arduino_uno.glb`), mapeado por `src/catalog/modelAssets.ts` e configurado em `COMPONENT_CATALOG[type].modelUrl` (`src/catalog/components.ts`).
- **Unidades e eixos:** `1 unidade = 1 metro`, eixo `Y` para cima (`+Y`), frente para `+Z`.
- **Pivô e centralização:** base da peça apoiada em `y = 0` (`bbox.min.y ≈ 0`) e centro em `(X, Z) = (0, 0)`, compatível com `ComponentDefinition.size`.
- **Fonte da verdade elétrica:** coordenadas de **pinos, furos e ancoragens** (`pins[].localPos`, `breadboardFootprint`) continuam definidas exclusivamente no código do catálogo (`src/catalog/components.ts`). Solver, snap na protoboard e roteamento de fios nunca dependem do `.glb`.
- **Normalização:** ajustes finos de escala/deslocamento de um `.glb` devem ser feitos apenas nos campos `modelScale` e `modelOffset` do catálogo (`GltfPart.tsx`).
- **Orçamento e compressão:** estilo detalhado e leve (referência: `~250 KB`, ~`4.000` triângulos, materiais PBR sem texturas pesadas). Modelos acima de `300 KB` devem ser comprimidos com Draco:
  ```bash
  npx @gltf-transform/cli draco input.glb public/models/<tipo>.glb
  ```
- **Fallback automático:** na ausência do arquivo `.glb`, durante o carregamento (`Suspense`) ou em caso de erro HTTP/parse (`GltfErrorBoundary`), `src/scene/parts/GltfPart.tsx` renderiza automaticamente a malha procedural (`ProceduralPartBody.tsx`).

---

## 2. Inspeção 3D e Tolerância (`0,5 mm`)

- **Acesso:** abra `?inspect=1` (ou `?inspect=<tipo>`) na URL ou clique em **Inspeção 3D** na barra superior.
- **Métricas (`src/scene/inspectionMetrics.ts`):**
  - Diferença de dimensões (`Largura X`, `Altura Y`, `Profundidade Z`) contra `ComponentDefinition.size`.
  - Deslocamento do centro XZ em relação a `(0, 0)` e apoio da base em `Y = 0`.
  - Distância euclidiana de cada pino (`pins[].localPos`) até a superfície da malha renderizada (`0 mm` quando inserido dentro de headers/terminais sólidos).
- **Critério de aprovação:** todo desvio **acima de `0,5 mm`** é destacado em vermelho (lista de alertas + vetor 3D até a superfície mais próxima) e exportável no relatório JSON pelo botão **Auditar Todos (35) → Exportar JSON**.

---

## 3. Inventário de Modelos (35 Componentes)

> Status (**E3 — Etapa E concluída**): todos os `35` modelos do catálogo (`9` do Lote 1 + `26` do Lote 2) foram gerados localmente via **sculta-3d** (`0.4.6`), integrados via `modelUrl` com fallback procedural + camada dinâmica (`GlbDynamicLayer.tsx`) + serigrafia sem sobreposições `getGlbSilkOverlay` (`pcbTextures.ts`) e auditados visual e geometricamente no navegador (`?inspect=1`: **`35/35` aprovados com `0` desvios `> 0,50 mm`**; todos os pinos `<= 0,45 mm`). Total em disco: `2.405.156 B` (`2,29 MiB`; faixa `15,1–273,6 KB`, **nenhum `.glb` acima de `300 KB`**).

| Tipo (`ComponentType`) | Arquivo esperado | Origem | Licença | Data | Triângulos | Tamanho (KB) | Status | Desvio máx. |
|---|---|---|---|---|---:|---:|---|---:|
| `arduino_uno` | `/models/arduino_uno.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 4.216 | 211,5 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `arduino_nano` | `/models/arduino_nano.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.912 | 112,0 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `arduino_mega` | `/models/arduino_mega.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 4.702 | 221,8 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `rpi_pico` | `/models/rpi_pico.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.112 | 112,3 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `rpi_pico_w` | `/models/rpi_pico_w.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.316 | 121,3 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `esp32_devkit` | `/models/esp32_devkit.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.660 | 96,8 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `esp32_s3` | `/models/esp32_s3.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.012 | 113,1 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `rpi_sbc` | `/models/rpi_sbc.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.362 | 110,3 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `breadboard` | `/models/breadboard.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 5.124 | 273,6 | GLB ativo (0 alertas; altura catálogo `6,2 mm`) | 0,20 mm (pinos) |
| `led` | `/models/led.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.004 | 33,3 | GLB ativo (0 alertas; emissivo/halo/queima dinâmicos) | 0,00 mm (pinos) / 0,35 mm (corpo) |
| `resistor` | `/models/resistor.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 892 | 32,1 | GLB ativo (0 alertas; faixas de cor dinâmicas) | 0,00 mm (pinos) / 0,40 mm (corpo) |
| `button` | `/models/button.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 760 | 21,9 | GLB ativo (0 alertas; êmbolo clicável/animado) | 0,00 mm (pinos) / 0,20 mm (corpo) |
| `potentiometer` | `/models/potentiometer.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.316 | 43,8 | GLB ativo (0 alertas; knob rotativo dinâmico) | 0,00 mm (pinos) / 0,10 mm (corpo) |
| `buzzer` | `/models/buzzer.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.160 | 39,9 | GLB ativo (0 alertas; anel acústico emissivo) | 0,00 mm (pinos) / 0,20 mm (corpo) |
| `servo` | `/models/servo.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.524 | 97,9 | GLB ativo (0 alertas; recentrado em Z c/ rabicho Dupont e horn articulado) | 0,00 mm (pinos) / 0,35 mm (centro Z) |
| `hcsr04` | `/models/hcsr04.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.992 | 41,3 | GLB ativo (0 alertas; transdutores c/ grade metálica) | 0,45 mm (pinos e Z) |
| `ir_sensor` | `/models/ir_sensor.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.156 | 40,5 | GLB ativo (0 alertas; lentes IR + trimpot) | 0,00 mm |
| `robot_chassis` | `/models/robot_chassis.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 4.820 | 91,7 | GLB ativo (0 alertas; L298N aletado + encoders + rodas) | 0,00 mm |
| `battery_5v` | `/models/battery_5v.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 460 | 22,3 | GLB ativo (0 alertas; bornes `+`/`-` c/ parafusos) | 0,00 mm (pinos) / 0,20 mm (corpo) |
| `battery_lipo` | `/models/battery_lipo.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 416 | 22,0 | GLB ativo (0 alertas; pouch 2S/3S dinâmico + balance) | 0,00 mm (pinos) / 0,10 mm (corpo) |
| `regulator_7805` | `/models/regulator_7805.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 788 | 24,4 | GLB ativo (0 alertas; TO-220 + dissipador aletado + caps) | 0,00 mm (pinos) / 0,20 mm (corpo) |
| `microsd_module` | `/models/microsd_module.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.140 | 26,2 | GLB ativo (0 alertas; gaiola aço escovado + cartão uSD) | 0,00 mm (pinos) / 0,08 mm (corpo) |
| `nrf24_radio` | `/models/nrf24_radio.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 852 | 22,9 | GLB ativo (0 alertas; antena meandro dourada + cristal) | 0,00 mm (pinos) / 0,07 mm (corpo) |
| `oled_ssd1306` | `/models/oled_ssd1306.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 880 | 22,4 | GLB ativo (0 alertas; tela 128×64 ao vivo) | 0,00 mm |
| `mpu6050` | `/models/mpu6050.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 720 | 23,3 | GLB ativo (0 alertas; inclinação `tiltX/Z` dinâmica) | 0,00 mm |
| `ldr` | `/models/ldr.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 864 | 36,3 | GLB ativo (0 alertas; disco CdS emissivo + trimpot) | 0,00 mm (pinos) / 0,15 mm (corpo) |
| `neopixel` | `/models/neopixel.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.128 | 42,5 | GLB ativo (0 alertas; 8× WS2812 RGB individuais) | 0,00 mm |
| `relay_5v` | `/models/relay_5v.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.344 | 37,8 | GLB ativo (0 alertas; borne 3 vias c/ parafusos + LED) | 0,00 mm (pinos) / 0,05 mm (corpo) |
| `l298n_module` | `/models/l298n_module.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.892 | 52,8 | GLB ativo (0 alertas; dissipador aletado + 3 bornes + LEDs) | 0,00 mm (pinos) / 0,10 mm (corpo) |
| `stepper_nema17` | `/models/stepper_nema17.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.018 | 40,1 | GLB ativo (0 alertas; eixo D + ponteiro rotativo + JST) | 0,45 mm (pinos e Z) |
| `a4988` | `/models/a4988.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 932 | 22,4 | GLB ativo (0 alertas; dissipador aletado + Vref trimpot) | 0,00 mm |
| `dht22` | `/models/dht22.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 584 | 20,1 | GLB ativo (0 alertas; grade ventilada + pinos 90°) | 0,45 mm (pinos e Z) |
| `lcd_16x2` | `/models/lcd_16x2.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.304 | 26,6 | GLB ativo (0 alertas; tela 16×2 I2C ao vivo) | 0,00 mm |
| `keypad_4x4` | `/models/keypad_4x4.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 668 | 15,1 | GLB ativo (0 alertas; 16 teclas clicáveis + legendas) | 0,00 mm |
| `robot_arm_3dof` | `/models/robot_arm_3dof.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.328 | 76,5 | GLB ativo (0 alertas; 4 juntas articuladas + garra) | 0,00 mm |

---

## 4. Auditoria Final, Otimização & Métricas (Subetapa E3)

- **Auditoria visual & serigrafia (`35/35` no navegador):** confirmados todos os 35 componentes em vistas isométricas e topo 2D (`?inspect=1` + bancada), sem bolinhas genéricas nos pinos (somente anel discreto de hover/ligação em `PartMesh3D.tsx`), sem defeitos geométricos e com ajustes finais de `getGlbSilkOverlay` (`src/scene/parts/pcbTextures.ts`) eliminando sobreposições em 18 modelos (`arduino_uno`, `arduino_mega` coluna dupla `D22..D53`, `arduino_nano`, `rpi_pico`/`rpi_pico_w`, `esp32_devkit`/`esp32_s3`, `rpi_sbc` header 40 pinos em 2 faixas, `servo`, `microsd_module`, `nrf24_radio`, `mpu6050`, `relay_5v`, `l298n_module`, `stepper_nema17`, `a4988`, `dht22`, `neopixel`, `regulator_7805` e `robot_arm_3dof`).
- **Alinhamento `<= 0,5 mm` (`35/35`):** alinhada a altura real da `breadboard` no catálogo (`6,2 mm`, `0,20 mm` máx. nos pinos) e recentrado `servo.glb` em Z (`-2,8 mm` no corpo, rabicho ligado ao shroud Dupont em `Z = +11 mm` e pivô do horn atualizado em `GlbDynamicLayer.tsx`, atingindo `0,35 mm` máx. e `0,00 mm` nos pinos). Reforçado no E2E `(g)` (`outOfToleranceCount === 0`).
- **Compressão Draco/Meshopt:** todos os 35 `.glb` já estão abaixo de `300 KB` (`15,1–273,6 KB`, total `2,29 MiB`), dispensando recompressão forçada e evitando qualquer requisição externa ao decodificador Draco em CDN (`0` requests Draco). `GltfPart.tsx` mantém `useGLTF(url, true)` (Draco + Meshopt prontos sob demanda para eventuais ativos futuros `> 300 KB`).
- **Carregamento sob demanda, cache & limpeza de GPU:** `useGLTF` baixa apenas os `.glb` dos tipos presentes na bancada (`4/4` no Exemplo 1) e reutiliza o cache em memória para instâncias repetidas (`0` downloads extras ao adicionar 2º LED, validado no E2E `(h)`). Adicionado `disposeClonedGltfMaterials` em `GltfPart.tsx` para liberar materiais clonados por instância (`GlbDynamicLayer.tsx`) ao desmontar sem tocar nos materiais compartilhados do cache.
- **FPS (Chromium headless SwiftShader, 1440×900) antes vs. depois** (otimização de `<ContactShadows frames={1} resolution={256}>` chaveado por layout + `dpr={[1, 2]}` em `SceneCanvas.tsx`):
  - Exemplo 1 (`Arduino Uno + Breadboard + Resistor + LED`): **`6,5 FPS → 8,7 FPS` (`+33,8%`)**.
  - Projeto multi-placa (`Gateway IoT: RPi SBC + ESP32 + Nano + LCD`): **`6,5 FPS → 8,5 FPS` (`+30,8%`)**.
- **Bundle de produção (`vite build`) antes vs. depois:**
  - `index.js`: `412,28 kB` (`118,09 kB` gzip) → `412,29 kB` (`118,10 kB` gzip) (`+0,01 kB`).
  - `SceneCanvas.js`: `29,08 kB` (`10,08 kB` gzip) → `29,25 kB` (`10,15 kB` gzip) (`+0,17 kB`).
  - `ProceduralPartBody.js`: `72,59 kB` (`15,80 kB` gzip) → `74,62 kB` (`16,32 kB` gzip) (`+2,03 kB`).
  - `three-core.js` (`688,32 kB`), `three-drei.js` (`462,93 kB`), `ModelInspectorPage.js` (`20,64 kB`), `simWorker.js` (`461,59 kB`) e `physics-rapier.js` lazy (`2.058,37 kB`): inalterados; `0` bytes de `.glb` embutidos no JS.
