/**
 * Parses an Intel HEX string into ATmega328P flash program memory (16-bit words).
 */
export function parseIntelHex(hex: string, flashSizeBytes = 32768): Uint16Array {
  const bytes = new Uint8Array(flashSizeBytes);
  const lines = hex.split(/\r?\n/);

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx].trim();
    if (!line) continue;
    if (!line.startsWith(':')) {
      throw new Error(`Invalid Intel HEX line ${lineIdx + 1}: missing ':'`);
    }
    if (line.length < 11) {
      throw new Error(`Invalid Intel HEX line ${lineIdx + 1}: too short`);
    }

    const byteCount = parseInt(line.slice(1, 3), 16);
    const address = parseInt(line.slice(3, 7), 16);
    const recordType = parseInt(line.slice(7, 9), 16);
    const expectedLen = 11 + byteCount * 2;

    if (line.length !== expectedLen) {
      throw new Error(`Invalid Intel HEX line ${lineIdx + 1}: length mismatch`);
    }

    let checksum = byteCount + (address >> 8) + (address & 0xff) + recordType;
    for (let i = 0; i < byteCount; i++) {
      const b = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
      if (Number.isNaN(b)) {
        throw new Error(`Invalid Intel HEX byte on line ${lineIdx + 1}`);
      }
      checksum += b;
      if (recordType === 0x00 && address + i < flashSizeBytes) {
        bytes[address + i] = b;
      }
    }

    const fileChecksum = parseInt(line.slice(9 + byteCount * 2, 11 + byteCount * 2), 16);
    const computedChecksum = (-checksum) & 0xff;
    if (fileChecksum !== computedChecksum) {
      throw new Error(
        `Intel HEX checksum mismatch on line ${lineIdx + 1}: expected ${computedChecksum.toString(16)}, got ${fileChecksum.toString(16)}`,
      );
    }

    if (recordType === 0x01) break;
  }

  return new Uint16Array(bytes.buffer);
}
