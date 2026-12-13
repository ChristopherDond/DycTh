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

> Status (**E1**): os `9` modelos do Lote 1 (`arduino_uno`..`breadboard`) foram gerados localmente via **sculta-3d** (`0.4.6`) e validados em `?inspect=1`. Todos os demais `26` componentes permanecem com fallback procedural ativo até a subetapa E2.

| Tipo (`ComponentType`) | Arquivo esperado | Origem | Licença | Data | Triângulos | Tamanho (KB) | Status | Desvio máx. |
|---|---|---|---|---|---:|---:|---|---:|
| `arduino_uno` | `/models/arduino_uno.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 4.632 | 228,6 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `arduino_nano` | `/models/arduino_nano.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.284 | 124,3 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `arduino_mega` | `/models/arduino_mega.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 5.054 | 236,2 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `rpi_pico` | `/models/rpi_pico.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.440 | 121,3 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `rpi_pico_w` | `/models/rpi_pico_w.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.644 | 130,3 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `esp32_devkit` | `/models/esp32_devkit.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.892 | 103,0 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `esp32_s3` | `/models/esp32_s3.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 1.884 | 101,0 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `rpi_sbc` | `/models/rpi_sbc.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 2.602 | 120,2 | GLB ativo (0 alertas) | 0,00 mm (pinos) |
| `breadboard` | `/models/breadboard.glb` | `sculta-3d` 0.4.6 | GPL-3.0-or-later (saída própria) | 2026-12-13 | 5.124 | 273,6 | GLB ativo (`Altura Y: 3,80 mm` intencional; furos a `6 mm`) | 0,20 mm (pinos) |
| `led` | `/models/led.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `resistor` | `/models/resistor.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `button` | `/models/button.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `potentiometer` | `/models/potentiometer.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `buzzer` | `/models/buzzer.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `servo` | `/models/servo.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `hcsr04` | `/models/hcsr04.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `ir_sensor` | `/models/ir_sensor.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `robot_chassis` | `/models/robot_chassis.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `battery_5v` | `/models/battery_5v.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `battery_lipo` | `/models/battery_lipo.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `regulator_7805` | `/models/regulator_7805.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `microsd_module` | `/models/microsd_module.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `nrf24_radio` | `/models/nrf24_radio.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `oled_ssd1306` | `/models/oled_ssd1306.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `mpu6050` | `/models/mpu6050.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `ldr` | `/models/ldr.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `neopixel` | `/models/neopixel.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `relay_5v` | `/models/relay_5v.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `l298n_module` | `/models/l298n_module.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `stepper_nema17` | `/models/stepper_nema17.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `a4988` | `/models/a4988.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `dht22` | `/models/dht22.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `lcd_16x2` | `/models/lcd_16x2.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `keypad_4x4` | `/models/keypad_4x4.glb` | — | — | — | — | — | Procedural (pendente) | — |
| `robot_arm_3dof` | `/models/robot_arm_3dof.glb` | — | — | — | — | — | Procedural (pendente) | — |
