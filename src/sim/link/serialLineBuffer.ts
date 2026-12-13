/**
 * Buffers streamed UTF-8 bytes into lines for the Serial Monitor,
 * flushing incomplete lines after a short idle window so `Serial.print` without `\n` is visible.
 */
export class SerialLineBuffer {
  private decoder = new TextDecoder('utf-8', { fatal: false });
  private buffer = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly flushDelayMs: number;
  private readonly onLine: (line: string) => void;

  constructor(onLine: (line: string) => void, flushDelayMs = 140) {
    this.onLine = onLine;
    this.flushDelayMs = flushDelayMs;
  }

  push(bytes: Uint8Array): void {
    this.clearTimer();
    this.buffer += this.decoder.decode(bytes, { stream: true });
    let nl = this.buffer.indexOf('\n');
    while (nl !== -1) {
      const line = this.buffer.slice(0, nl).replace(/\r$/, '');
      this.buffer = this.buffer.slice(nl + 1);
      this.onLine(line);
      nl = this.buffer.indexOf('\n');
    }
    if (this.buffer.length >= 256) {
      this.flush();
    } else if (this.buffer.length > 0 && this.flushDelayMs > 0) {
      this.timer = setTimeout(() => this.flush(), this.flushDelayMs);
    }
  }

  flush(): void {
    this.clearTimer();
    const tail = this.buffer.replace(/\r$/, '');
    this.buffer = '';
    if (tail.length > 0) {
      this.onLine(tail);
    }
  }

  clear(): void {
    this.clearTimer();
    this.buffer = '';
    this.decoder = new TextDecoder('utf-8', { fatal: false });
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
