import type { TutorialDefinition } from './types';

export const TUTORIALS: readonly TutorialDefinition[] = [
  {
    id: 'led-resistor',
    title: '1. LED + Resistor na Protoboard',
    description: 'Monte um circuito básico com Arduino Uno, protoboard, resistor de 220 Ω e LED sem queimar o componente.',
    difficulty: 'iniciante',
    starterProjectId: 'uno-blink',
    steps: [
      {
        id: 'led-add-board',
        title: 'Adicionar Arduino e Protoboard',
        instruction: 'Adicione um Arduino Uno e uma Protoboard na bancada.',
        hint: 'Use a paleta à esquerda em "Placas (MCU & SBC)" e "Protoboard & Energia".',
        target: { componentType: 'arduino_uno' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasComponent', type: 'arduino_uno' },
            { kind: 'hasComponent', type: 'breadboard' },
          ],
        },
      },
      {
        id: 'led-add-parts',
        title: 'Adicionar Resistor e LED',
        instruction: 'Adicione um Resistor (220 Ω) e um LED na bancada.',
        hint: 'Arraste ou clique em Resistor e LED; você pode encaixar na protoboard.',
        target: { componentType: 'led' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasComponent', type: 'resistor' },
            { kind: 'hasComponent', type: 'led' },
          ],
        },
      },
      {
        id: 'led-verify-lit',
        title: 'Executar e Acender LED sem Falhas',
        instruction: 'Ligue o circuito (D13 → Resistor → LED → GND) e clique em Iniciar para ver o LED acender sem sobrecorrente.',
        hint: 'Sem resistor em série a corrente passa de 35 mA e o LED queima.',
        target: { componentType: 'led', pinId: 'A' },
        check: {
          kind: 'all',
          checks: [{ kind: 'noFaults' }, { kind: 'ledLit', minBrightness: 0.05 }],
        },
      },
    ],
  },
  {
    id: 'button-input',
    title: '2. Botão Lendo Entrada Digital',
    description: 'Conecte um botão push-button ao pino digital D2 do Arduino Uno e leia o acionamento na simulação.',
    difficulty: 'iniciante',
    starterProjectId: 'uno-button-led',
    steps: [
      {
        id: 'btn-add',
        title: 'Posicionar Arduino e Botão',
        instruction: 'Tenha um Arduino Uno e um Botão Push na bancada.',
        hint: 'Adicione "Botão" na categoria "Entradas & Sensores".',
        target: { componentType: 'button' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasComponent', type: 'arduino_uno' },
            { kind: 'hasComponent', type: 'button' },
          ],
        },
      },
      {
        id: 'btn-wire',
        title: 'Conectar Botão ao Pino D2',
        instruction: 'Ligue o pino A do Botão ao pino D2 do Arduino Uno.',
        hint: 'Clique no pino A do Botão e depois no pino D2 do Arduino Uno.',
        target: { componentType: 'arduino_uno', pinId: 'D2' },
        check: { kind: 'hasWire', fromType: 'button', fromPin: 'A', toType: 'arduino_uno', toPin: 'D2' },
      },
      {
        id: 'btn-run',
        title: 'Rodar sem Falhas e Ler Serial',
        instruction: 'Execute a simulação e pressione o botão em 3D para observar a saída Serial.',
        hint: 'Abra o exemplo "Botão + LED" se quiser usar o firmware pronto.',
        target: { componentType: 'button' },
        check: {
          kind: 'all',
          checks: [{ kind: 'noFaults' }, { kind: 'serialContains', substring: 'PRESSED' }],
        },
      },
    ],
  },
  {
    id: 'pot-servo',
    title: '3. Potenciômetro + Servo SG90',
    description: 'Leia um valor analógico no pino A0 com potenciômetro e controle o ângulo de um Servo SG90.',
    difficulty: 'iniciante',
    starterProjectId: 'uno-pot-servo-buzzer',
    steps: [
      {
        id: 'pot-add',
        title: 'Adicionar Potenciômetro e Servo',
        instruction: 'Adicione um Potenciômetro e um Servo SG90 junto ao Arduino Uno.',
        hint: 'Potenciômetro fica em Entradas & Sensores; Servo em Saídas & Displays.',
        target: { componentType: 'potentiometer' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasComponent', type: 'arduino_uno' },
            { kind: 'hasComponent', type: 'potentiometer' },
            { kind: 'hasComponent', type: 'servo' },
          ],
        },
      },
      {
        id: 'pot-wire',
        title: 'Ligar WIPER → A0 e SIG → D9',
        instruction: 'Conecte WIPER do Potenciômetro em A0 e SIG do Servo em D9.',
        hint: 'Não se esqueça de alimentar VCC (5V) e GND nos dois componentes.',
        target: { componentType: 'servo', pinId: 'SIG' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasWire', fromType: 'potentiometer', fromPin: 'WIPER', toType: 'arduino_uno', toPin: 'A0' },
            { kind: 'hasWire', fromType: 'servo', fromPin: 'SIG', toType: 'arduino_uno', toPin: 'D9' },
          ],
        },
      },
      {
        id: 'pot-run',
        title: 'Movimentar o Servo sem Falhas',
        instruction: 'Inicie a simulação e ajuste o potenciômetro para mover o braço do servo.',
        hint: 'Verifique se 5V e GND do servo estão ligados corretamente.',
        target: { componentType: 'servo' },
        check: {
          kind: 'all',
          checks: [{ kind: 'noFaults' }, { kind: 'servoMoved' }],
        },
      },
    ],
  },
  {
    id: 'hcsr04-buzzer',
    title: '4. Sensor HC-SR04 + Buzzer',
    description: 'Meça distância com o sensor ultrassônico HC-SR04 e acione um alarme sonoro com Buzzer.',
    difficulty: 'intermediário',
    steps: [
      {
        id: 'hc-add',
        title: 'Adicionar HC-SR04 e Buzzer',
        instruction: 'Coloque um Arduino Uno, um HC-SR04 e um Buzzer na bancada.',
        hint: 'HC-SR04 fica em Entradas & Sensores; Buzzer em Saídas & Displays.',
        target: { componentType: 'hcsr04' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasComponent', type: 'arduino_uno' },
            { kind: 'hasComponent', type: 'hcsr04' },
            { kind: 'hasComponent', type: 'buzzer' },
          ],
        },
      },
      {
        id: 'hc-wire',
        title: 'Conectar TRIG e ECHO',
        instruction: 'Ligue TRIG do HC-SR04 ao pino D9 e ECHO ao pino D10 do Arduino Uno.',
        hint: 'Ligue também VCC em 5V e GND em GND.',
        target: { componentType: 'hcsr04', pinId: 'TRIG' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasWire', fromType: 'hcsr04', fromPin: 'TRIG', toType: 'arduino_uno', toPin: 'D9' },
            { kind: 'hasWire', fromType: 'hcsr04', fromPin: 'ECHO', toType: 'arduino_uno', toPin: 'D10' },
          ],
        },
      },
      {
        id: 'hc-run',
        title: 'Simular Leitura Ultrassônica',
        instruction: 'Ligue o Buzzer (POS → D8, NEG → GND) e rode a simulação sem falhas elétricas.',
        hint: 'Use Serial.println("DIST") para acompanhar as leituras na aba Serial.',
        target: { componentType: 'buzzer' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'noFaults' },
            { kind: 'running' },
            { kind: 'serialContains', substring: 'DIST' },
          ],
        },
      },
    ],
  },
  {
    id: 'line-follower',
    title: '5. Primeiro Robô Seguidor de Linha',
    description: 'Monte um robô diferencial com 2 sensores infravermelhos TCRT5000 e teste na pista Seguidor de Linha.',
    difficulty: 'intermediário',
    starterProjectId: 'uno-line-follower',
    steps: [
      {
        id: 'lf-add',
        title: 'Adicionar Chassi Robô e 2× Sensores IR',
        instruction: 'Adicione um Arduino Uno, um Chassi Robô e 2 sensores IR TCRT5000.',
        hint: 'O Chassi Robô já possui ponte H L298N integrada.',
        target: { componentType: 'robot_chassis' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasComponent', type: 'arduino_uno' },
            { kind: 'hasComponent', type: 'robot_chassis' },
            { kind: 'hasComponent', type: 'ir_sensor', count: 2 },
          ],
        },
      },
      {
        id: 'lf-wire',
        title: 'Ligar Motores do Chassi',
        instruction: 'Conecte IN1 (D5) e IN2 (D6) do Chassi Robô ao Arduino Uno.',
        hint: 'Alimente o Chassi com VCC (5V ou bateria) e GND.',
        target: { componentType: 'robot_chassis', pinId: 'IN1' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasWire', fromType: 'robot_chassis', fromPin: 'IN1', toType: 'arduino_uno', toPin: 'D5' },
            { kind: 'hasWire', fromType: 'robot_chassis', fromPin: 'IN2', toType: 'arduino_uno', toPin: 'D6' },
          ],
        },
      },
      {
        id: 'lf-run',
        title: 'Ativar Simulação sem Falhas',
        instruction: 'Mude para o modo "Seguidor de Linha" e inicie a simulação sem erros no circuito.',
        hint: 'O robô segue a pista preta automaticamente quando os 2 sensores IR estão ligados.',
        target: { componentType: 'robot_chassis' },
        check: {
          kind: 'all',
          checks: [{ kind: 'noFaults' }, { kind: 'running' }],
        },
      },
    ],
  },
  {
    id: 'resistor-heating',
    title: '6. Resistor Esquentando (Termodinâmica)',
    description: 'Observe o aquecimento térmico de um resistor subdimensionado e resfrie-o ativando um dissipador.',
    difficulty: 'iniciante',
    steps: [
      {
        id: 'therm-add',
        title: 'Adicionar Bateria 5V e Resistor',
        instruction: 'Adicione uma Bateria 5V e um Resistor na bancada.',
        hint: 'A Bateria 5V fica em "Protoboard & Energia" e o Resistor em "Saídas & Displays" ou "Entradas".',
        target: { componentType: 'resistor' },
        check: {
          kind: 'all',
          checks: [
            { kind: 'hasComponent', type: 'battery_5v' },
            { kind: 'hasComponent', type: 'resistor' },
          ],
        },
      },
      {
        id: 'therm-overheat',
        title: 'Aquecer Resistor Acima de 125 °C',
        instruction:
          'Ligue VCC e GND da Bateria nos pinos P1 e P2 do Resistor, selecione 47 Ω (ou 22 Ω) no card do Resistor e clique em Play até disparar o alerta de superaquecimento.',
        hint: 'Em 47 Ω com 5V a potência é ~0,53 W (acima de 0,25 W), levando o resistor a ~142 °C.',
        target: { componentType: 'resistor' },
        check: {
          kind: 'all',
          checks: [{ kind: 'running' }, { kind: 'hasFault', faultKind: 'overheating' }],
        },
      },
      {
        id: 'therm-cool',
        title: 'Resfriar com Dissipador',
        instruction:
          'Selecione o Resistor, marque a opção "Dissipador" no painel e aguarde a temperatura cair abaixo de 125 °C sem falhas.',
        hint: 'O dissipador reduz R_th para 45%, baixando a temperatura de equilíbrio de ~142 °C para ~78 °C.',
        target: { componentType: 'resistor' },
        check: {
          kind: 'all',
          checks: [{ kind: 'hasProp', type: 'resistor', prop: 'heatsink', value: true }, { kind: 'noFaults' }],
        },
      },
    ],
  },
];
