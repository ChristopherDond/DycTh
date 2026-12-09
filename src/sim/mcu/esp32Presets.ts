/**
 * Generates genuine, self-contained Asyncify-compatible WebAssembly modules
 * that execute natively inside @hdevlop/esp32-wasm's Esp32Board runtime.
 */

function uleb(n: number): number[] {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
}

function sleb(n: number): number[] {
  const out: number[] = [];
  let v = n | 0;
  let more = true;
  while (more) {
    let b = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) {
      more = false;
    } else {
      b |= 0x80;
    }
    out.push(b);
  }
  return out;
}

function strBytes(s: string): number[] {
  const enc = new TextEncoder().encode(s);
  return [...uleb(enc.length), ...enc];
}

function section(id: number, payload: number[]): number[] {
  return [id, ...uleb(payload.length), ...payload];
}

function f64Const(val: number): number[] {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, val, true);
  return [0x44, ...new Uint8Array(buf)];
}

function encodeBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/**
 * Builds an Asyncify-enabled ESP32 WASM sketch with a step-state machine inside esp_run.
 * Imports:
 *  0: env.pin_mode(i32, i32) -> void
 *  1: env.pin_write(i32, i32) -> void
 *  2: env.pin_read(i32) -> i32
 *  3: env.adc_read(i32, i32) -> i32
 *  4: env.ledc_attach(i32, i32, i32, i32) -> i32
 *  5: env.ledc_write(i32, i32) -> i32
 *  6: env.tone(i32, i32, f64) -> void
 *  7: env.no_tone(i32) -> void
 *  8: env.serial_write(i32, i32, i32) -> i32
 *  9: env.time_advance(f64, i32) -> void
 */
function buildEsp32Wasm(
  buildRunBody: (helpers: {
    getAsyncState: () => number[];
    stopRewind: () => number[];
    getStep: () => number[];
    setStep: (n: number) => number[];
    getTmp: () => number[];
    setTmp: () => number[];
    callPinMode: (pin: number, mode: number) => number[];
    callPinWrite: (pin: number, val: number) => number[];
    callPinRead: (pin: number) => number[];
    callAdcRead: (pin: number) => number[];
    callLedcAttach: (pin: number, freq: number, bits: number) => number[];
    callLedcWriteFromTmp: (pin: number) => number[];
    callTone: (pin: number, freq: number, durMs: number) => number[];
    callNoTone: (pin: number) => number[];
    callSerialWrite: (ptr: number, len: number) => number[];
    callDelayUs: (us: number) => number[];
    checkUnwindReturn: (nextStep: number) => number[];
  }) => number[],
  dataSegments: Array<{ offset: number; bytes: number[] }> = [],
): string {
  // Types:
  // 0: () -> void
  // 1: (i32) -> void
  // 2: () -> i32
  // 3: (i32, i32) -> void
  // 4: (i32) -> i32
  // 5: (i32, i32) -> i32
  // 6: (i32, i32, i32, i32) -> i32
  // 7: (i32, i32, f64) -> void
  // 8: (i32, i32, i32) -> i32
  // 9: (f64, i32) -> void
  const types = [
    [0x60, 0, 0],
    [0x60, 1, 0x7f, 0],
    [0x60, 0, 1, 0x7f],
    [0x60, 2, 0x7f, 0x7f, 0],
    [0x60, 1, 0x7f, 1, 0x7f],
    [0x60, 2, 0x7f, 0x7f, 1, 0x7f],
    [0x60, 4, 0x7f, 0x7f, 0x7f, 0x7f, 1, 0x7f],
    [0x60, 3, 0x7f, 0x7f, 0x7c, 0],
    [0x60, 3, 0x7f, 0x7f, 0x7f, 1, 0x7f],
    [0x60, 2, 0x7c, 0x7f, 0],
  ];
  const typeSec = section(1, [...uleb(types.length), ...types.flat()]);

  const imports: Array<[string, number]> = [
    ['pin_mode', 3],
    ['pin_write', 3],
    ['pin_read', 4],
    ['adc_read', 5],
    ['ledc_attach', 6],
    ['ledc_write', 5],
    ['tone', 7],
    ['no_tone', 1],
    ['serial_write', 8],
    ['time_advance', 9],
  ];
  const importPayload = [
    ...uleb(imports.length),
    ...imports.flatMap(([name, typeIdx]) => [
      ...strBytes('env'),
      ...strBytes(name),
      0x00,
      ...uleb(typeIdx),
    ]),
  ];
  const importSec = section(2, importPayload);

  // Defined functions (indices 10..16):
  // 10: esp_asyncify_data () -> i32 (type 2)
  // 11: asyncify_get_state () -> i32 (type 2)
  // 12: asyncify_start_unwind (i32) -> void (type 1)
  // 13: asyncify_stop_unwind () -> void (type 0)
  // 14: asyncify_start_rewind (i32) -> void (type 1)
  // 15: asyncify_stop_rewind () -> void (type 0)
  // 16: esp_run () -> void (type 0)
  const funcTypeIndices = [2, 2, 1, 0, 1, 0, 0];
  const funcSec = section(3, [...uleb(funcTypeIndices.length), ...funcTypeIndices]);

  // Memory: 2 pages (128 KB)
  const memSec = section(5, [0x01, 0x00, 0x02]);

  // Globals:
  // 0: mut i32 asyncState (0=normal, 1=unwinding, 2=rewinding)
  // 1: mut i32 stepIndex
  // 2: mut i32 tmpVal
  const globalSec = section(6, [
    0x03,
    0x7f, 0x01, 0x41, 0x00, 0x0b,
    0x7f, 0x01, 0x41, 0x00, 0x0b,
    0x7f, 0x01, 0x41, 0x00, 0x0b,
  ]);

  const exportsList: Array<[string, number, number]> = [
    ['memory', 0x02, 0],
    ['esp_asyncify_data', 0x00, 10],
    ['asyncify_get_state', 0x00, 11],
    ['asyncify_start_unwind', 0x00, 12],
    ['asyncify_stop_unwind', 0x00, 13],
    ['asyncify_start_rewind', 0x00, 14],
    ['asyncify_stop_rewind', 0x00, 15],
    ['esp_run', 0x00, 16],
  ];
  const exportSec = section(7, [
    ...uleb(exportsList.length),
    ...exportsList.flatMap(([name, kind, idx]) => [...strBytes(name), kind, ...uleb(idx)]),
  ]);

  const i32Const = (v: number) => [0x41, ...sleb(v)];
  const helpers = {
    getAsyncState: () => [0x23, 0x00],
    stopRewind: () => [0x10, 15],
    getStep: () => [0x23, 0x01],
    setStep: (n: number) => [...i32Const(n), 0x24, 0x01],
    getTmp: () => [0x23, 0x02],
    setTmp: () => [0x24, 0x02],
    callPinMode: (pin: number, mode: number) => [...i32Const(pin), ...i32Const(mode), 0x10, 0],
    callPinWrite: (pin: number, val: number) => [...i32Const(pin), ...i32Const(val), 0x10, 1],
    callPinRead: (pin: number) => [...i32Const(pin), 0x10, 2],
    callAdcRead: (pin: number) => [...i32Const(pin), ...i32Const(0), 0x10, 3],
    callLedcAttach: (pin: number, freq: number, bits: number) => [
      ...i32Const(pin),
      ...i32Const(freq),
      ...i32Const(bits),
      ...i32Const(-1),
      0x10, 4,
      0x1a, // drop
    ],
    callLedcWriteFromTmp: (pin: number) => [...i32Const(pin), 0x23, 0x02, 0x10, 5, 0x1a],
    callTone: (pin: number, freq: number, durMs: number) => [
      ...i32Const(pin),
      ...i32Const(freq),
      ...f64Const(durMs),
      0x10, 6,
    ],
    callNoTone: (pin: number) => [...i32Const(pin), 0x10, 7],
    callSerialWrite: (ptr: number, len: number) => [
      ...i32Const(0),
      ...i32Const(ptr),
      ...i32Const(len),
      0x10, 8,
      0x1a,
    ],
    callDelayUs: (us: number) => [...f64Const(us), ...i32Const(1), 0x10, 9],
    // If asyncState == 1 (unwinding), set step = nextStep and return from esp_run!
    checkUnwindReturn: (nextStep: number) => [
      0x23, 0x00,
      0x41, 0x01,
      0x46, // i32.eq
      0x04, 0x40, // if
      ...i32Const(nextStep),
      0x24, 0x01, // global.set stepIndex
      0x0f, // return
      0x0b, // end if
    ],
  };

  // Asyncify buffer placed at address 1024
  const ASYNC_PTR = 1024;
  const body10 = [0x00, ...i32Const(ASYNC_PTR), 0x0b]; // esp_asyncify_data
  const body11 = [0x00, 0x23, 0x00, 0x0b]; // asyncify_get_state
  const body12 = [0x00, ...i32Const(1), 0x24, 0x00, 0x0b]; // start_unwind
  const body13 = [0x00, ...i32Const(0), 0x24, 0x00, 0x0b]; // stop_unwind
  const body14 = [0x00, ...i32Const(2), 0x24, 0x00, 0x0b]; // start_rewind
  const body15 = [0x00, ...i32Const(0), 0x24, 0x00, 0x0b]; // stop_rewind
  const body16 = [0x00, ...buildRunBody(helpers), 0x0b]; // esp_run

  const bodies = [body10, body11, body12, body13, body14, body15, body16];
  const codeSec = section(10, [
    ...uleb(bodies.length),
    ...bodies.flatMap((b) => [...uleb(b.length), ...b]),
  ]);

  const dataSec =
    dataSegments.length > 0
      ? section(11, [
          ...uleb(dataSegments.length),
          ...dataSegments.flatMap((seg) => [
            0x00,
            ...i32Const(seg.offset),
            0x0b,
            ...uleb(seg.bytes.length),
            ...seg.bytes,
          ]),
        ])
      : [];

  const wasm = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, // \0asm
    0x01, 0x00, 0x00, 0x00, // version 1
    ...typeSec,
    ...importSec,
    ...funcSec,
    ...memSec,
    ...globalSec,
    ...exportSec,
    ...codeSec,
    ...dataSec,
  ]);
  return encodeBase64(wasm);
}

/**
 * ESP32 Preset 1: Blink GPIO2 (built-in LED) & GPIO4 + Serial.println("ESP32 ON/OFF")
 */
function buildEsp32BlinkBase64(): string {
  const onStr = Array.from(new TextEncoder().encode('ESP32 ON\n'));
  const offStr = Array.from(new TextEncoder().encode('ESP32 OFF\n'));

  return buildEsp32Wasm(
    (h) => [
      // If rewinding, clear rewind flag
      ...h.getAsyncState(),
      0x41, 0x02, 0x46, // == 2
      0x04, 0x40, ...h.stopRewind(), 0x0b,

      // Main infinite loop
      0x03, 0x40, // loop
        // Step 0: setup pinMode + set HIGH
        ...h.getStep(), 0x41, 0x00, 0x46,
        0x04, 0x40,
          ...h.callPinMode(2, 2), // OUTPUT=2
          ...h.callPinMode(4, 2),
          ...h.callPinWrite(2, 1),
          ...h.callPinWrite(4, 1),
          ...h.callSerialWrite(2048, onStr.length),
          ...h.callDelayUs(200_000),
          ...h.checkUnwindReturn(1),
          ...h.setStep(1),
        0x0b,

        // Step 1: set LOW + delay
        ...h.getStep(), 0x41, 0x01, 0x46,
        0x04, 0x40,
          ...h.callPinWrite(2, 0),
          ...h.callPinWrite(4, 0),
          ...h.callSerialWrite(2080, offStr.length),
          ...h.callDelayUs(200_000),
          ...h.checkUnwindReturn(0),
          ...h.setStep(0),
        0x0b,
      0x0c, 0x00, // br 0 (repeat loop)
      0x0b, // end loop
    ],
    [
      { offset: 2048, bytes: onStr },
      { offset: 2080, bytes: offStr },
    ],
  );
}

/**
 * ESP32 Preset 2: Potentiometer G34 (ADC) -> LED PWM on G4 + Buzzer alert on G25 when ADC > 2048
 */
function buildEsp32DimmerAlertBase64(): string {
  const highStr = Array.from(new TextEncoder().encode('ALERT ADC>50%\n'));
  return buildEsp32Wasm(
    (h) => [
      ...h.getAsyncState(),
      0x41, 0x02, 0x46,
      0x04, 0x40, ...h.stopRewind(), 0x0b,

      // Setup once if step == 0
      ...h.getStep(), 0x41, 0x00, 0x46,
      0x04, 0x40,
        ...h.callPinMode(2, 2),
        ...h.callPinMode(34, 1), // INPUT=1
        ...h.callLedcAttach(4, 5000, 12), // 12-bit PWM (0..4095)
        ...h.setStep(1),
      0x0b,

      0x03, 0x40,
        ...h.callAdcRead(34),
        ...h.checkUnwindReturn(1),
        ...h.setTmp(), // tmp = adcRead(34) (0..4095)
        ...h.callLedcWriteFromTmp(4),
        // If tmp > 2048 -> LED2 ON + tone(25, 880Hz)
        ...h.getTmp(), 0x41, ...sleb(2048), 0x4a, // i32.gt_s
        0x04, 0x40,
          ...h.callPinWrite(2, 1),
          ...h.callTone(25, 880, 0),
          ...h.callSerialWrite(2048, highStr.length),
        0x05, // else
          ...h.callPinWrite(2, 0),
          ...h.callNoTone(25),
        0x0b,
        ...h.callDelayUs(30_000),
        ...h.checkUnwindReturn(1),
      0x0c, 0x00,
      0x0b,
    ],
    [{ offset: 2048, bytes: highStr }],
  );
}

export const ESP32_PRESETS = {
  blink: {
    id: 'esp32-blink',
    name: 'ESP32 Blink G2 & G4',
    binarySource: 'handwritten' as const,
    wasmBase64: buildEsp32BlinkBase64(),
    code: `// ESP32 DevKit (@hdevlop/esp32-wasm)
void setup() {
  pinMode(2, OUTPUT);
  pinMode(4, OUTPUT);
  Serial.begin(115200);
}
void loop() {
  digitalWrite(2, HIGH); digitalWrite(4, HIGH);
  Serial.println("ESP32 ON");
  delay(200);
  digitalWrite(2, LOW); digitalWrite(4, LOW);
  Serial.println("ESP32 OFF");
  delay(200);
}`,
  },
  dimmerAlert: {
    id: 'esp32-dimmer',
    name: 'ESP32 Potenciômetro G34 → PWM G4 + Buzzer G25',
    binarySource: 'handwritten' as const,
    wasmBase64: buildEsp32DimmerAlertBase64(),
    code: `// ESP32: Lê potenciômetro em G34, controla brilho PWM em G4 e toca Buzzer em G25 > 50%
void setup() {
  pinMode(2, OUTPUT);
  ledcAttach(4, 5000, 12);
}
void loop() {
  int val = analogRead(34);
  ledcWrite(4, val);
  if (val > 2048) {
    digitalWrite(2, HIGH);
    tone(25, 880);
  } else {
    digitalWrite(2, LOW);
    noTone(25);
  }
  delay(30);
}`,
  },
};
