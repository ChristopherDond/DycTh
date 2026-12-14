import { describe, expect, it } from 'vitest';
import type { PlacedComponent, WireConnection } from '../../catalog/components';
import { solveCircuit, solveCircuitUncached } from '../circuitSolver';
import { createSimWorkerRuntime, type SimWorkerOutMessage } from '../simWorker';
import {
  DEFAULT_AMBIENT_TEMP_C,
  FAN_RTH_FACTOR,
  getEffectiveRth,
  HEATSINK_RTH_FACTOR,
  integrateThermalStep,
  THERMAL_PARAMS,
} from '../thermal';

describe('Thermal RC network model & power solver', () => {
  it('matches analytical exponential heating and equilibrium T_amb + P * R_th', () => {
    const rTh = 220;
    const cTh = 0.015;
    const tau = rTh * cTh; // 3.3 s
    const tAmb = 25;
    const powerW = 0.5;
    const tEq = tAmb + powerW * rTh; // 135 °C

    // Integrate with 16ms explicit Euler ticks for 10 seconds
    const dt = 0.016;
    const steps = Math.round(10 / dt);
    let temp = tAmb;
    for (let i = 0; i < steps; i++) {
      temp = integrateThermalStep(temp, powerW, rTh, cTh, tAmb, dt);
    }
    const elapsed = steps * dt;
    const analytical = tEq + (tAmb - tEq) * Math.exp(-elapsed / tau);

    expect(temp).toBeCloseTo(analytical, 0);
    expect(Math.abs(temp - analytical)).toBeLessThan(0.5);

    // Steady-state equilibrium after 10*tau
    const steady = integrateThermalStep(tAmb, powerW, rTh, cTh, tAmb, 10 * tau);
    expect(steady).toBeCloseTo(tEq, 2);

    // Cooling back toward configurable T_amb when P = 0
    const cooled = integrateThermalStep(steady, 0, rTh, cTh, 40, 10 * tau);
    expect(cooled).toBeCloseTo(40, 2);
  });

  it('remains stable on large dt steps and applies heatsink/fan R_th reductions', () => {
    const baseRth = THERMAL_PARAMS.regulator_7805!.rTh;
    expect(getEffectiveRth('regulator_7805')).toBe(baseRth);
    expect(getEffectiveRth('regulator_7805', { heatsink: true })).toBeCloseTo(
      baseRth * HEATSINK_RTH_FACTOR,
      6,
    );
    expect(getEffectiveRth('regulator_7805', { fan: true })).toBeCloseTo(
      baseRth * FAN_RTH_FACTOR,
      6,
    );
    expect(getEffectiveRth('regulator_7805', { heatsink: true, fan: true })).toBeCloseTo(
      baseRth * HEATSINK_RTH_FACTOR * FAN_RTH_FACTOR,
      6,
    );

    // Large step dt = 5s on fast LED time constant must stay bounded (never overshoot/diverge)
    const led = THERMAL_PARAMS.led!;
    const rMin = getEffectiveRth('led', { heatsink: true, fan: true })!;
    const next = integrateThermalStep(25, 0.5, rMin, led.cTh, 25, 5.0);
    const tEq = 25 + 0.5 * rMin;
    expect(next).toBeGreaterThan(25);
    expect(next).toBeLessThanOrEqual(tEq + 1e-6);
  });

  it('computes electrical power P = V*I for resistor, LED, 7805, L298N, A4988, chassis, and MCU while keeping solver equivalence', () => {
    const components: PlacedComponent[] = [
      { id: 'bat', type: 'battery_lipo', label: 'LiPo 2S', position: [0, 0, 0], rotationY: 0, props: { batteryVoltage: 7.4 } },
      { id: 'reg', type: 'regulator_7805', label: '7805', position: [0.05, 0, 0], rotationY: 0 },
      { id: 'r_direct', type: 'resistor', label: 'R47', position: [0.1, 0, 0], rotationY: 0, props: { resistanceOhm: 47 } },
      { id: 'r_led', type: 'resistor', label: 'R220', position: [0.15, 0, 0], rotationY: 0, props: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', label: 'LED1', position: [0.2, 0, 0], rotationY: 0 },
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0.25, 0, 0], rotationY: 0 },
      { id: 'l298', type: 'l298n_module', label: 'L298N', position: [0.3, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'reg', toPinId: 'IN', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'reg', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'reg', fromPinId: 'OUT', toComponentId: 'r_direct', toPinId: 'P1', color: '#ef4444' },
      { id: 'w4', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'r_direct', toPinId: 'P2', color: '#111827' },
      { id: 'w5', fromComponentId: 'reg', fromPinId: 'OUT', toComponentId: 'r_led', toPinId: 'P1', color: '#ef4444' },
      { id: 'w6', fromComponentId: 'r_led', fromPinId: 'P2', toComponentId: 'led1', toPinId: 'A', color: '#f59e0b' },
      { id: 'w7', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'bat', toPinId: 'GND', color: '#111827' },
      { id: 'w8', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'l298', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w9', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'l298', toPinId: 'GND', color: '#111827' },
      { id: 'w10', fromComponentId: 'uno', fromPinId: 'D5', toComponentId: 'l298', toPinId: 'IN1', color: '#3b82f6' },
      { id: 'w11', fromComponentId: 'uno', fromPinId: 'D6', toComponentId: 'l298', toPinId: 'IN2', color: '#3b82f6' },
    ];

    const mcuOutputs = {
      uno: {
        D5: { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 0 },
        D6: { outputActive: true, high: false, voltage: 0, duty: 0, pulseWidthUs: 0, freqHz: 0 },
      },
    };

    const cached = solveCircuit(components, wires, mcuOutputs);
    const uncached = solveCircuitUncached(components, wires, mcuOutputs);
    expect(cached).toEqual(uncached);

    // 47 ohm across 5V => 25/47 ≈ 0.5319 W
    expect(cached.componentPowerW.r_direct).toBeCloseTo(25 / 47, 3);
    // 220 ohm in series with 2V LED across 5V => I = 3/220 A, P_R = 9/220 ≈ 0.0409 W, P_LED = 2 * 3/220 ≈ 0.0273 W
    expect(cached.componentPowerW.r_led).toBeCloseTo(9 / 220, 3);
    expect(cached.componentPowerW.led1).toBeCloseTo((2 * 3) / 220, 3);
    // 7805 linear drop (7.4 - 5.0) * I_load + 7.4 * 0.005
    expect(cached.componentPowerW.reg).toBeGreaterThan(0.25);
    // L298N driving 1 channel at 7.4V
    expect(cached.componentPowerW.l298).toBeGreaterThan(1.5);
    // Uno quiescent power
    expect(cached.componentPowerW.uno).toBeCloseTo(5.0 * 0.035, 3);
  });

  it('integrates temperature in simWorker, triggers actionable overheating fault, and cools below T_max with heatsink', () => {
    const out: SimWorkerOutMessage[] = [];
    const runtime = createSimWorkerRuntime((msg) => out.push(msg));

    const components: PlacedComponent[] = [
      { id: 'bat', type: 'battery_5v', label: 'Bat 5V', position: [0, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'Resistor 47Ω', position: [0.1, 0, 0], rotationY: 0, props: { resistanceOhm: 47 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'r1', toPinId: 'P1', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'r1', toPinId: 'P2', color: '#111827' },
    ];

    runtime.handleMessage({ type: 'syncCircuit', components, wires });
    const initMsg = out.at(-1)!;
    expect(initMsg.type).toBe('ready');
    if (initMsg.type === 'ready') {
      expect(initMsg.snapshot.ambientTempC).toBe(DEFAULT_AMBIENT_TEMP_C);
      expect(initMsg.snapshot.thermalStates.r1.tempC).toBe(DEFAULT_AMBIENT_TEMP_C);
      expect(initMsg.snapshot.thermalStates.r1.overheating).toBe(false);
    }

    // Run 15 seconds of simulated time in 100ms ticks -> 47Ω @ 5V approaches ~142 °C > 125 °C
    for (let i = 0; i < 150; i++) {
      runtime.handleMessage({
        type: 'tick',
        durationUs: 100_000,
        distancesBySensorId: {},
        irBlackBySensorId: {},
      });
    }

    const hotMsg = out.at(-1)!;
    expect(hotMsg.type).toBe('tickResult');
    if (hotMsg.type === 'tickResult') {
      const st = hotMsg.snapshot.thermalStates.r1;
      expect(st.tempC).toBeGreaterThan(125);
      expect(st.overheating).toBe(true);
      // Must NOT halt simulation on overheating so user can cool/fix live
      expect(hotMsg.snapshot.halted).toBe(false);

      const fault = hotMsg.snapshot.faults.find((f) => f.kind === 'overheating');
      expect(fault).toBeDefined();
      expect(fault!.componentId).toBe('r1');
      expect(fault!.explanation).toContain('125');
      expect(fault!.suggestedAction).toMatch(/Dissipador|resistência/i);
      expect(fault!.targets).toContain('r1');
    }

    // Enable heatsink via updateProps and advance 15s -> cools to ~78 °C and clears fault
    runtime.handleMessage({
      type: 'updateProps',
      propsById: { r1: { heatsink: true } },
    });
    for (let i = 0; i < 150; i++) {
      runtime.handleMessage({
        type: 'tick',
        durationUs: 100_000,
        distancesBySensorId: {},
        irBlackBySensorId: {},
      });
    }

    const coolMsg = out.at(-1)!;
    if (coolMsg.type === 'tickResult') {
      const st = coolMsg.snapshot.thermalStates.r1;
      expect(st.tempC).toBeLessThan(125);
      expect(st.overheating).toBe(false);
      expect(coolMsg.snapshot.faults.some((f) => f.kind === 'overheating')).toBe(false);
    }

    // Configurable ambient temperature
    runtime.handleMessage({ type: 'setAmbientTemp', ambientTempC: 40 });
    const ambMsg = out.at(-1)!;
    if (ambMsg.type === 'ready') {
      expect(ambMsg.snapshot.ambientTempC).toBe(40);
    }
  });

  it('solves nodal KCL for voltage divider resistors and covers stepper/chassis/servo power models', () => {
    const components: PlacedComponent[] = [
      { id: 'bat', type: 'battery_5v', label: '5V', position: [0, 0, 0], rotationY: 0 },
      { id: 'r1', type: 'resistor', label: 'R1', position: [0.05, 0, 0], rotationY: 0, props: { resistanceOhm: 100 } },
      { id: 'r2', type: 'resistor', label: 'R2', position: [0.1, 0, 0], rotationY: 0, props: { resistanceOhm: 100 } },
      { id: 'r_open', type: 'resistor', label: 'R_open', position: [0.15, 0, 0], rotationY: 0, props: { resistanceOhm: 100 } },
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0.2, 0, 0], rotationY: 0 },
      { id: 'drv', type: 'a4988', label: 'A4988', position: [0.25, 0, 0], rotationY: 0 },
      { id: 'nema', type: 'stepper_nema17', label: 'NEMA', position: [0.3, 0, 0], rotationY: 0 },
      { id: 'srv', type: 'servo', label: 'Servo', position: [0.35, 0, 0], rotationY: 0 },
      { id: 'rob', type: 'robot_chassis', label: 'Chassis', position: [0.4, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      // Voltage divider: 5V -> R1 -> mid -> R2 -> GND
      { id: 'w1', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'r1', toPinId: 'P1', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'r1', fromPinId: 'P2', toComponentId: 'r2', toPinId: 'P1', color: '#f59e0b' },
      { id: 'w3', fromComponentId: 'r2', fromPinId: 'P2', toComponentId: 'bat', toPinId: 'GND', color: '#111827' },
      // A4988 + NEMA 17
      { id: 'w4', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'drv', toPinId: 'VDD', color: '#ef4444' },
      { id: 'w5', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'drv', toPinId: 'VMOT', color: '#ef4444' },
      { id: 'w6', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'drv', toPinId: 'GND', color: '#111827' },
      { id: 'w7', fromComponentId: 'uno', fromPinId: 'D3', toComponentId: 'drv', toPinId: 'STEP', color: '#3b82f6' },
      { id: 'w8', fromComponentId: 'drv', fromPinId: '1A', toComponentId: 'nema', toPinId: 'A+', color: '#22c55e' },
      // Servo
      { id: 'w9', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'srv', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w10', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'srv', toPinId: 'GND', color: '#111827' },
      { id: 'w11', fromComponentId: 'uno', fromPinId: 'D9', toComponentId: 'srv', toPinId: 'SIG', color: '#3b82f6' },
      // Robot chassis
      { id: 'w12', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'rob', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w13', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'rob', toPinId: 'GND', color: '#111827' },
      { id: 'w14', fromComponentId: 'uno', fromPinId: 'D5', toComponentId: 'rob', toPinId: 'IN1', color: '#3b82f6' },
    ];

    const solved = solveCircuit(components, wires, {
      uno: {
        D3: { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 200 },
        D5: { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 0 },
        D9: { outputActive: true, high: true, voltage: 1.5, duty: 0.3, pulseWidthUs: 1500, freqHz: 50 },
      },
    });

    // Each 100Ω resistor in divider sees 2.5V => P = 2.5^2 / 100 = 0.0625 W
    expect(solved.componentPowerW.r1).toBeCloseTo(0.0625, 4);
    expect(solved.componentPowerW.r2).toBeCloseTo(0.0625, 4);
    expect(solved.componentPowerW.r_open ?? 0).toBe(0);
    expect(solved.componentPowerW.drv).toBeGreaterThan(1.0);
    expect(solved.componentPowerW.nema).toBeGreaterThan(1.5);
    expect(solved.componentPowerW.srv).toBeCloseTo(0.45, 2);
    expect(solved.componentPowerW.rob).toBeGreaterThan(1.0);
  });

  it('raises powerBudget current, triggers power_overload, and increases chassis thermal dissipation under wheel stall', () => {
    const components: PlacedComponent[] = [
      { id: 'bat', type: 'battery_5v', label: '5V', position: [0, 0, 0], rotationY: 0 },
      { id: 'uno', type: 'arduino_uno', label: 'Uno', position: [0.1, 0, 0], rotationY: 0 },
      { id: 'rob', type: 'robot_chassis', label: 'Chassis', position: [0.2, 0, 0], rotationY: 0 },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', fromComponentId: 'bat', fromPinId: 'VCC', toComponentId: 'rob', toPinId: 'VCC', color: '#ef4444' },
      { id: 'w2', fromComponentId: 'bat', fromPinId: 'GND', toComponentId: 'rob', toPinId: 'GND', color: '#111827' },
      { id: 'w3', fromComponentId: 'uno', fromPinId: 'D5', toComponentId: 'rob', toPinId: 'IN1', color: '#3b82f6' },
      { id: 'w4', fromComponentId: 'uno', fromPinId: 'D6', toComponentId: 'rob', toPinId: 'IN3', color: '#22c55e' },
    ];
    const mcuDrive = {
      uno: {
        D5: { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 0 },
        D6: { outputActive: true, high: true, voltage: 5, duty: 1, pulseWidthUs: 0, freqHz: 0 },
      },
    };

    const freeSpin = solveCircuit(components, wires, mcuDrive, { left: 0, right: 0 });
    const stalled = solveCircuit(components, wires, mcuDrive, { left: 1, right: 1 });

    // Free spinning stays well within 1500mA supply (battery_5v 1000mA + Uno 500mA)
    expect(freeSpin.powerBudget.overloaded).toBe(false);
    expect(stalled.powerBudget.totalLoadMa).toBeGreaterThan(freeSpin.powerBudget.totalLoadMa + 1000);
    expect(stalled.powerBudget.overloaded).toBe(true);
    expect(stalled.faults.some((f) => f.kind === 'power_overload')).toBe(true);
    // Stalled windings dissipate dramatically more heat than free-spinning motors
    expect(stalled.componentPowerW.rob).toBeGreaterThan(freeSpin.componentPowerW.rob * 5);
  });
});
