/**
 * Tiny ARM Thumb-1 instruction emitter for real RP2040 presets executed on rp2040js.
 * Emits raw little-endian 16-bit Thumb opcodes + 32-bit literal pool.
 */
function encodeBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

// Thumb-1 helpers (all 16-bit instructions)
const movs = (rd: number, imm8: number) => 0x2000 | (rd << 8) | (imm8 & 0xff);
const lsls = (rd: number, rm: number, imm5: number) => ((imm5 & 0x1f) << 6) | (rm << 3) | rd;
const str = (rt: number, rn: number, offsetWords = 0) => 0x6000 | ((offsetWords & 0x1f) << 6) | (rn << 3) | rt;
const ldr = (rt: number, rn: number, offsetWords = 0) => 0x6800 | ((offsetWords & 0x1f) << 6) | (rn << 3) | rt;
const ldrLit = (rt: number, wordOffsetFromAlignedPc: number) =>
  0x4800 | (rt << 8) | (wordOffsetFromAlignedPc & 0xff);
const subsImm = (rd: number, imm8: number) => 0x3800 | (rd << 8) | (imm8 & 0xff);
const tst = (rn: number, rm: number) => 0x4200 | (rm << 3) | rn;
const bCond = (cond: number, simm8: number) => 0xd000 | ((cond & 0xf) << 8) | (simm8 & 0xff);
const beq = (simm8: number) => bCond(0x0, simm8);
const bne = (simm8: number) => bCond(0x1, simm8);
const bUncond = (simm11: number) => 0xe000 | (simm11 & 0x7ff);
const nop = () => 0x46c0;

// RP2040 hardware register addresses
const IO_BANK0_BASE = 0x40014000;
const SIO_BASE = 0xd0000000;
const UART0_DR = 0x40034000;

interface LiteralEntry {
  instrIdx: number;
  rt: number;
  value: number;
}

class ThumbBuilder {
  words: number[] = [];
  literals: LiteralEntry[] = [];

  emit(...w: number[]) {
    this.words.push(...w);
  }

  movs(rd: number, imm8: number) {
    this.words.push(movs(rd, imm8));
  }

  str(rt: number, rn: number, offsetWords = 0) {
    this.words.push(str(rt, rn, offsetWords));
  }

  ldrConst(rt: number, value: number) {
    this.literals.push({ instrIdx: this.words.length, rt, value: value >>> 0 });
    this.words.push(0); // placeholder
  }

  finalize(): Uint8Array {
    // Align to 4-byte boundary for 32-bit literal pool
    if (this.words.length % 2 !== 0) this.words.push(nop());
    const poolStartByte = this.words.length * 2;
    const poolValues: number[] = [];

    for (const lit of this.literals) {
      let poolIdx = poolValues.indexOf(lit.value);
      if (poolIdx === -1) {
        poolIdx = poolValues.length;
        poolValues.push(lit.value);
      }
      const pcByte = ((lit.instrIdx * 2) + 4) & ~3;
      const targetByte = poolStartByte + poolIdx * 4;
      const wordOffset = (targetByte - pcByte) / 4;
      this.words[lit.instrIdx] = ldrLit(lit.rt, wordOffset);
    }

    const totalBytes = this.words.length * 2 + poolValues.length * 4;
    const out = new Uint8Array(totalBytes);
    const dv = new DataView(out.buffer);
    this.words.forEach((w, i) => dv.setUint16(i * 2, w, true));
    poolValues.forEach((v, i) => dv.setUint32(poolStartByte + i * 4, v, true));
    return out;
  }
}

/**
 * RP2040 Preset 1: Blink GP25 (onboard LED) + GP15 + UART0 serial heartbeat ("PICO OK\n")
 */
function buildPicoBlinkBase64(): string {
  const b = new ThumbBuilder();
  // Configure GP15 & GP25 FUNCSEL = 5 (SIO)
  b.ldrConst(0, IO_BANK0_BASE);
  b.movs(1, 5);
  // GP15_CTRL offset = 0x04 + 15*8 = 0x7c (word offset 31 -> fits in 0..31!)
  b.str(1, 0, 31);
  // GP25_CTRL offset = 0x04 + 25*8 = 0xcc -> use base + 0xcc
  b.ldrConst(0, IO_BANK0_BASE + 0xcc);
  b.str(1, 0, 0);

  // Enable GPIO_OE for GP15 and GP25 via SIO (offset 0x24 = GPIO_OE_SET = word 9)
  b.ldrConst(2, SIO_BASE);
  b.ldrConst(3, (1 << 15) | (1 << 25));
  b.str(3, 2, 9); // SIO + 0x24 = GPIO_OE_SET

  // UART0_DR in r4
  b.ldrConst(4, UART0_DR);

  const loopIdx = b.words.length;
  // Turn ON GP15 & GP25 (SIO + 0x14 = GPIO_OUT_SET = word 5)
  b.str(3, 2, 5);
  // Send "ON\n"
  for (const ch of [79, 78, 10]) {
    b.movs(5, ch);
    b.str(5, 4, 0);
  }
  // Delay ~150k cycles
  b.ldrConst(6, 50000);
  const d1 = b.words.length;
  b.emit(subsImm(6, 1));
  b.emit(bne(d1 - (b.words.length + 2)));

  // Turn OFF GP15 & GP25 (SIO + 0x18 = GPIO_OUT_CLR = word 6)
  b.str(3, 2, 6);
  for (const ch of [79, 70, 70, 10]) {
    b.movs(5, ch);
    b.str(5, 4, 0);
  }
  b.ldrConst(6, 50000);
  const d2 = b.words.length;
  b.emit(subsImm(6, 1));
  b.emit(bne(d2 - (b.words.length + 2)));

  b.emit(bUncond(loopIdx - (b.words.length + 2)));
  return encodeBase64(b.finalize());
}

/**
 * RP2040 Preset 2: Interactive Button GP14 -> LEDs GP15 & GP25 + UART0 ("BTN\n" / "REL\n")
 */
function buildPicoButtonBase64(): string {
  const b = new ThumbBuilder();
  b.ldrConst(0, IO_BANK0_BASE);
  b.movs(1, 5);
  b.str(1, 0, 29); // GP14_CTRL = 0x04 + 14*8 = 0x74 (word 29)
  b.str(1, 0, 31); // GP15_CTRL = 0x7c (word 31)
  b.ldrConst(0, IO_BANK0_BASE + 0xcc);
  b.str(1, 0, 0); // GP25_CTRL
  // Enable Input Buffer (IE bit 0x40) in PADS_BANK0 for GP14 (0x4001c000 + 0x04 + 14*4 = 0x4001c03c)
  b.ldrConst(0, 0x4001c03c);
  b.movs(1, 0x56);
  b.str(1, 0, 0);

  b.ldrConst(2, SIO_BASE);
  b.ldrConst(3, (1 << 15) | (1 << 25));
  b.str(3, 2, 9); // OE_SET GP15, GP25

  b.movs(4, 1);
  b.emit(lsls(4, 4, 14)); // r4 = 1 << 14 (GP14 mask)
  b.ldrConst(5, UART0_DR);

  const loopIdx = b.words.length;
  // Read SIO GPIO_IN (offset 0x04 = word 1)
  b.emit(ldr(6, 2, 1));
  b.emit(tst(6, 4));
  const offJumpIdx = b.words.length;
  b.emit(beq(0));

  // Pressed (HIGH): turn ON GP15 & GP25
  b.str(3, 2, 5);
  for (const ch of [66, 84, 78, 10]) {
    b.movs(7, ch);
    b.str(7, 5, 0);
  }
  const endIfIdx = b.words.length;
  b.emit(bUncond(0));

  const offAddr = b.words.length;
  b.words[offJumpIdx] = beq(offAddr - (offJumpIdx + 2));
  // Released (LOW): turn OFF GP15 & GP25
  b.str(3, 2, 6);

  const endIfAddr = b.words.length;
  b.words[endIfIdx] = bUncond(endIfAddr - (endIfIdx + 2));

  b.ldrConst(6, 20000);
  const d1 = b.words.length;
  b.emit(subsImm(6, 1));
  b.emit(bne(d1 - (b.words.length + 2)));
  b.emit(bUncond(loopIdx - (b.words.length + 2)));

  return encodeBase64(b.finalize());
}

export const RP2040_PRESETS = {
  blink: {
    id: 'pico-blink',
    name: 'Pico Blink GP15 & GP25',
    binarySource: 'handwritten' as const,
    binBase64: buildPicoBlinkBase64(),
    code: `// Raspberry Pi Pico (RP2040 ARM Cortex-M0+)
void setup() {
  pinMode(15, OUTPUT);
  pinMode(25, OUTPUT);
  Serial1.begin(115200);
}
void loop() {
  digitalWrite(15, HIGH); digitalWrite(25, HIGH);
  Serial1.println("ON");
  delay(150);
  digitalWrite(15, LOW); digitalWrite(25, LOW);
  Serial1.println("OFF");
  delay(150);
}`,
  },
  buttonLed: {
    id: 'pico-button',
    name: 'Pico Botão GP14 → LED GP15',
    binarySource: 'handwritten' as const,
    binBase64: buildPicoButtonBase64(),
    code: `// Raspberry Pi Pico: Botão em GP14 controla LED em GP15 e LED onboard GP25
void setup() {
  pinMode(14, INPUT);
  pinMode(15, OUTPUT);
  pinMode(25, OUTPUT);
}
void loop() {
  bool pressed = digitalRead(14);
  digitalWrite(15, pressed);
  digitalWrite(25, pressed);
  delay(20);
}`,
  },
};
