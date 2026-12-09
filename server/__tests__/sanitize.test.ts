import { describe, expect, it } from 'vitest';
import { COMPILE_LIMITS, sanitizeExtraFiles, sanitizeStderr, validateSourceCode, ValidationError } from '../core/sanitize';

describe('server/core/sanitize', () => {
  it('allows standard Arduino and local relative includes', () => {
    expect(() =>
      validateSourceCode('#include <Arduino.h>\n#include "helper.h"\nvoid setup(){} void loop(){}'),
    ).not.toThrow();
  });

  it('rejects malicious #include, #include_next and #embed paths', () => {
    const payloads = [
      '#include "/etc/passwd"',
      '#include </etc/shadow>',
      '#include "../secret.h"',
      '#include "sub/../../secret.h"',
      '#include "C:\\Windows\\win.ini"',
      '#include "\\\\server\\share\\x.h"',
      '#include "http://evil.example/x.h"',
      '#include "file:///etc/passwd"',
      '#include_next "/etc/passwd"',
      '#embed "/etc/passwd"',
    ];
    for (const code of payloads) {
      expect(() => validateSourceCode(code), `should reject: ${code}`).toThrow(ValidationError);
    }
  });

  it('rejects sketch.ino overwrite, unsafe filenames, and oversized extra files', () => {
    expect(() => sanitizeExtraFiles({ 'sketch.ino': 'void loop(){}' })).toThrow(ValidationError);
    expect(() => sanitizeExtraFiles({ 'SKETCH.INO': 'void loop(){}' })).toThrow(ValidationError);
    expect(() => sanitizeExtraFiles({ '../evil.h': 'int x;' })).toThrow(ValidationError);
    expect(() => sanitizeExtraFiles({ '.hidden.h': 'int x;' })).toThrow(ValidationError);
    expect(() => sanitizeExtraFiles({ 'evil.sh': 'rm -rf /' })).toThrow(ValidationError);
    expect(() => sanitizeExtraFiles({ 'a.h': '#include "/etc/passwd"' })).toThrow(ValidationError);
    expect(() => sanitizeExtraFiles({ 'big.h': 'a'.repeat(COMPILE_LIMITS.maxExtraFileBytes + 1) })).toThrow(ValidationError);

    const tooMany: Record<string, string> = {};
    for (let i = 0; i <= COMPILE_LIMITS.maxExtraFiles; i++) tooMany[`f${i}.h`] = 'int x;';
    expect(() => sanitizeExtraFiles(tooMany)).toThrow(ValidationError);

    expect(sanitizeExtraFiles({ 'helper.h': 'int add(int a, int b);', 'helper.cpp': '#include "helper.h"' })).toEqual({
      'helper.h': 'int add(int a, int b);',
      'helper.cpp': '#include "helper.h"',
    });
  });

  it('strips host Unix and Windows paths from compiler stderr', () => {
    const unixErr = '/tmp/dycth-ino-abc/sketch/sketch.ino:4:2: error: expected ; before /usr/include/stdio.h';
    const cleanUnix = sanitizeStderr(unixErr, '/tmp/dycth-ino-abc/sketch');
    expect(cleanUnix).not.toContain('/tmp/dycth-ino-abc');
    expect(cleanUnix).not.toContain('/usr/include');
    expect(cleanUnix).toContain('sketch.ino:4:2');

    const winErr = 'C:\\Users\\admin\\AppData\\Local\\Temp\\dycth-ino-1\\sketch\\sketch.ino:2:1: error: boom';
    const cleanWin = sanitizeStderr(winErr, 'C:\\Users\\admin\\AppData\\Local\\Temp\\dycth-ino-1\\sketch');
    expect(cleanWin).not.toContain('C:\\Users\\admin');
    expect(cleanWin).toContain('sketch.ino:2:1');
  });
});
