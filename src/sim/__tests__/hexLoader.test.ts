import { describe, expect, it } from 'vitest';
import { parseIntelHex } from '../hexLoader';

describe('parseIntelHex', () => {
  it('parses valid Intel HEX records into 16-bit program memory', () => {
    // 2 bytes at 0x0000: 0x0C 0x94 -> word 0x940C, checksum = -(0x02+0x0C+0x94) & 0xff = 0x5E
    const hex = [
      ':020000000C945E',
      ':00000001FF',
    ].join('\n');
    const prog = parseIntelHex(hex, 128);
    expect(prog[0]).toBe(0x940c);
  });

  it('rejects invalid checksum', () => {
    const hex = ':020000000C9400\n:00000001FF';
    expect(() => parseIntelHex(hex)).toThrow(/checksum/i);
  });

  it('rejects malformed lines without colon', () => {
    expect(() => parseIntelHex('020000000C9464')).toThrow(/missing ':'/);
  });
});
