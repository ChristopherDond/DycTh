import { describe, expect, it } from 'vitest';
import { ADVANCED_PROJECTS } from '../../../projects/projectStore';
import { parseProjectFile } from '../../../projects/projectSchema';
import { solveCircuit } from '../../circuitSolver';
import { ArduinoInterpreterRunner } from '../arduinoInterpreter';

describe('ArduinoInterpreterRunner (offline .ino interpreter)', () => {
  it('runs setup/loop blink with delay and Serial.println on Arduino Uno', () => {
    const code = `
const int LED = 13;
void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("READY");
}
void loop() {
  digitalWrite(LED, HIGH);
  Serial.println("ON");
  delay(10);
  digitalWrite(LED, LOW);
  Serial.println("OFF");
  delay(10);
}`;
    const runner = new ArduinoInterpreterRunner(code, 'arduino_uno');
    const lines: string[] = [];
    let sawHigh = false;
    let sawLow = false;

    for (let i = 0; i < 6; i++) {
      const res = runner.step(10_000, {}, [], []);
      lines.push(...res.serialLines);
      if (res.pins.D13?.high) sawHigh = true;
      if (res.pins.D13 && !res.pins.D13.high) sawLow = true;
    }

    expect(lines).toContain('READY');
    expect(lines).toContain('ON');
    expect(lines).toContain('OFF');
    expect(sawHigh).toBe(true);
    expect(sawLow).toBe(true);
  });

  it('reads analogRead A0, maps/constrains, and drives PWM on D9', () => {
    const code = `
void setup() {
  pinMode(9, OUTPUT);
}
void loop() {
  int v = analogRead(A0);
  int pwm = constrain(map(v, 0, 1023, 0, 255), 0, 255);
  analogWrite(9, pwm);
  delay(5);
}`;
    const runner = new ArduinoInterpreterRunner(code, 'arduino_uno');
    const lowRes = runner.step(10_000, { A0: { voltage: 0.5, high: false } }, [], []);
    expect(lowRes.pins.D9.duty).toBeLessThan(0.2);

    const highRes = runner.step(10_000, { A0: { voltage: 4.5, high: true } }, [], []);
    expect(highRes.pins.D9.duty).toBeGreaterThan(0.8);
  });

  it('supports Servo, tone with expiry, arrays, for-loops, and user helper functions', () => {
    const code = `
Servo s;
int pins[] = {8, 9};
void blinkSum(int count) {
  int total = 0;
  for (int i = 0; i < count; i++) {
    total += i;
  }
  Serial.println("SUM:" + String(total));
}
void setup() {
  s.attach(pins[1]);
  s.write(180);
  tone(pins[0], 880, 15);
  blinkSum(4);
}
void loop() {
  delay(10);
}`;
    const runner = new ArduinoInterpreterRunner(code, 'arduino_uno');
    const r1 = runner.step(5_000, {}, [], []);
    expect(r1.serialLines).toContain('SUM:6');
    expect(r1.pins.D9.pulseWidthUs).toBeCloseTo(2400, 0);
    expect(r1.pins.D8.freqHz).toBe(880);

    const r2 = runner.step(20_000, {}, [], []);
    expect(r2.pins.D8.freqHz).toBe(0);
  });

  it('supports HC-SR04 pulseIn() on ESP32 in offline mode', () => {
    const code = `
void setup() {
  pinMode(5, OUTPUT);
  pinMode(18, INPUT);
  pinMode(2, OUTPUT);
}
void loop() {
  long dur = pulseIn(18, HIGH);
  float dist = dur / 58.2;
  if (dist > 0 && dist < 30) {
    digitalWrite(2, HIGH);
    tone(25, 880);
  } else {
    digitalWrite(2, LOW);
    noTone(25);
  }
  delay(10);
}`;
    const runner = new ArduinoInterpreterRunner(code, 'esp32_devkit');
    const near = runner.step(
      15_000,
      {},
      [{ sensorId: 'sonar', trigPin: 'G5', echoPin: 'G18', distanceM: 0.15 }],
      [],
    );
    expect(near.pins.G2.high).toBe(true);
    expect(near.pins.G25.freqHz).toBe(880);

    const far = runner.step(
      15_000,
      {},
      [{ sensorId: 'sonar', trigPin: 'G5', echoPin: 'G18', distanceM: 1.0 }],
      [],
    );
    expect(far.pins.G2.high).toBe(false);
    expect(far.pins.G25.freqHz).toBe(0);
  });

  it('reports readable syntax errors in diagnostics without throwing', () => {
    const runner = new ArduinoInterpreterRunner('void setup() { int x = ; }', 'arduino_uno');
    const res = runner.step(10_000, {}, [], []);
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(res.diagnostics[0]).toContain('[offline]');
  });

  it('validates all 3 new offline classroom examples with Zod schema and 0 electrical faults', () => {
    const ids = ['offline-traffic-light', 'offline-ldr-pwm-lamp', 'offline-esp32-sonar-alarm'];
    for (const id of ids) {
      const proj = ADVANCED_PROJECTS.find((p) => p.id === id);
      expect(proj, `Missing project ${id}`).toBeDefined();
      const parsed = parseProjectFile(JSON.stringify(proj));
      expect(parsed.ok, `Schema invalid for ${id}`).toBe(true);
      const solved = solveCircuit(proj!.components, proj!.wires, {});
      expect(solved.faults.filter((f) => f.severity === 'error')).toEqual([]);
    }
  });
});
