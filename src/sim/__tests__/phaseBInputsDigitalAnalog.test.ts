import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { validateProject } from '../../projects/projectSchema';
import { AnalogTransientEngine } from '../analogTransient';
import { solveCircuit } from '../circuitSolver';
import { eval74xxGate, rotaryEncoderQuadrature, ShiftReg74hc165, ShiftReg74hc595 } from '../digitalLogic';
import { buildCircuitGraph } from '../solver/graph';

const mkComp = (
  id: string,
  type: PlacedComponent['type'],
  props?: PlacedComponent['props'],
): PlacedComponent => ({
  id,
  type,
  label: id,
  position: [0, 0, 0],
  rotationY: 0,
  props,
});

const mkWire = (
  id: string,
  fromComponentId: string,
  fromPinId: string,
  toComponentId: string,
  toPinId: string,
): WireConnection => ({
  id,
  fromComponentId,
  fromPinId,
  toComponentId,
  toPinId,
  color: '#22c55e',
});

describe('Phase B3 & B4: Inputs, Actuators, Digital ICs, AMS1117 & Analog Transient', () => {
  it('B3: joystick XY+SW, KY-040 rotary encoder quadrature, 8-way DIP switch, 2-ch relay, and TB6612FNG + DC motor', () => {
    expect([0, 1, 2, 3].map(rotaryEncoderQuadrature)).toEqual([
      { clk: true, dt: true },
      { clk: false, dt: true },
      { clk: false, dt: false },
      { clk: true, dt: false },
    ]);

    const comps: PlacedComponent[] = [
      mkComp('uno', 'arduino_uno'),
      mkComp('joy', 'joystick', { joyX: 1, joyY: -0.5, pressed: true }),
      mkComp('enc', 'rotary_encoder', { encoderSteps: 2 }),
      mkComp('dip', 'dip_switch_8', { dipBits: 0b00000101 }),
      mkComp('r2', 'relay_2ch'),
      mkComp('tb', 'tb6612fng'),
      mkComp('mot', 'dc_motor'),
    ];
    const wires: WireConnection[] = [
      mkWire('w1', 'uno', '5V', 'joy', 'VCC'),
      mkWire('w2', 'uno', 'GND', 'joy', 'GND'),
      mkWire('w3', 'joy', 'VRX', 'uno', 'A0'),
      mkWire('w4', 'joy', 'VRY', 'uno', 'A1'),
      mkWire('w5', 'joy', 'SW', 'uno', 'D2'),
      mkWire('w6', 'uno', '5V', 'enc', 'VCC'),
      mkWire('w7', 'uno', 'GND', 'enc', 'GND'),
      mkWire('w8', 'enc', 'CLK', 'uno', 'D3'),
      mkWire('w9', 'enc', 'DT', 'uno', 'D4'),
      // DIP switch ch1 closed, ch2 open
      mkWire('w10', 'uno', '5V', 'dip', 'A1'),
      mkWire('w11', 'dip', 'B1', 'uno', 'D5'),
      mkWire('w12', 'uno', '5V', 'dip', 'A2'),
      mkWire('w13', 'dip', 'B2', 'uno', 'D6'),
      // 2-ch relay: ch1 energized, ch2 idle
      mkWire('w14', 'uno', '5V', 'r2', 'VCC'),
      mkWire('w15', 'uno', 'GND', 'r2', 'GND'),
      mkWire('w16', 'uno', '5V', 'r2', 'IN1'),
      mkWire('w17', 'uno', 'GND', 'r2', 'IN2'),
      // TB6612FNG driving DC motor forward
      mkWire('w18', 'uno', '5V', 'tb', 'VM'),
      mkWire('w19', 'uno', '5V', 'tb', 'VCC'),
      mkWire('w20', 'uno', 'GND', 'tb', 'GND'),
      mkWire('w21', 'uno', '5V', 'tb', 'STBY'),
      mkWire('w22', 'uno', '5V', 'tb', 'AIN1'),
      mkWire('w23', 'uno', 'GND', 'tb', 'AIN2'),
      mkWire('w24', 'uno', '5V', 'tb', 'PWMA'),
      mkWire('w25', 'tb', 'AO1', 'mot', 'M+'),
      mkWire('w26', 'tb', 'AO2', 'mot', 'M-'),
    ];
    const solved = solveCircuit(comps, wires);
    expect(solved.mcuInputs.uno.A0.voltage).toBeCloseTo(5.0, 2);
    expect(solved.mcuInputs.uno.A1.voltage).toBeCloseTo(1.25, 2);
    expect(solved.mcuInputs.uno.D2.voltage).toBe(0); // SW pressed -> GND
    expect(solved.mcuInputs.uno.D3.high).toBe(false); // step 2 -> CLK=0, DT=0
    expect(solved.mcuInputs.uno.D4.high).toBe(false);
    expect(solved.mcuInputs.uno.D5.high).toBe(true); // DIP 1 closed
    expect(solved.mcuInputs.uno.D6).toBeUndefined(); // DIP 2 open -> floating
    expect(solved.relay2ChStates?.r2).toEqual([true, false]);
    expect(solved.dcMotorSpeeds?.mot).toBeGreaterThan(0.8);
  });

  it('B4a: 74HC595, 74HC165, 74HC00/04/08/32/86 logic gates, and AMS1117 3.3V regulator + thermal', () => {
    // 74HC595 shift & latch 0b10100101
    const sr595 = new ShiftReg74hc595();
    const targetByte = 0b10100101;
    for (let i = 7; i >= 0; i--) {
      const bit = ((targetByte >> i) & 1) !== 0;
      sr595.step({ ds: bit, shcp: false, stcp: false, mrLow: false, oeLow: true });
      sr595.step({ ds: bit, shcp: true, stcp: false, mrLow: false, oeLow: true });
    }
    const latched = sr595.step({ ds: false, shcp: false, stcp: true, mrLow: false, oeLow: true });
    expect(sr595.getLatchByte()).toBe(targetByte);
    expect(latched.q[0]).toBe(true);
    expect(latched.q[7]).toBe(true);
    expect(latched.q7s).toBe(true);

    // 74HC165 parallel load & serial shift
    const sr165 = new ShiftReg74hc165();
    const bitsIn = [true, false, false, true, false, true, false, true]; // D7=true
    let out = sr165.step({ plLow: true, cp: false, ceLow: true, ds: false, d: bitsIn });
    expect(out.q7).toBe(true);
    sr165.step({ plLow: false, cp: false, ceLow: true, ds: false, d: bitsIn });
    out = sr165.step({ plLow: false, cp: true, ceLow: true, ds: false, d: bitsIn });
    expect(out.q7).toBe(false); // D6=false

    // All 5 74HCxx gate families
    expect(eval74xxGate('ic_74hc00', true, true)).toBe(false);
    expect(eval74xxGate('ic_74hc04', true)).toBe(false);
    expect(eval74xxGate('ic_74hc08', true, true)).toBe(true);
    expect(eval74xxGate('ic_74hc32', false, true)).toBe(true);
    expect(eval74xxGate('ic_74hc86', true, true)).toBe(false);
    expect(eval74xxGate('ic_74hc86', true, false)).toBe(true);

    // 74HC86 XOR + AMS1117 3.3V regulator inside circuitSolver
    const comps: PlacedComponent[] = [
      mkComp('bat', 'battery_5v'),
      mkComp('ams', 'regulator_ams1117'),
      mkComp('rload', 'resistor', { resistanceOhm: 33 }),
      mkComp('xor', 'ic_74hc86'),
      mkComp('uno', 'arduino_uno'),
    ];
    const wires: WireConnection[] = [
      mkWire('w1', 'bat', 'VCC', 'ams', 'VIN'),
      mkWire('w2', 'bat', 'GND', 'ams', 'GND'),
      mkWire('w3', 'ams', 'VOUT', 'rload', 'P1'),
      mkWire('w4', 'rload', 'P2', 'bat', 'GND'),
      mkWire('w5', 'ams', 'VOUT', 'xor', 'VCC'),
      mkWire('w6', 'bat', 'GND', 'xor', 'GND'),
      mkWire('w7', 'ams', 'VOUT', 'xor', '1A'),
      mkWire('w8', 'bat', 'GND', 'xor', '1B'),
      mkWire('w9', 'xor', '1Y', 'uno', 'D7'),
    ];
    const solved = solveCircuit(comps, wires);
    expect(solved.faults).toEqual([]);
    expect(solved.mcuInputs.uno.D7.voltage).toBeCloseTo(3.3, 2);
    expect(solved.powerBudget.maxSupplyMa).toBeGreaterThanOrEqual(1800);
    // AMS1117 dissipates (5 - 3.3) * (3.3/33) + 5*0.005 = 0.17 + 0.025 = 0.195 W
    expect(solved.componentPowerW.ams).toBeGreaterThan(0.18);
  });

  it('B4b: capacitor RC transient + electrolytic reverse-polarity fault, transistors/MOSFET, CI 555 astable, and LM358 op-amp', () => {
    // 1. Electrolytic capacitor reverse polarity fault vs ceramic ok
    const revElec = solveCircuit(
      [mkComp('bat', 'battery_5v'), mkComp('c1', 'capacitor', { capacitorKind: 'electrolytic', capacitanceUf: 100 })],
      [mkWire('w1', 'bat', 'GND', 'c1', 'P1'), mkWire('w2', 'bat', 'VCC', 'c1', 'P2')],
    );
    expect(revElec.faults.some((f) => f.kind === 'reverse_polarity' && f.componentId === 'c1')).toBe(true);

    const revCeramic = solveCircuit(
      [mkComp('bat', 'battery_5v'), mkComp('c1', 'capacitor', { capacitorKind: 'ceramic', capacitanceUf: 0.1 })],
      [mkWire('w1', 'bat', 'GND', 'c1', 'P1'), mkWire('w2', 'bat', 'VCC', 'c1', 'P2')],
    );
    expect(revCeramic.faults.some((f) => f.kind === 'reverse_polarity')).toBe(false);

    // 2. Time-domain CI 555 astable RC oscillation + NPN/MOSFET + LM358 comparator
    const engine = new AnalogTransientEngine();
    const comps: PlacedComponent[] = [
      mkComp('bat', 'battery_5v'),
      mkComp('r1', 'resistor', { resistanceOhm: 1000 }),
      mkComp('r2', 'resistor', { resistanceOhm: 1000 }),
      mkComp('cap', 'capacitor', { capacitanceUf: 10, capacitorKind: 'electrolytic' }),
      mkComp('t555', 'ic_555'),
      mkComp('npn', 'transistor_npn'),
      mkComp('mos', 'mosfet_n'),
      mkComp('op', 'opamp_lm358'),
    ];
    const wires: WireConnection[] = [
      mkWire('w1', 'bat', 'VCC', 't555', 'VCC'),
      mkWire('w2', 'bat', 'VCC', 't555', 'RESET'),
      mkWire('w3', 'bat', 'GND', 't555', 'GND'),
      // R1: VCC -> DISCH, R2: DISCH -> CAP(+) / TRIG / THRES, CAP(-) -> GND
      mkWire('w4', 'bat', 'VCC', 'r1', 'P1'),
      mkWire('w5', 'r1', 'P2', 't555', 'DISCH'),
      mkWire('w6', 't555', 'DISCH', 'r2', 'P1'),
      mkWire('w7', 'r2', 'P2', 'cap', 'P1'),
      mkWire('w8', 'cap', 'P1', 't555', 'TRIG'),
      mkWire('w9', 'cap', 'P1', 't555', 'THRES'),
      mkWire('w10', 'cap', 'P2', 'bat', 'GND'),
      // Transistors & Op-Amp
      mkWire('w11', 'bat', 'VCC', 'npn', 'B'),
      mkWire('w12', 'bat', 'GND', 'npn', 'E'),
      mkWire('w13', 'bat', 'VCC', 'mos', 'G'),
      mkWire('w14', 'bat', 'GND', 'mos', 'S'),
      mkWire('w15', 'bat', 'VCC', 'op', 'VCC'),
      mkWire('w16', 'bat', 'GND', 'op', 'GND'),
      mkWire('w17', 'bat', 'VCC', 'op', 'IN+'),
      mkWire('w18', 'bat', 'GND', 'op', 'IN-'),
    ];

    const outputs: boolean[] = [];
    let lastSnap!: ReturnType<AnalogTransientEngine['step']>;
    for (let i = 0; i < 40; i++) {
      const g = buildCircuitGraph(comps, wires, {}, false);
      lastSnap = engine.step(comps, wires, g.getPinNet, g.netVoltages, g.effectiveSource, 0.004);
      outputs.push(lastSnap.timers555.t555.outputHigh);
    }
    // 555 astable oscillator must toggle between HIGH and LOW over time!
    expect(outputs).toContain(true);
    expect(outputs).toContain(false);
    expect(lastSnap.transistors.npn.conducting).toBe(true);
    expect(lastSnap.transistors.mos.conducting).toBe(true);
    expect(lastSnap.opAmps.op.outputVoltage).toBeCloseTo(3.5, 2);

    // Zod schema backward-compatible validation with new Phase B props
    expect(
      validateProject({
        schemaVersion: 2,
        id: 'phase-b-test',
        name: 'Phase B Test',
        description: 'Validates new Phase B components',
        viewMode: 'workbench',
        components: comps,
        wires,
      }).ok,
    ).toBe(true);
  });
});
