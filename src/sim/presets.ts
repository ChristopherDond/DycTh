import { GENERATED_PRESET_BINARIES } from './generated/presetBinaries';

export type BinarySource = 'compiled' | 'handwritten';

export interface FirmwarePreset {
  id: string;
  name: string;
  description: string;
  inoSource: string;
  hex: string;
  handwrittenHex: string;
  binarySource: BinarySource;
  sourceHash?: string;
}

function makeAvrPreset(
  id: string,
  name: string,
  description: string,
  inoSource: string,
  handwrittenHex: string,
): FirmwarePreset {
  const generated = GENERATED_PRESET_BINARIES[id];
  if (generated?.hex) {
    return { id, name, description, inoSource, hex: generated.hex, handwrittenHex, binarySource: 'compiled', sourceHash: generated.sourceHash };
  }
  return { id, name, description, inoSource, hex: handwrittenHex, handwrittenHex, binarySource: 'handwritten' };
}

/**
 * Tiny AVR opcode emitter + Intel HEX encoder for built-in ATmega328P presets.
 * Produces real 16-bit AVR machine instructions executed cycle-by-cycle by avr8js.
 */
function wordsToIntelHex(words: number[]): string {
  const bytes: number[] = [];
  for (const w of words) {
    bytes.push(w & 0xff, (w >> 8) & 0xff);
  }
  const lines: string[] = [];
  for (let addr = 0; addr < bytes.length; addr += 16) {
    const chunk = bytes.slice(addr, addr + 16);
    const len = chunk.length;
    const hi = (addr >> 8) & 0xff;
    const lo = addr & 0xff;
    let sum = len + hi + lo;
    const dataHex = chunk
      .map((b) => {
        sum += b;
        return b.toString(16).padStart(2, '0').toUpperCase();
      })
      .join('');
    const csum = ((-sum) & 0xff).toString(16).padStart(2, '0').toUpperCase();
    lines.push(
      `:${len.toString(16).padStart(2, '0').toUpperCase()}${addr.toString(16).padStart(4, '0').toUpperCase()}00${dataHex}${csum}`,
    );
  }
  lines.push(':00000001FF');
  return lines.join('\n');
}

// AVR instruction encoders (ATmega328P)
const ldi = (r: number, k: number) => 0xe000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 0x0f);
const out = (a: number, r: number) => 0xb800 | ((a & 0x30) << 5) | (r << 4) | (a & 0x0f);
const sts = (addr: number, r: number) => [0x9200 | (r << 4), addr];
const lds = (r: number, addr: number) => [0x9000 | (r << 4), addr];
const sbi = (a: number, b: number) => 0x9a00 | (a << 3) | b;
const cbi = (a: number, b: number) => 0x9800 | (a << 3) | b;
const sbis = (a: number, b: number) => 0x9b00 | (a << 3) | b;
const sbic = (a: number, b: number) => 0x9900 | (a << 3) | b;
const sbrs = (r: number, b: number) => 0xfe00 | (r << 4) | b;
const sbrc = (r: number, b: number) => 0xfc00 | (r << 4) | b;
const PIND = 0x09;
const inc = (r: number) => 0x9403 | (r << 4);
const dec = (r: number) => 0x940a | (r << 4);
const subi = (r: number, k: number) => 0x5000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 0x0f);
const sbci = (r: number, k: number) => 0x4000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 0x0f);
const cpi = (r: number, k: number) => 0x3000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 0x0f);
const brne = (k: number) => 0xf401 | ((k & 0x7f) << 3);
const brcc = (k: number) => 0xf400 | ((k & 0x7f) << 3); // SH / >= unsigned
const brcs = (k: number) => 0xf000 | ((k & 0x7f) << 3); // LO / < unsigned
const rjmp = (k: number) => 0xc000 | (k & 0x0fff);
const rcall = (k: number) => 0xd000 | (k & 0x0fff);
const ret = () => 0x9508;
const inPort = (r: number, a: number) => 0xb000 | ((a & 0x30) << 5) | (r << 4) | (a & 0x0f);
const andi = (r: number, k: number) => 0x7000 | ((k & 0xf0) << 4) | ((r - 16) << 4) | (k & 0x0f);

// I/O register addresses (for IN/OUT/SBI/CBI)
const PINB = 0x03;
const DDRB = 0x04;
const PORTB = 0x05;
const PINC = 0x06;
const DDRC = 0x07;
const DDRD = 0x0a;
const PORTD = 0x0b;
const SPL = 0x3d;
const SPH = 0x3e;

// SRAM-mapped USART0 & ADC registers
const ADCL = 0x78;
const ADCH = 0x79;
const ADCSRA = 0x7a;
const ADMUX = 0x7c;
const UCSR0A = 0xc0;
const UCSR0B = 0xc1;
const UBRR0L = 0xc4;
const UDR0 = 0xc6;

function buildObstacleAvoiderHex(): string {
  const w: number[] = [];
  const emit = (...insts: (number | number[])[]) => {
    for (const i of insts) {
      if (Array.isArray(i)) w.push(...i);
      else w.push(i);
    }
  };

  // Init stack pointer (0x08FF)
  emit(ldi(16, 0xff), out(SPL, 16), ldi(16, 0x08), out(SPH, 16));
  // DDRD = 0b11110100 (PD2, PD4, PD5, PD6, PD7 outputs)
  emit(ldi(16, 0xf4), out(DDRD, 16));
  // DDRB = 0b00100011 (PB0, PB1, PB5 outputs; PB2 ECHO input)
  emit(ldi(16, 0x23), out(DDRB, 16));
  // USART0 9600 baud @ 16MHz: UBRR0L=103, UCSR0B=0x08 (TXEN0)
  emit(ldi(16, 103), sts(UBRR0L, 16), ldi(16, 0x08), sts(UCSR0B, 16));

  // Subroutines at end will be called via rcall; let's jump to main
  const mainJumpIdx = w.length;
  emit(rjmp(0));

  // Subroutine: txChar (r17 = char)
  const txCharAddr = w.length;
  emit(
    ...lds(18, UCSR0A),
    sbrs(18, 5), // UDRE0 = bit 5
    rjmp(-4),
    sts(UDR0, 17),
    ret(),
  );

  // Subroutine: delayUs10 (approx 10us @ 16MHz = 160 cycles -> 40 iters of 4 cycles)
  const delay10UsAddr = w.length;
  emit(ldi(18, 39), dec(18), brne(-2), ret());

  // Subroutine: delayMs50 (~50ms = 5000 * 10us)
  const delay50MsAddr = w.length;
  emit(
    ldi(20, 0x88), // 5000 = 0x1388
    ldi(21, 0x13),
    rcall(delay10UsAddr - (w.length + 3)),
    subi(20, 1),
    sbci(21, 0),
    brne(-4),
    ret(),
  );

  // Main loop start
  const mainAddr = w.length;
  w[mainJumpIdx] = rjmp(mainAddr - mainJumpIdx - 1);

  const loopAddr = w.length;
  // Pulse TRIG (PB1) HIGH for 10us then LOW
  emit(sbi(PORTB, 1));
  emit(rcall(delay10UsAddr - (w.length + 1)));
  emit(cbi(PORTB, 1));

  // Wait for ECHO (PB2) HIGH with timeout (r22:r23 = 3000)
  emit(ldi(22, 0xb8), ldi(23, 0x0b));
  const waitHighAddr = w.length;
  emit(sbis(PINB, 2));
  emit(rjmp(2));
  const jumpToMeasureIdx = w.length;
  emit(rjmp(0)); // ECHO is HIGH -> jump to measure
  emit(subi(22, 1));
  emit(sbci(23, 0));
  emit(brne(waitHighAddr - (w.length + 1)));
  // If timed out, treat as far (drive forward)
  const jumpFarIdx = w.length;
  emit(rjmp(0));

  // Measure ECHO HIGH duration in 10us steps (r24 = low, r25 = high)
  const measureAddr = w.length;
  w[jumpToMeasureIdx] = rjmp(measureAddr - jumpToMeasureIdx - 1);

  emit(ldi(24, 0), ldi(25, 0));
  const measLoopAddr = w.length;
  emit(sbic(PINB, 2));
  emit(rjmp(1));
  const doneMeasJumpIdx = w.length;
  emit(rjmp(0)); // ECHO went LOW -> done measuring
  emit(rcall(delay10UsAddr - (w.length + 1)));
  emit(inc(24));
  emit(brne(1));
  emit(inc(25));
  emit(cpi(25, 0x0a)); // cap at ~25ms
  emit(brcs(measLoopAddr - (w.length + 1)));

  const doneMeasAddr = w.length;
  w[doneMeasJumpIdx] = rjmp(doneMeasAddr - doneMeasJumpIdx - 1);

  // Compare duration < 230 (~0.40m): r25 == 0 && r24 < 230
  emit(cpi(25, 0), brne(0)); // placeholder if r25 != 0 -> far
  const farBranch1Idx = w.length - 1;
  emit(cpi(24, 230), brcc(0)); // placeholder if r24 >= 230 -> far
  const farBranch2Idx = w.length - 1;

  // OBSTACLE DETECTED: LED13 ON, Spin right (Left Rev: PD4=1, Right Fwd: PD7=1, ENA/ENB: PD5/PD6=1)
  emit(sbi(PORTB, 5));
  emit(cbi(PORTB, 0));
  emit(ldi(16, 0xf0)); // PD7|PD6|PD5|PD4
  emit(out(PORTD, 16));
  for (const ch of [79, 66, 83, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }
  const endIfJumpIdx = w.length;
  emit(rjmp(0));

  // CLEAR PATH (FAR): LED13 OFF, Drive forward (Left Fwd: PD2=1, Right Fwd: PD7=1, ENA/ENB: PD5/PD6=1)
  const farAddr = w.length;
  w[jumpFarIdx] = rjmp(farAddr - jumpFarIdx - 1);
  w[farBranch1Idx] = brne(farAddr - farBranch1Idx - 1);
  w[farBranch2Idx] = brcc(farAddr - farBranch2Idx - 1);

  emit(cbi(PORTB, 5));
  emit(cbi(PORTB, 0));
  emit(ldi(16, 0xe4)); // PD7|PD6|PD5|PD2
  emit(out(PORTD, 16));
  for (const ch of [70, 87, 68, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }

  const afterIfAddr = w.length;
  w[endIfJumpIdx] = rjmp(afterIfAddr - endIfJumpIdx - 1);

  // Delay ~50ms and repeat
  emit(rcall(delay50MsAddr - (w.length + 1)));
  emit(rjmp(loopAddr - (w.length + 1)));

  return wordsToIntelHex(w);
}

function buildLineFollowerHex(): string {
  const w: number[] = [];
  const emit = (...insts: (number | number[])[]) => {
    for (const i of insts) {
      if (Array.isArray(i)) w.push(...i);
      else w.push(i);
    }
  };

  emit(ldi(16, 0xff), out(SPL, 16), ldi(16, 0x08), out(SPH, 16));
  emit(ldi(16, 0xf4), out(DDRD, 16));
  emit(ldi(16, 0x23), out(DDRB, 16));
  emit(ldi(16, 0x00), out(DDRC, 16)); // PC0 (A0), PC1 (A1) inputs
  emit(ldi(16, 103), sts(UBRR0L, 16), ldi(16, 0x08), sts(UCSR0B, 16));

  const mainJumpIdx = w.length;
  emit(rjmp(0));

  const txCharAddr = w.length;
  emit(...lds(18, UCSR0A), sbrs(18, 5), rjmp(-4), sts(UDR0, 17), ret());

  const delay10MsAddr = w.length;
  emit(ldi(20, 40), ldi(21, 0xff), dec(21), brne(-2), dec(20), brne(-5), ret());

  const mainAddr = w.length;
  w[mainJumpIdx] = rjmp(mainAddr - mainJumpIdx - 1);

  const loopAddr = w.length;
  // Read PINC & 0x03 -> r19 (bit0=irLeft, bit1=irRight)
  emit(inPort(19, PINC));
  emit(andi(19, 0x03));

  // If r19 == 1 (only irLeft sees black line) -> turn left
  emit(cpi(19, 1));
  const notLeftIdx = w.length;
  emit(brne(0));
  emit(sbi(PORTB, 5));
  emit(cbi(PORTB, 0));
  emit(ldi(16, 0xf0)); // Left Rev (PD4), Right Fwd (PD7)
  emit(out(PORTD, 16));
  for (const ch of [76, 70, 84, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }
  const endLeftIdx = w.length;
  emit(rjmp(0));

  // Check r19 == 2 (only irRight sees black line) -> turn right
  const checkRightAddr = w.length;
  w[notLeftIdx] = brne(checkRightAddr - notLeftIdx - 1);
  emit(cpi(19, 2));
  const notRightIdx = w.length;
  emit(brne(0));
  emit(sbi(PORTB, 5));
  emit(sbi(PORTB, 0)); // PB0 = IN4 = 1 (Right Rev)
  emit(ldi(16, 0x64)); // Left Fwd (PD2), ENA/ENB (PD5/PD6)
  emit(out(PORTD, 16));
  for (const ch of [82, 71, 84, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }
  const endRightIdx = w.length;
  emit(rjmp(0));

  // Else (0 or 3) -> drive straight forward
  const straightAddr = w.length;
  w[notRightIdx] = brne(straightAddr - notRightIdx - 1);
  emit(cbi(PORTB, 5));
  emit(cbi(PORTB, 0));
  emit(ldi(16, 0xe4));
  emit(out(PORTD, 16));
  for (const ch of [70, 87, 68, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }

  const endBranchAddr = w.length;
  w[endLeftIdx] = rjmp(endBranchAddr - endLeftIdx - 1);
  w[endRightIdx] = rjmp(endBranchAddr - endRightIdx - 1);

  emit(rcall(delay10MsAddr - (w.length + 1)));
  emit(rjmp(loopAddr - (w.length + 1)));

  return wordsToIntelHex(w);
}

function buildMotorTestHex(): string {
  const w: number[] = [];
  const emit = (...insts: (number | number[])[]) => {
    for (const i of insts) {
      if (Array.isArray(i)) w.push(...i);
      else w.push(i);
    }
  };

  emit(ldi(16, 0xff), out(SPL, 16), ldi(16, 0x08), out(SPH, 16));
  emit(ldi(16, 0xf4), out(DDRD, 16));
  emit(ldi(16, 0x23), out(DDRB, 16));
  emit(ldi(16, 103), sts(UBRR0L, 16), ldi(16, 0x08), sts(UCSR0B, 16));

  const mainJumpIdx = w.length;
  emit(rjmp(0));

  const txCharAddr = w.length;
  emit(...lds(18, UCSR0A), sbrs(18, 5), rjmp(-4), sts(UDR0, 17), ret());

  // ~500ms delay
  const delay500MsAddr = w.length;
  emit(
    ldi(20, 20),
    ldi(21, 0xff),
    ldi(22, 0xff),
    dec(22),
    brne(-2),
    dec(21),
    brne(-5),
    dec(20),
    brne(-8),
    ret(),
  );

  const mainAddr = w.length;
  w[mainJumpIdx] = rjmp(mainAddr - mainJumpIdx - 1);

  const loopAddr = w.length;
  // Forward
  emit(cbi(PORTB, 5));
  emit(cbi(PORTB, 0));
  emit(ldi(16, 0xe4));
  emit(out(PORTD, 16));
  for (const ch of [70, 87, 68, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }
  emit(rcall(delay500MsAddr - (w.length + 1)));
  // Turn
  emit(sbi(PORTB, 5));
  emit(cbi(PORTB, 0));
  emit(ldi(16, 0xf0));
  emit(out(PORTD, 16));
  for (const ch of [84, 82, 78, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }
  emit(rcall(delay500MsAddr - (w.length + 1)));
  emit(rjmp(loopAddr - (w.length + 1)));

  return wordsToIntelHex(w);
}

function buildBlinkHex(): string {
  const w: number[] = [];
  const emit = (...insts: (number | number[])[]) => {
    for (const i of insts) {
      if (Array.isArray(i)) w.push(...i);
      else w.push(i);
    }
  };

  emit(ldi(16, 0xff), out(SPL, 16), ldi(16, 0x08), out(SPH, 16));
  emit(ldi(16, 0x20), out(DDRB, 16)); // PB5 (D13) output
  emit(ldi(16, 103), sts(UBRR0L, 16), ldi(16, 0x08), sts(UCSR0B, 16));

  const mainJumpIdx = w.length;
  emit(rjmp(0));

  const txCharAddr = w.length;
  emit(...lds(18, UCSR0A), sbrs(18, 5), rjmp(-4), sts(UDR0, 17), ret());

  const delay300MsAddr = w.length;
  emit(
    ldi(20, 12),
    ldi(21, 0xff),
    ldi(22, 0xff),
    dec(22),
    brne(-2),
    dec(21),
    brne(-5),
    dec(20),
    brne(-8),
    ret(),
  );

  const mainAddr = w.length;
  w[mainJumpIdx] = rjmp(mainAddr - mainJumpIdx - 1);

  const loopAddr = w.length;
  emit(sbi(PORTB, 5));
  for (const ch of [79, 78, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }
  emit(rcall(delay300MsAddr - (w.length + 1)));
  emit(cbi(PORTB, 5));
  for (const ch of [79, 70, 70, 10]) {
    emit(ldi(17, ch));
    emit(rcall(txCharAddr - (w.length + 1)));
  }
  emit(rcall(delay300MsAddr - (w.length + 1)));
  emit(rjmp(loopAddr - (w.length + 1)));

  return wordsToIntelHex(w);
}

function buildInteractiveLabHex(): string {
  const w: number[] = [];
  const emit = (...insts: (number | number[])[]) => {
    for (const i of insts) {
      if (Array.isArray(i)) w.push(...i);
      else w.push(i);
    }
  };

  emit(ldi(16, 0xff), out(SPL, 16), ldi(16, 0x08), out(SPH, 16));
  emit(ldi(16, 0x23), out(DDRB, 16)); // PB0 (D8 buzzer), PB1 (D9 servo), PB5 (D13 LED) outputs
  emit(ldi(16, 0x00), out(DDRD, 16)); // PD2 (D2 button) input
  emit(ldi(16, 0x60), sts(ADMUX, 16)); // AVCC ref, ADLAR=1, ADC0 (A0)
  emit(ldi(16, 0x87), sts(ADCSRA, 16)); // ADEN=1, prescaler 128

  const mainJumpIdx = w.length;
  emit(rjmp(0));

  // delay7Us (~112 cycles -> 28 iters of 4 cycles)
  const delay7UsAddr = w.length;
  emit(ldi(18, 27), dec(18), brne(-2), ret());

  // delay1Ms (~16000 cycles -> 4000 * 4 = 16 * 250 * 4)
  const delay1MsAddr = w.length;
  emit(
    ldi(20, 16),
    ldi(21, 250),
    dec(21),
    brne(-2),
    dec(20),
    brne(-5),
    ret(),
  );

  const mainAddr = w.length;
  w[mainJumpIdx] = rjmp(mainAddr - mainJumpIdx - 1);

  const loopAddr = w.length;
  // Start ADC conversion: ADCSRA = 0xc7 (ADEN | ADSC | presc 128)
  emit(ldi(16, 0xc7), sts(ADCSRA, 16));
  const waitAdcAddr = w.length;
  emit(...lds(16, ADCSRA));
  emit(sbrc(16, 6)); // skip if ADSC cleared
  emit(rjmp(waitAdcAddr - (w.length + 1)));
  emit(...lds(22, ADCL)); // read ADCL first (required before ADCH)
  emit(...lds(22, ADCH)); // r22 = 0..255

  // Servo pulse on PB1 (D9): HIGH for 600us (86 * 7us) + r22 * 7us (~600..2385us)
  emit(sbi(PORTB, 1));
  emit(ldi(23, 86));
  const basePulseLoop = w.length;
  emit(rcall(delay7UsAddr - (w.length + 1)));
  emit(dec(23));
  emit(brne(basePulseLoop - (w.length + 1)));

  emit(cpi(22, 0));
  const skipVarPulseIdx = w.length;
  emit(brne(1));
  emit(rjmp(0)); // placeholder if r22 == 0
  const varPulseLoop = w.length;
  emit(rcall(delay7UsAddr - (w.length + 1)));
  emit(dec(22));
  emit(brne(varPulseLoop - (w.length + 1)));
  const endPulseAddr = w.length;
  w[skipVarPulseIdx + 1] = rjmp(endPulseAddr - (skipVarPulseIdx + 1) - 1);
  emit(cbi(PORTB, 1));

  // Check Button D2 (PIND bit 2)
  emit(inPort(16, PIND));
  emit(andi(16, 0x04));
  const notPressedIdx = w.length;
  emit(brne(1));
  emit(rjmp(0)); // jump to released branch

  // Button pressed: LED13 ON + 9ms of ~500Hz buzzer tone on PB0 (D8)
  emit(sbi(PORTB, 5));
  emit(ldi(24, 9));
  const toneLoopAddr = w.length;
  emit(sbi(PORTB, 0));
  emit(rcall(delay1MsAddr - (w.length + 1)));
  emit(cbi(PORTB, 0));
  emit(rcall(delay1MsAddr - (w.length + 1)));
  emit(dec(24));
  emit(brne(toneLoopAddr - (w.length + 1)));
  const endBtnIdx = w.length;
  emit(rjmp(0));

  // Button released: LED13 OFF, PB0 LOW, 18ms idle delay
  const releasedAddr = w.length;
  w[notPressedIdx + 1] = rjmp(releasedAddr - (notPressedIdx + 1) - 1);
  emit(cbi(PORTB, 5));
  emit(cbi(PORTB, 0));
  emit(ldi(24, 18));
  const idleLoopAddr = w.length;
  emit(rcall(delay1MsAddr - (w.length + 1)));
  emit(dec(24));
  emit(brne(idleLoopAddr - (w.length + 1)));

  const endLoopAddr = w.length;
  w[endBtnIdx] = rjmp(endLoopAddr - endBtnIdx - 1);
  emit(rjmp(loopAddr - (w.length + 1)));

  return wordsToIntelHex(w);
}

function buildOledI2cHex(): string {
  const TWBR = 0xb8;
  const TWDR = 0xbb;
  const TWCR = 0xbc;
  const w: number[] = [];
  const emit = (...insts: (number | number[])[]) => {
    for (const i of insts) {
      if (Array.isArray(i)) w.push(...i);
      else w.push(i);
    }
  };

  // Init stack, PB5 (D13) output, TWI bitrate (100kHz @ 16MHz)
  emit(ldi(16, 0xff), out(SPL, 16), ldi(16, 0x08), out(SPH, 16));
  emit(ldi(16, 0x20), out(DDRB, 16), ldi(16, 72), ...sts(TWBR, 16));

  const mainJumpIdx = w.length;
  emit(rjmp(0));

  const waitAddr = w.length;
  emit(...lds(18, TWCR), sbrs(18, 7), rjmp(-4), ret());

  const sendAddr = w.length;
  emit(...sts(TWDR, 17), ldi(16, 0x84), ...sts(TWCR, 16), rcall(waitAddr - (w.length + 4)), ret());

  const delayMsAddr = w.length;
  emit(ldi(20, 40));
  const d1 = w.length;
  emit(ldi(21, 200));
  const d2 = w.length;
  emit(dec(21), brne(d2 - (w.length + 1)), dec(20), brne(d1 - (w.length + 1)), ret());

  w[mainJumpIdx] = rjmp(w.length - mainJumpIdx - 1);

  // Init SSD1306: [0x00, 0x20, 0x00, 0x21, 0, 127, 0x22, 0, 7, 0xAF]
  emit(ldi(16, 0xa4), ...sts(TWCR, 16), rcall(waitAddr - (w.length + 4)));
  emit(ldi(17, 0x78), rcall(sendAddr - (w.length + 2)));
  for (const cmd of [0x00, 0x20, 0x00, 0x21, 0, 127, 0x22, 0, 7, 0xaf]) {
    emit(ldi(17, cmd), rcall(sendAddr - (w.length + 2)));
  }
  emit(ldi(16, 0x94), ...sts(TWCR, 16));

  // Loop: toggle D13 and stream alternating bar patterns into 1024 GDDRAM bytes
  emit(ldi(22, 0xaa));
  const loopAddr = w.length;
  emit(ldi(16, 0xa4), ...sts(TWCR, 16), rcall(waitAddr - (w.length + 4)));
  emit(ldi(17, 0x78), rcall(sendAddr - (w.length + 2)));
  emit(ldi(17, 0x40), rcall(sendAddr - (w.length + 2)));
  emit(ldi(23, 64)); // 64 blocks x 16 bytes = 1024 bytes
  const blkLoop = w.length;
  emit(ldi(24, 16));
  const byteLoop = w.length;
  emit(0x2f16); // mov r17, r22
  emit(rcall(sendAddr - (w.length + 1)));
  emit(dec(24), brne(byteLoop - (w.length + 1)));
  emit(0x9560); // com r22 (toggle 0xAA <-> 0x55)
  emit(dec(23), brne(blkLoop - (w.length + 1)));
  emit(ldi(16, 0x94), ...sts(TWCR, 16));
  emit(sbi(PINB, 5)); // toggle D13
  emit(rcall(delayMsAddr - (w.length + 1)));
  emit(rjmp(loopAddr - (w.length + 1)));

  return wordsToIntelHex(w);
}

export const FIRMWARE_PRESETS: FirmwarePreset[] = [
  makeAvrPreset(
    'uno-blink',
    'Uno Blink (LED D13)',
    'Pisca o pino D13 e imprime ON/OFF na Serial.',
    `void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  digitalWrite(13, HIGH); Serial.println("ON");
  delay(300);
  digitalWrite(13, LOW);  Serial.println("OFF");
  delay(300);
}`,
    buildBlinkHex(),
  ),
  makeAvrPreset(
    'uno-interactive',
    'Uno Interativo (Pot A0→Servo D9, Botão D2→Buzzer D8)',
    'Potenciômetro em A0 gira Servo em D9 (0°–180°); Botão em D2 aciona Buzzer D8 e LED D13.',
    `void setup() {
  pinMode(2, INPUT);
  pinMode(8, OUTPUT);
  pinMode(9, OUTPUT);
  pinMode(13, OUTPUT);
}
void loop() {
  int val = analogRead(A0);
  int us = map(val, 0, 1023, 600, 2385);
  digitalWrite(9, HIGH);
  delayMicroseconds(us);
  digitalWrite(9, LOW);
  delayMicroseconds(20000 - us);
  if (digitalRead(2)) {
    digitalWrite(13, HIGH);
    tone(8, 500);
  } else {
    digitalWrite(13, LOW);
    noTone(8);
  }
}`,
    buildInteractiveLabHex(),
  ),
  makeAvrPreset(
    'obstacle-avoider',
    'Obstacle Avoider (HC-SR04)',
    'Anda para frente, lê o ultrassônico em D9/D10 e gira ao detectar obstáculo < 0.40m.',
    `// Pinos: IN1=2, IN2=4, ENA=5 | IN3=7, IN4=8, ENB=6 | TRIG=9, ECHO=10
void setup() {
  const int pins[] = {2, 4, 5, 6, 7, 8, 9, 13};
  for (int p : pins) pinMode(p, OUTPUT);
  pinMode(10, INPUT);
  Serial.begin(9600);
}
void loop() {
  digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW);
  long distCm = pulseIn(10, HIGH, 30000) / 58;
  digitalWrite(5, HIGH); digitalWrite(6, HIGH);
  if (distCm > 0 && distCm < 40) {
    digitalWrite(13, HIGH);
    digitalWrite(2, LOW);  digitalWrite(4, HIGH);
    digitalWrite(7, HIGH); digitalWrite(8, LOW);
    Serial.println("OBS");
  } else {
    digitalWrite(13, LOW);
    digitalWrite(2, HIGH); digitalWrite(4, LOW);
    digitalWrite(7, HIGH); digitalWrite(8, LOW);
    Serial.println("FWD");
  }
  delay(50);
}`,
    buildObstacleAvoiderHex(),
  ),
  makeAvrPreset(
    'line-follower',
    'Line Follower (2× IR A0/A1)',
    'Segue a faixa preta usando sensores IR em A0 (esq) e A1 (dir).',
    `// Pinos IR: A0 (Esq), A1 (Dir) | HIGH = linha preta detectada
void setup() {
  const int pins[] = {2, 4, 5, 6, 7, 8, 13};
  for (int p : pins) pinMode(p, OUTPUT);
  pinMode(A0, INPUT); pinMode(A1, INPUT);
  Serial.begin(9600);
}
void loop() {
  bool irL = digitalRead(A0);
  bool irR = digitalRead(A1);
  digitalWrite(5, HIGH); digitalWrite(6, HIGH);
  if (irL && !irR) {
    digitalWrite(13, HIGH);
    digitalWrite(2, LOW);  digitalWrite(4, HIGH);
    digitalWrite(7, HIGH); digitalWrite(8, LOW);
    Serial.println("LFT");
  } else if (!irL && irR) {
    digitalWrite(13, HIGH);
    digitalWrite(2, HIGH); digitalWrite(4, LOW);
    digitalWrite(7, LOW);  digitalWrite(8, HIGH);
    Serial.println("RGT");
  } else {
    digitalWrite(13, LOW);
    digitalWrite(2, HIGH); digitalWrite(4, LOW);
    digitalWrite(7, HIGH); digitalWrite(8, LOW);
    Serial.println("FWD");
  }
  delay(10);
}`,
    buildLineFollowerHex(),
  ),
  makeAvrPreset(
    'motor-test',
    'Motor Test (Frente & Giro)',
    'Alterna entre andar para frente (FWD) e girar no eixo (TRN) sem usar sensores.',
    `void setup() {
  const int pins[] = {2, 4, 5, 6, 7, 8, 13};
  for (int p : pins) pinMode(p, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  digitalWrite(5, HIGH); digitalWrite(6, HIGH);
  digitalWrite(13, LOW);
  digitalWrite(2, HIGH); digitalWrite(4, LOW);
  digitalWrite(7, HIGH); digitalWrite(8, LOW);
  Serial.println("FWD");
  delay(500);
  digitalWrite(13, HIGH);
  digitalWrite(2, HIGH); digitalWrite(4, LOW);
  digitalWrite(7, LOW);  digitalWrite(8, HIGH);
  Serial.println("TRN");
  delay(500);
}`,
    buildMotorTestHex(),
  ),
  makeAvrPreset(
    'uno-oled-i2c',
    'Uno OLED SSD1306 (I2C A4/A5)',
    'Inicializa display OLED 0x3C via barramento TWI/I2C e desenha padrão gráfico ao vivo.',
    `#include <Wire.h>
void setup() {
  pinMode(13, OUTPUT);
  Wire.begin(); // SDA=A4, SCL=A5
  const uint8_t initCmds[] = {0x00, 0x20, 0x00, 0x21, 0, 127, 0x22, 0, 7, 0xAF};
  Wire.beginTransmission(0x3C);
  for (uint8_t c : initCmds) Wire.write(c);
  Wire.endTransmission();
}
void loop() {
  uint8_t pattern = 0xAA;
  for (uint8_t blk = 0; blk < 64; blk++) {
    Wire.beginTransmission(0x3C);
    Wire.write(0x40);
    for (uint8_t i = 0; i < 16; i++) Wire.write(pattern);
    Wire.endTransmission();
    pattern ^= 0xFF;
  }
  digitalWrite(13, !digitalRead(13));
  delay(200);
}`,
    buildOledI2cHex(),
  ),
];
