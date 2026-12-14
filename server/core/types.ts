export type CompileBoard =
  | 'arduino_uno'
  | 'arduino_nano'
  | 'arduino_mega'
  | 'rpi_pico'
  | 'rpi_pico_w'
  | 'esp32_devkit'
  | 'esp32_s3';

export type CompileFormat = 'hex' | 'uf2' | 'bin' | 'wasm';

export interface BoardSpec {
  board: CompileBoard;
  fqbn: string | null;
  coreId: string | null;
  defaultFormat: CompileFormat;
  unsupportedReason?: string;
}

export const BOARD_SPECS: Record<CompileBoard, BoardSpec> = {
  arduino_uno: { board: 'arduino_uno', fqbn: 'arduino:avr:uno', coreId: 'arduino:avr', defaultFormat: 'hex' },
  arduino_nano: { board: 'arduino_nano', fqbn: 'arduino:avr:nano', coreId: 'arduino:avr', defaultFormat: 'hex' },
  arduino_mega: { board: 'arduino_mega', fqbn: 'arduino:avr:mega', coreId: 'arduino:avr', defaultFormat: 'hex' },
  rpi_pico: { board: 'rpi_pico', fqbn: 'rp2040:rp2040:rpipico', coreId: 'rp2040:rp2040', defaultFormat: 'uf2' },
  rpi_pico_w: { board: 'rpi_pico_w', fqbn: 'rp2040:rp2040:rpipicow', coreId: 'rp2040:rp2040', defaultFormat: 'uf2' },
  esp32_devkit: {
    board: 'esp32_devkit',
    fqbn: 'esp32:wasm:esp32_devkit',
    coreId: 'esp32-wasm',
    defaultFormat: 'wasm',
    unsupportedReason:
      'ESP32: toolchain Emscripten (em++/wasm-opt/python3) indisponível neste servidor; execute presets ou carregue um .wasm compilado fora do app.',
  },
  esp32_s3: {
    board: 'esp32_s3',
    fqbn: 'esp32:wasm:esp32_s3',
    coreId: 'esp32-wasm',
    defaultFormat: 'wasm',
    unsupportedReason:
      'ESP32-S3: toolchain Emscripten (em++/wasm-opt/python3) indisponível neste servidor; execute presets ou carregue um .wasm compilado fora do app.',
  },
};

export interface CompileRequest {
  board: CompileBoard;
  code: string;
  files?: Record<string, string>;
}

export interface CompileResult {
  binary: string;
  format: CompileFormat;
  hex?: string;
  stdout: string;
  cached: boolean;
  hash: string;
}

export type BoardCompilerFn = (
  code: string,
  files?: Record<string, string>,
) => Promise<{
  binary: string;
  format: CompileFormat;
  stdout: string;
}>;

export interface BoardCapability {
  available: boolean;
  fqbn: string | null;
  coreVersion?: string;
  supportsExtraFiles: boolean;
  reason?: string;
}

export interface CapabilitiesResponse {
  arduinoCliVersion: string | null;
  boards: Record<CompileBoard, BoardCapability>;
  /** Popular Arduino libraries validated/pre-warmed for ESP32-WASM/CLI builds on this server. */
  libraries?: string[];
}

export type ExecCommandFn = (
  cmd: string,
  args: string[],
  opts: { timeout: number },
) => Promise<{ stdout: string; stderr: string }>;
