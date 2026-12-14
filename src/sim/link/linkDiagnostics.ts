import { getLocale, type Locale, tr } from '../../i18n';
import type { PhysicalLink, PhysicalLinkKind } from './types';
import {
  getWebBluetoothUnsupportedReason,
  WebBluetoothLink,
} from './webBluetoothLink';
import {
  DEFAULT_SERIAL_BAUD,
  getWebSerialUnsupportedReason,
  WebSerialLink,
} from './webSerialLink';

export type DiagnosticStepId = 'environment' | 'connect' | 'loopback' | 'cleanup';
export type DiagnosticStepStatus = 'running' | 'pass' | 'warn' | 'fail';

export type DiagnosticFailureCause =
  | 'unsupported'
  | 'permission_denied'
  | 'cancelled'
  | 'port_busy'
  | 'disconnected'
  | 'timeout'
  | 'unknown';

export interface DiagnosticLogEntry {
  id: DiagnosticStepId;
  title: string;
  status: DiagnosticStepStatus;
  detail: string;
  hint?: string;
}

export interface DiagnosticReport {
  kind: PhysicalLinkKind;
  ok: boolean;
  cause: DiagnosticFailureCause | null;
  steps: DiagnosticLogEntry[];
  echoMatched: boolean;
  receivedPreview: string;
  latencyMs: number | null;
}

export interface RunPhysicalLinkDiagnosticOptions {
  kind: PhysicalLinkKind;
  baudRate?: number;
  probePayload?: string;
  timeoutMs?: number;
  locale?: Locale;
  isSecureContext?: boolean;
  /** Optional custom link factory for deterministic tests or custom transports. */
  createLink?: () => PhysicalLink;
  /** Optional explicit unsupported reason override (defaults to existing Web Serial / BLE checks). */
  unsupportedReason?: string | null;
  onUpdate?: (steps: DiagnosticLogEntry[]) => void;
}

export const DEFAULT_LOOPBACK_PROBE = 'DYCTH_PING';
export const DEFAULT_DIAGNOSTIC_TIMEOUT_MS = 1500;

export function getUsbDriverHint(locale: Locale = getLocale()): string {
  return tr(
    'Driver USB-UART: placas Uno/Nano/ESP32 clones costumam usar CH340 (wch.cn) ou CP2102 (Silicon Labs). Confira no Gerenciador de Dispositivos (Windows) / grupo dialout (Linux) e use cabo USB de dados (não só carga).',
    'USB-UART driver: Uno/Nano/ESP32 boards often use CH340 (wch.cn) or CP2102 (Silicon Labs). Check Windows Device Manager / Linux dialout group and ensure you are using a data USB cable (not charge-only).',
    locale,
  );
}

/** Classifies a Web Serial / Web Bluetooth connection error into an actionable diagnostic cause. */
export function classifyPhysicalLinkError(err: unknown): DiagnosticFailureCause {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  const msg =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');

  if (name === 'SecurityError' || /permiss[aã]o|permission|denied|negada|gesto|gesture/i.test(msg)) {
    return 'permission_denied';
  }
  if (
    name === 'NotFoundError' ||
    name === 'AbortError' ||
    /nenhuma porta|nenhum dispositivo|no serial port|no ble device|cancel/i.test(msg)
  ) {
    return 'cancelled';
  }
  if (/lost|disconnect|remove|desconectad|fora de alcance|out of range/i.test(msg)) {
    return 'disconnected';
  }
  if (
    name === 'InvalidStateError' ||
    name === 'NetworkError' ||
    /ocupad|busy|in use|access|already open|indispon[ií]vel|failed to open/i.test(msg)
  ) {
    return 'port_busy';
  }
  return 'unknown';
}

export function getDiagnosticHintForCause(
  cause: DiagnosticFailureCause,
  kind: PhysicalLinkKind,
  locale: Locale = getLocale(),
): string {
  switch (cause) {
    case 'unsupported':
      return tr(
        'Use Chrome ou Edge em HTTPS/localhost. Como alternativa sem cabo, conecte via MQTT (wss://) na aba Lab & IoT.',
        'Use Chrome or Edge over HTTPS/localhost. As a cable-free alternative, connect via MQTT (wss://) in the Lab & IoT tab.',
        locale,
      );
    case 'permission_denied':
      return kind === 'serial'
        ? tr(
            `Permissão negada pelo navegador ou SO. Clique diretamente no botão de teste em HTTPS e verifique permissões da porta serial. ${getUsbDriverHint(locale)}`,
            `Permission denied by browser or OS. Click the test button directly over HTTPS and check serial port permissions. ${getUsbDriverHint(locale)}`,
            locale,
          )
        : tr(
            'Permissão BLE negada. Autorize o acesso Bluetooth nas configurações do navegador e do sistema operacional.',
            'BLE permission denied. Allow Bluetooth access in browser and OS settings.',
            locale,
          );
    case 'cancelled':
      return kind === 'serial'
        ? tr(
            `Se a sua placa não apareceu na lista do navegador, verifique o cabo e o driver. ${getUsbDriverHint(locale)}`,
            `If your board did not appear in the browser picker, check the cable and driver. ${getUsbDriverHint(locale)}`,
            locale,
          )
        : tr(
            'Se o periférico não apareceu na lista, confirme que ele anuncia o Nordic UART Service (NUS 6e400001-...) e não é Bluetooth Classic (HC-05/SPP).',
            'If the peripheral did not appear in the picker, verify it advertises Nordic UART Service (NUS 6e400001-...) and is not Bluetooth Classic (HC-05/SPP).',
            locale,
          );
    case 'port_busy':
      return kind === 'serial'
        ? tr(
            `Porta ocupada por outro programa. Feche o Arduino IDE, PlatformIO, PuTTY ou outra aba usando a porta COM/tty. ${getUsbDriverHint(locale)}`,
            `Port busy in another app. Close Arduino IDE, PlatformIO, PuTTY, or another tab holding the COM/tty port. ${getUsbDriverHint(locale)}`,
            locale,
          )
        : tr(
            'Falha GATT ao conectar. Desconecte o dispositivo BLE de outros apps/celulares e aproxime a placa.',
            'GATT connection failed. Disconnect the BLE device from other apps/phones and move the board closer.',
            locale,
          );
    case 'disconnected':
      return kind === 'serial'
        ? tr(
            `Conexão perdida durante o teste. Reconecte o cabo USB firmemente. ${getUsbDriverHint(locale)}`,
            `Connection dropped during the test. Reconnect the USB cable firmly. ${getUsbDriverHint(locale)}`,
            locale,
          )
        : tr(
            'Dispositivo BLE desconectou durante o teste. Verifique alimentação/bateria e distância.',
            'BLE device disconnected during the test. Check power/battery and range.',
            locale,
          );
    case 'timeout':
      return kind === 'serial'
        ? tr(
            `Nenhum eco recebido. Para teste de loopback puro, conecte TX ↔ RX na placa/adaptador USB; caso contrário confira o baud rate e se o firmware responde à serial. ${getUsbDriverHint(locale)}`,
            `No echo received. For a pure loopback test, jumper TX ↔ RX on the board/USB adapter; otherwise check the baud rate and confirm the firmware replies on serial. ${getUsbDriverHint(locale)}`,
            locale,
          )
        : tr(
            'Nenhum eco BLE recebido. Confirme que o firmware no periférico NUS ecoa bytes recebidos na característica RX (6e400002) de volta em TX (6e400003).',
            'No BLE echo received. Confirm the NUS peripheral firmware echoes bytes written to RX (6e400002) back on TX (6e400003).',
            locale,
          );
    default:
      return kind === 'serial'
        ? getUsbDriverHint(locale)
        : tr(
            'Verifique se o adaptador Bluetooth está ligado e se o dispositivo expõe o serviço BLE NUS.',
            'Check that Bluetooth is enabled and the device exposes the BLE NUS service.',
            locale,
          );
  }
}

/**
 * Guided step-by-step diagnostic flow for Web Serial (USB) and Web Bluetooth (BLE NUS).
 * Reuses existing browser/HTTPS support detection without duplicating checks.
 */
export async function runPhysicalLinkDiagnostic(
  options: RunPhysicalLinkDiagnosticOptions,
): Promise<DiagnosticReport> {
  const locale = options.locale ?? getLocale();
  const baudRate = options.baudRate ?? DEFAULT_SERIAL_BAUD;
  const probePayload = options.probePayload ?? DEFAULT_LOOPBACK_PROBE;
  const timeoutMs = Math.max(50, options.timeoutMs ?? DEFAULT_DIAGNOSTIC_TIMEOUT_MS);
  const steps: DiagnosticLogEntry[] = [];

  const upsertStep = (entry: DiagnosticLogEntry) => {
    const idx = steps.findIndex((s) => s.id === entry.id);
    if (idx >= 0) steps[idx] = entry;
    else steps.push(entry);
    options.onUpdate?.(steps.map((s) => ({ ...s })));
  };

  // Step 1: Reuse existing environment / browser / HTTPS support detection
  const unsupported =
    options.unsupportedReason !== undefined
      ? options.unsupportedReason
      : options.kind === 'serial'
        ? getWebSerialUnsupportedReason({ isSecureContext: options.isSecureContext })
        : getWebBluetoothUnsupportedReason({ isSecureContext: options.isSecureContext });

  if (unsupported) {
    upsertStep({
      id: 'environment',
      title: tr('1. Navegador e HTTPS', '1. Browser & HTTPS', locale),
      status: 'fail',
      detail: unsupported,
      hint: getDiagnosticHintForCause('unsupported', options.kind, locale),
    });
    return {
      kind: options.kind,
      ok: false,
      cause: 'unsupported',
      steps,
      echoMatched: false,
      receivedPreview: '',
      latencyMs: null,
    };
  }

  upsertStep({
    id: 'environment',
    title: tr('1. Navegador e HTTPS', '1. Browser & HTTPS', locale),
    status: 'pass',
    detail:
      options.kind === 'serial'
        ? tr(
            `Web Serial disponível em contexto seguro (${baudRate} baud).`,
            `Web Serial available in secure context (${baudRate} baud).`,
            locale,
          )
        : tr(
            'Web Bluetooth (BLE NUS) disponível em contexto seguro.',
            'Web Bluetooth (BLE NUS) available in secure context.',
            locale,
          ),
  });

  // Step 2: Permission & port/device open
  const link =
    options.createLink?.() ??
    (options.kind === 'serial'
      ? new WebSerialLink({ baudRate, isSecureContext: options.isSecureContext })
      : new WebBluetoothLink({ isSecureContext: options.isSecureContext }));

  upsertStep({
    id: 'connect',
    title:
      options.kind === 'serial'
        ? tr('2. Permissão e abertura da porta USB', '2. USB port permission & open', locale)
        : tr('2. Permissão e conexão GATT BLE', '2. BLE permission & GATT connect', locale),
    status: 'running',
    detail:
      options.kind === 'serial'
        ? tr('Selecione a porta da placa no diálogo do navegador...', 'Select the board port in the browser dialog...', locale)
        : tr('Selecione o periférico BLE NUS no diálogo do navegador...', 'Select the BLE NUS peripheral in the browser dialog...', locale),
  });

  try {
    await link.connect();
  } catch (err) {
    const cause = classifyPhysicalLinkError(err);
    const msg = err instanceof Error ? err.message : String(err);
    upsertStep({
      id: 'connect',
      title:
        options.kind === 'serial'
          ? tr('2. Permissão e abertura da porta USB', '2. USB port permission & open', locale)
          : tr('2. Permissão e conexão GATT BLE', '2. BLE permission & GATT connect', locale),
      status: 'fail',
      detail: msg,
      hint: getDiagnosticHintForCause(cause, options.kind, locale),
    });
    await link.close().catch(() => {});
    return {
      kind: options.kind,
      ok: false,
      cause,
      steps,
      echoMatched: false,
      receivedPreview: '',
      latencyMs: null,
    };
  }

  upsertStep({
    id: 'connect',
    title:
      options.kind === 'serial'
        ? tr('2. Permissão e abertura da porta USB', '2. USB port permission & open', locale)
        : tr('2. Permissão e conexão GATT BLE', '2. BLE permission & GATT connect', locale),
    status: 'pass',
    detail:
      options.kind === 'serial'
        ? tr(`Porta aberta com sucesso em ${baudRate} baud.`, `Port opened successfully at ${baudRate} baud.`, locale)
        : tr('Servidor GATT e características NUS (TX/RX) prontos.', 'GATT server and NUS characteristics (TX/RX) ready.', locale),
  });

  // Step 3: Echo / loopback test
  upsertStep({
    id: 'loopback',
    title: tr('3. Teste de eco / loopback', '3. Echo / loopback test', locale),
    status: 'running',
    detail: tr(
      `Enviando "${probePayload}" e aguardando retorno (${timeoutMs} ms)...`,
      `Sending "${probePayload}" and waiting for reply (${timeoutMs} ms)...`,
      locale,
    ),
  });

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let received = '';
  let echoMatched = false;
  let latencyMs: number | null = null;
  let writeError: unknown = null;

  try {
    const startedAt = Date.now();
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve();
      };

      const unsub = link.onData((bytes) => {
        received += decoder.decode(bytes, { stream: true });
        if (received.includes(probePayload)) {
          echoMatched = true;
          latencyMs = Math.max(1, Date.now() - startedAt);
          finish();
        }
      });

      const timer = setTimeout(finish, timeoutMs);

      link.write(encoder.encode(`${probePayload}\n`)).catch((err) => {
        writeError = err;
        finish();
      });
    });
    received += decoder.decode();
  } finally {
    await link.close().catch(() => {});
  }

  const preview = received.replace(/[\r\n]+/g, ' ').trim().slice(0, 80);

  if (writeError) {
    const cause = classifyPhysicalLinkError(writeError);
    const msg = writeError instanceof Error ? writeError.message : String(writeError);
    upsertStep({
      id: 'loopback',
      title: tr('3. Teste de eco / loopback', '3. Echo / loopback test', locale),
      status: 'fail',
      detail: tr(`Falha ao transmitir ping: ${msg}`, `Failed to send ping: ${msg}`, locale),
      hint: getDiagnosticHintForCause(cause, options.kind, locale),
    });
    return {
      kind: options.kind,
      ok: false,
      cause,
      steps,
      echoMatched: false,
      receivedPreview: preview,
      latencyMs: null,
    };
  }

  if (echoMatched) {
    upsertStep({
      id: 'loopback',
      title: tr('3. Teste de eco / loopback', '3. Echo / loopback test', locale),
      status: 'pass',
      detail: tr(
        `Eco "${probePayload}" confirmado em ${latencyMs ?? 1} ms.`,
        `Echo "${probePayload}" confirmed in ${latencyMs ?? 1} ms.`,
        locale,
      ),
    });
  } else if (preview.length > 0) {
    upsertStep({
      id: 'loopback',
      title: tr('3. Teste de eco / loopback', '3. Echo / loopback test', locale),
      status: 'warn',
      detail: tr(
        `Dados recebidos ("${preview}"), mas sem eco exato de "${probePayload}".`,
        `Received data ("${preview}"), but no exact "${probePayload}" echo.`,
        locale,
      ),
      hint: tr(
        'A porta está comunicando! Se os caracteres vierem ilegíveis, ajuste o baud rate.',
        'The port is communicating! If characters look garbled, adjust the baud rate.',
        locale,
      ),
    });
  } else {
    upsertStep({
      id: 'loopback',
      title: tr('3. Teste de eco / loopback', '3. Echo / loopback test', locale),
      status: 'warn',
      detail: tr(
        `Porta aberta, mas sem resposta em ${timeoutMs} ms.`,
        `Port opened, but no reply within ${timeoutMs} ms.`,
        locale,
      ),
      hint: getDiagnosticHintForCause('timeout', options.kind, locale),
    });
  }

  upsertStep({
    id: 'cleanup',
    title: tr('4. Liberação da porta', '4. Port release', locale),
    status: 'pass',
    detail: tr(
      'Conexão de teste encerrada; pronto para clicar em Conectar.',
      'Test connection closed; ready to click Connect.',
      locale,
    ),
  });

  return {
    kind: options.kind,
    ok: echoMatched,
    cause: echoMatched ? null : 'timeout',
    steps,
    echoMatched,
    receivedPreview: preview,
    latencyMs,
  };
}
