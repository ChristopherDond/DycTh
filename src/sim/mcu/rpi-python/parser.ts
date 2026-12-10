import type { CodeLine, Expr, Stmt, Tok, TokKind } from './types';

const TWO_CHAR_OPS = new Set(['==', '!=', '<=', '>=', '//', '<<', '>>', '+=', '-=', '*=']);
const SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', '&', '|', '^', '~']);

export function stripComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

export function tokenizeExpr(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    // Prefixed string literals: f"...", b"..."
    if ((ch === 'f' || ch === 'F' || ch === 'b' || ch === 'B') && (src[i + 1] === '"' || src[i + 1] === "'")) {
      const prefix = ch.toLowerCase();
      const q = src[i + 1];
      i += 2;
      let out = '';
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\' && i + 1 < src.length) {
          const esc = src[i + 1];
          out += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc;
          i += 2;
        } else {
          out += src[i++];
        }
      }
      i++;
      toks.push({ kind: prefix === 'f' ? 'fstr' : 'str', val: out });
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      let out = '';
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\' && i + 1 < src.length) {
          const esc = src[i + 1];
          out += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc;
          i += 2;
        } else {
          out += src[i++];
        }
      }
      i++;
      toks.push({ kind: 'str', val: out });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      if (ch === '0' && (src[end] === 'x' || src[end] === 'X' || src[end] === 'b' || src[end] === 'B')) {
        end++;
        while (end < src.length && /[0-9a-fA-F_]/.test(src[end])) end++;
      } else {
        while (end < src.length && /[0-9._]/.test(src[end])) end++;
      }
      toks.push({ kind: 'num', val: src.slice(i, end).replace(/_/g, '') });
      i = end;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let end = i + 1;
      while (end < src.length && /[a-zA-Z0-9_]/.test(src[end])) end++;
      toks.push({ kind: 'id', val: src.slice(i, end) });
      i = end;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      toks.push({ kind: 'op', val: two });
      i += 2;
      continue;
    }
    if (SINGLE_OPS.has(ch)) {
      toks.push({ kind: 'op', val: ch });
      i++;
      continue;
    }
    i++;
  }
  toks.push({ kind: 'eof', val: '' });
  return toks;
}

export function parseExpr(src: string): Expr {
  const toks = tokenizeExpr(src);
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];
  const match = (kind: TokKind, val?: string) => {
    const t = peek();
    if (t.kind === kind && (val === undefined || t.val === val)) {
      pos++;
      return true;
    }
    return false;
  };

  function parseOr(): Expr {
    let left = parseAnd();
    while (match('id', 'or')) left = { kind: 'bin', op: 'or', left, right: parseAnd() };
    return left;
  }
  function parseAnd(): Expr {
    let left = parseNot();
    while (match('id', 'and')) left = { kind: 'bin', op: 'and', left, right: parseNot() };
    return left;
  }
  function parseNot(): Expr {
    if (match('id', 'not')) return { kind: 'unary', op: 'not', arg: parseNot() };
    return parseCmp();
  }
  function parseCmp(): Expr {
    let left = parseBitOr();
    while (true) {
      const t = peek();
      if (t.kind === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.val)) {
        next();
        left = { kind: 'bin', op: t.val, left, right: parseBitOr() };
      } else if (t.kind === 'id' && t.val === 'in') {
        next();
        left = { kind: 'bin', op: 'in', left, right: parseBitOr() };
      } else if (t.kind === 'id' && t.val === 'not' && toks[pos + 1]?.kind === 'id' && toks[pos + 1].val === 'in') {
        pos += 2;
        left = { kind: 'bin', op: 'not in', left, right: parseBitOr() };
      } else {
        break;
      }
    }
    return left;
  }
  function parseBitOr(): Expr {
    let left = parseBitXor();
    while (match('op', '|')) left = { kind: 'bin', op: '|', left, right: parseBitXor() };
    return left;
  }
  function parseBitXor(): Expr {
    let left = parseBitAnd();
    while (match('op', '^')) left = { kind: 'bin', op: '^', left, right: parseBitAnd() };
    return left;
  }
  function parseBitAnd(): Expr {
    let left = parseShift();
    while (match('op', '&')) left = { kind: 'bin', op: '&', left, right: parseShift() };
    return left;
  }
  function parseShift(): Expr {
    let left = parseAdd();
    while (peek().kind === 'op' && (peek().val === '<<' || peek().val === '>>')) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseAdd() };
    }
    return left;
  }
  function parseAdd(): Expr {
    let left = parseMul();
    while (peek().kind === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseMul() };
    }
    return left;
  }
  function parseMul(): Expr {
    let left = parseUnary();
    while (peek().kind === 'op' && ['*', '/', '//', '%'].includes(peek().val)) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseUnary() };
    }
    return left;
  }
  function parseUnary(): Expr {
    if (peek().kind === 'op' && (peek().val === '-' || peek().val === '+' || peek().val === '~')) {
      const op = next().val;
      return { kind: 'unary', op, arg: parseUnary() };
    }
    return parsePostfix();
  }
  function parsePostfix(): Expr {
    let node = parsePrimary();
    while (true) {
      if (match('op', '.')) {
        const prop = next().val;
        node = { kind: 'attr', obj: node, prop };
      } else if (match('op', '[')) {
        const key = parseOr();
        match('op', ']');
        node = { kind: 'index', obj: node, key };
      } else if (match('op', '(')) {
        const args: Array<{ kw?: string; expr: Expr }> = [];
        while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === ')')) {
          if (peek().kind === 'id' && toks[pos + 1]?.kind === 'op' && toks[pos + 1].val === '=') {
            const kw = next().val;
            next();
            args.push({ kw, expr: parseOr() });
          } else {
            args.push({ expr: parseOr() });
          }
          if (!match('op', ',')) break;
        }
        match('op', ')');
        node = { kind: 'call', callee: node, args };
      } else {
        break;
      }
    }
    return node;
  }
  function parsePrimary(): Expr {
    const t = peek();
    if (t.kind === 'num') {
      next();
      const num =
        t.val.startsWith('0x') || t.val.startsWith('0X')
          ? parseInt(t.val, 16)
          : t.val.startsWith('0b') || t.val.startsWith('0B')
            ? parseInt(t.val.slice(2), 2)
            : Number(t.val);
      return { kind: 'lit', value: num };
    }
    if (t.kind === 'str') {
      next();
      return { kind: 'lit', value: t.val };
    }
    if (t.kind === 'fstr') {
      next();
      return { kind: 'fstr', raw: t.val };
    }
    if (t.kind === 'id') {
      next();
      if (t.val === 'True') return { kind: 'lit', value: true };
      if (t.val === 'False') return { kind: 'lit', value: false };
      if (t.val === 'None') return { kind: 'lit', value: null };
      return { kind: 'var', name: t.val };
    }
    if (match('op', '(')) {
      if (match('op', ')')) return { kind: 'list', items: [] };
      const first = parseOr();
      if (match('op', ',')) {
        const items = [first];
        while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === ')')) {
          items.push(parseOr());
          if (!match('op', ',')) break;
        }
        match('op', ')');
        return { kind: 'list', items };
      }
      match('op', ')');
      return first;
    }
    if (match('op', '[')) {
      const items: Expr[] = [];
      while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === ']')) {
        items.push(parseOr());
        if (!match('op', ',')) break;
      }
      match('op', ']');
      return { kind: 'list', items };
    }
    if (match('op', '{')) {
      const pairs: Array<[Expr, Expr]> = [];
      while (peek().kind !== 'eof' && !(peek().kind === 'op' && peek().val === '}')) {
        const k = parseOr();
        match('op', ':');
        const v = parseOr();
        pairs.push([k, v]);
        if (!match('op', ',')) break;
      }
      match('op', '}');
      return { kind: 'dict', pairs };
    }
    next();
    return { kind: 'lit', value: null };
  }

  return parseOr();
}

function findTopLevelAssign(text: string): { target: string; op: string; rhs: string } | null {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0) {
      const two = text.slice(i, i + 2);
      if (two === '+=' || two === '-=' || two === '*=') {
        return { target: text.slice(0, i).trim(), op: two, rhs: text.slice(i + 2).trim() };
      }
      if (ch === '=' && text[i + 1] !== '=' && !['!', '<', '>'].includes(text[i - 1] ?? '')) {
        return { target: text.slice(0, i).trim(), op: '=', rhs: text.slice(i + 1).trim() };
      }
    }
  }
  return null;
}

export function parsePythonProgram(source: string): Stmt[] {
  const lines: CodeLine[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const cleaned = stripComment(raw);
    if (!cleaned.trim()) continue;
    const expanded = cleaned.replace(/\t/g, '    ');
    const indent = expanded.length - expanded.trimStart().length;
    lines.push({ indent, text: expanded.trim() });
  }

  let idx = 0;
  function parseBlock(minIndent: number): Stmt[] {
    const stmts: Stmt[] = [];
    while (idx < lines.length && lines[idx].indent >= minIndent) {
      const cur = lines[idx];
      const text = cur.text;
      idx++;

      if (text === 'pass') {
        stmts.push({ kind: 'pass' });
      } else if (text === 'break') {
        stmts.push({ kind: 'break' });
      } else if (text === 'continue') {
        stmts.push({ kind: 'continue' });
      } else if (text === 'return' || text.startsWith('return ')) {
        const rhs = text.slice(6).trim();
        stmts.push({ kind: 'return', expr: rhs ? parseExpr(rhs) : undefined });
      } else if (text.startsWith('import ')) {
        const parts = text.slice(7).split(',');
        for (const p of parts) {
          const m = /^([a-zA-Z0-9_.]+)(?:\s+as\s+([a-zA-Z0-9_]+))?$/.exec(p.trim());
          if (m) stmts.push({ kind: 'import', module: m[1], alias: m[2] });
        }
      } else if (text.startsWith('from ')) {
        const m = /^from\s+([a-zA-Z0-9_.]+)\s+import\s+(.+)$/.exec(text);
        if (m) {
          const names = m[2].split(',').map((item) => {
            const nm = /^([a-zA-Z0-9_*]+)(?:\s+as\s+([a-zA-Z0-9_]+))?$/.exec(item.trim());
            return nm ? { name: nm[1], alias: nm[2] } : { name: item.trim() };
          });
          stmts.push({ kind: 'import', module: m[1], names });
        }
      } else if (text.startsWith('if ') && text.endsWith(':')) {
        const branches: Array<{ cond?: Expr; body: Stmt[] }> = [
          { cond: parseExpr(text.slice(3, -1)), body: parseBlock(cur.indent + 1) },
        ];
        while (idx < lines.length && lines[idx].indent === cur.indent) {
          const t2 = lines[idx].text;
          if (t2.startsWith('elif ') && t2.endsWith(':')) {
            idx++;
            branches.push({ cond: parseExpr(t2.slice(5, -1)), body: parseBlock(cur.indent + 1) });
          } else if (t2 === 'else:') {
            idx++;
            branches.push({ body: parseBlock(cur.indent + 1) });
            break;
          } else {
            break;
          }
        }
        stmts.push({ kind: 'if', branches });
      } else if (text.startsWith('while ') && text.endsWith(':')) {
        const cond = parseExpr(text.slice(6, -1));
        const body = parseBlock(cur.indent + 1);
        stmts.push({ kind: 'while', cond, body });
      } else if (text.startsWith('for ') && text.endsWith(':')) {
        const m = /^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+in\s+(.+):$/.exec(text);
        const body = parseBlock(cur.indent + 1);
        if (m) stmts.push({ kind: 'for', varName: m[1], iter: parseExpr(m[2]), body });
      } else if (text.startsWith('def ') && text.endsWith(':')) {
        const m = /^def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\):$/.exec(text);
        const body = parseBlock(cur.indent + 1);
        if (m) {
          const params = m[2]
            .split(',')
            .map((p) => p.trim().split('=')[0].trim())
            .filter(Boolean);
          stmts.push({ kind: 'def', name: m[1], params, body });
        }
      } else if (text === 'try:') {
        const body = parseBlock(cur.indent + 1);
        let exceptBody: Stmt[] = [];
        if (idx < lines.length && lines[idx].indent === cur.indent && lines[idx].text.startsWith('except')) {
          idx++;
          exceptBody = parseBlock(cur.indent + 1);
        }
        stmts.push({ kind: 'try', body, exceptBody });
      } else {
        const assign = findTopLevelAssign(text);
        if (assign) {
          stmts.push({ kind: 'assign', target: assign.target, op: assign.op, expr: parseExpr(assign.rhs) });
        } else {
          stmts.push({ kind: 'expr', expr: parseExpr(text) });
        }
      }
    }
    return stmts;
  }

  return parseBlock(0);
}
