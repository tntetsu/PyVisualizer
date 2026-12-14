/**
 * lib/re-core.js — 正規表現の読み取りと照合（re モジュールの中身。ADR-041）
 *
 * - 読み取りは CPython 3.12 の re/_parser.py を写す（構文・エラーの文面と位置。re.error の元）
 * - 照合はバックトラックで、CPython の _sre（sre_lib.h）と同じ順に試す：貪欲・最短・強欲（possessive）の繰り返し、
 *   アトミックグループ、先読み・後読み、後方参照、条件付きのグループ（(?(1)…|…)）。繰り返しの 1 回が空に
 *   合ったら、それ以上繰り返さない（_sre と同じ）。\d・\w・\s・\b は str の Unicode の意味（ASCII フラグなら ASCII）
 * - 文字列は、エンジンのほかの所と同じく UTF-16 の単位で数える
 */

export const FLAG = { TEMPLATE: 1, IGNORECASE: 2, LOCALE: 4, MULTILINE: 8, DOTALL: 16, UNICODE: 32, VERBOSE: 64, DEBUG: 128, ASCII: 256 };
const INLINE = { i: FLAG.IGNORECASE, L: FLAG.LOCALE, m: FLAG.MULTILINE, s: FLAG.DOTALL, x: FLAG.VERBOSE, a: FLAG.ASCII, t: FLAG.TEMPLATE, u: FLAG.UNICODE };
const TYPE_FLAGS = FLAG.ASCII | FLAG.LOCALE | FLAG.UNICODE;
const GLOBAL_FLAGS = FLAG.DEBUG | FLAG.TEMPLATE;
export const MAXREPEAT = 4294967295;
const MAXGROUPS = 1073741823;

/** re.error の元（msg・位置）。pos が null なら位置なし（後読みの幅など） */
export class ReError {
  constructor(msg, pos = null) { this.msg = msg; this.pos = pos; }
}
/** まだ扱わない書き方（\N{名前}） */
export class ReUnsupported {
  constructor(what) { this.what = what; }
}
/** 繰り返しの回数が大きすぎる（CPython は OverflowError） */
export class ReOverflow {
  constructor(msg) { this.msg = msg; }
}

const SPECIAL = '.\\[{()*+?^$|';
const DIGITS = '0123456789';
const OCT = '01234567';
const HEX = '0123456789abcdefABCDEF';
const isAsciiLetter = (c) => /^[A-Za-z]$/.test(c);
const WHITESPACE = ' \t\n\r\v\f';
const ESCAPES = { '\\a': 7, '\\b': 8, '\\f': 12, '\\n': 10, '\\r': 13, '\\t': 9, '\\v': 11, '\\\\': 92 };
const CATEGORIES = {
  '\\A': { op: 'AT', at: 'BEGIN_STRING' }, '\\b': { op: 'AT', at: 'BOUNDARY' }, '\\B': { op: 'AT', at: 'NON_BOUNDARY' },
  '\\Z': { op: 'AT', at: 'END_STRING' },
  '\\d': { op: 'IN', items: [{ op: 'CAT', cat: 'DIGIT' }] }, '\\D': { op: 'IN', items: [{ op: 'CAT', cat: 'NOT_DIGIT' }] },
  '\\s': { op: 'IN', items: [{ op: 'CAT', cat: 'SPACE' }] }, '\\S': { op: 'IN', items: [{ op: 'CAT', cat: 'NOT_SPACE' }] },
  '\\w': { op: 'IN', items: [{ op: 'CAT', cat: 'WORD' }] }, '\\W': { op: 'IN', items: [{ op: 'CAT', cat: 'NOT_WORD' }] },
};
const UNIT_OPS = new Set(['ANY', 'IN', 'LIT', 'NLIT']);
const isIdentifier = (s) => /^[\p{L}\p{Nl}_][\p{L}\p{Nl}\p{Mn}\p{Mc}\p{Nd}\p{Pc}]*$/u.test(s);
const isDecimalAscii = (s) => /^[0-9]+$/.test(s);

class Tokenizer {
  constructor(string) {
    this.string = string;
    this.index = 0;
    this.next = null;
    this.advance();
  }
  advance() {
    const index = this.index;
    if (index >= this.string.length) { this.next = null; return; }
    let ch = this.string[index];
    let end = index + 1;
    if (ch === '\\') {
      if (end >= this.string.length) throw new ReError('bad escape (end of pattern)', this.string.length - 1);
      ch += this.string[end];
      end++;
    }
    this.index = end;
    this.next = ch;
  }
  match(ch) { if (ch === this.next) { this.advance(); return true; } return false; }
  get() { const t = this.next; this.advance(); return t; }
  getwhile(n, set) {
    let r = '';
    for (let i = 0; i < n; i++) {
      const c = this.next;
      if (c === null || !set.includes(c)) break;
      r += c; this.advance();
    }
    return r;
  }
  getuntil(term, name) {
    let r = '';
    for (;;) {
      const c = this.next;
      this.advance();
      if (c === null) {
        if (!r) throw this.error(`missing ${name}`);
        throw this.error(`missing ${term}, unterminated name`, r.length);
      }
      if (c === term) { if (!r) throw this.error(`missing ${name}`, 1); break; }
      r += c;
    }
    return r;
  }
  tell() { return this.index - (this.next ? this.next.length : 0); }
  seek(i) { this.index = i; this.advance(); }
  error(msg, offset = 0) { return new ReError(msg, this.tell() - offset); }
  checkgroupname(name, offset) {
    if (!isIdentifier(name)) throw this.error(`bad character in group name ${pyStrRepr(name)}`, name.length + offset);
  }
}

/** エラーの文面に入れる str の repr（%r。印字できない文字はこの用途では出ないので簡単な形） */
function pyStrRepr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  return q + s.replace(/\\/g, '\\\\').replace(q === "'" ? /'/g : /(?!)/g, "\\'") + q;
}

class State {
  constructor(flags) {
    this.flags = flags;
    this.groupdict = new Map();
    this.groupwidths = [null];
    this.lookbehindgroups = null;
    this.grouprefpos = new Map();
  }
  get groups() { return this.groupwidths.length; }
  opengroup(name) {
    const gid = this.groups;
    this.groupwidths.push(null);
    if (this.groups > MAXGROUPS) throw new ReError('too many groups');
    if (name !== null) {
      if (this.groupdict.has(name)) {
        throw new ReError(`redefinition of group name ${pyStrRepr(name)} as group ${gid}; was group ${this.groupdict.get(name)}`);
      }
      this.groupdict.set(name, gid);
    }
    return gid;
  }
  closegroup(gid, p) { this.groupwidths[gid] = getwidth(p, this); }
  checkgroup(gid) { return gid < this.groups && this.groupwidths[gid] !== null; }
  checklookbehindgroup(gid, source) {
    if (this.lookbehindgroups !== null) {
      if (!this.checkgroup(gid)) throw source.error('cannot refer to an open group');
      if (gid >= this.lookbehindgroups) throw source.error('cannot refer to group defined in the same lookbehind subpattern');
    }
  }
}

const MAXWIDTH = Infinity;
/** 部分パターンの幅（最小・最大）。CPython の SubPattern.getwidth */
function getwidth(seq, state) {
  let lo = 0, hi = 0;
  for (const n of seq) {
    if (n.op === 'BRANCH') {
      let i = MAXWIDTH, j = 0;
      for (const b of n.items) { const [l, h] = getwidth(b, state); i = Math.min(i, l); j = Math.max(j, h); }
      lo += i; hi += j;
    } else if (n.op === 'ATOMIC' || n.op === 'SUB') {
      const [i, j] = getwidth(n.p, state); lo += i; hi += j;
    } else if (n.op === 'REPEAT') {
      const [i, j] = getwidth(n.item, state);
      lo += i * n.min;
      if (n.max === MAXREPEAT && j) hi = MAXWIDTH; else hi += j * n.max;
    } else if (UNIT_OPS.has(n.op)) {
      lo += 1; hi += 1;
    } else if (n.op === 'GROUPREF') {
      const [i, j] = state.groupwidths[n.g]; lo += i; hi += j;
    } else if (n.op === 'GREF_EXISTS') {
      let [i, j] = getwidth(n.yes, state);
      if (n.no !== null) { const [l, h] = getwidth(n.no, state); i = Math.min(i, l); j = Math.max(j, h); } else i = 0;
      lo += i; hi += j;
    }
  }
  return [lo, hi];
}

function classEscape(source, escape) {
  if (ESCAPES[escape] !== undefined) return { op: 'LIT', c: ESCAPES[escape] };
  const cat = CATEGORIES[escape];
  if (cat && cat.op === 'IN') return cat;
  const c = escape.slice(1, 2);
  if (c === 'x' || c === 'u' || c === 'U') {
    const n = { x: 2, u: 4, U: 8 }[c];
    escape += source.getwhile(n, HEX);
    if (escape.length !== n + 2) throw source.error(`incomplete escape ${escape}`, escape.length);
    const v = parseInt(escape.slice(2), 16);
    if (v > 0x10ffff) throw source.error(`bad escape ${escape}`, escape.length);
    return { op: 'LIT', c: v };
  }
  if (c === 'N') throw new ReUnsupported('\\N{…}');
  if (OCT.includes(c)) {
    escape += source.getwhile(2, OCT);
    const v = parseInt(escape.slice(1), 8);
    if (v > 0o377) throw source.error(`octal escape value ${escape} outside of range 0-0o377`, escape.length);
    return { op: 'LIT', c: v };
  }
  if (!DIGITS.includes(c) && escape.length === 2) {
    if (isAsciiLetter(c)) throw source.error(`bad escape ${escape}`, escape.length);
    return { op: 'LIT', c: escape.charCodeAt(1) };
  }
  throw source.error(`bad escape ${escape}`, escape.length);
}

function escapeExpr(source, escape, state) {
  const cat = CATEGORIES[escape];
  if (cat) return cat;
  if (ESCAPES[escape] !== undefined) return { op: 'LIT', c: ESCAPES[escape] };
  const c = escape.slice(1, 2);
  if (c === 'x' || c === 'u' || c === 'U') return classEscape(source, escape);
  if (c === 'N') throw new ReUnsupported('\\N{…}');
  if (c === '0') {
    escape += source.getwhile(2, OCT);
    return { op: 'LIT', c: parseInt(escape.slice(1), 8) };
  }
  if (DIGITS.includes(c)) {
    if (source.next !== null && DIGITS.includes(source.next)) {
      escape += source.get();
      if (OCT.includes(escape[1]) && OCT.includes(escape[2]) && source.next !== null && OCT.includes(source.next)) {
        escape += source.get();
        const v = parseInt(escape.slice(1), 8);
        if (v > 0o377) throw source.error(`octal escape value ${escape} outside of range 0-0o377`, escape.length);
        return { op: 'LIT', c: v };
      }
    }
    const group = parseInt(escape.slice(1), 10);
    if (group < state.groups) {
      if (!state.checkgroup(group)) throw source.error('cannot refer to an open group', escape.length);
      state.checklookbehindgroup(group, source);
      return { op: 'GROUPREF', g: group };
    }
    throw source.error(`invalid group reference ${group}`, escape.length - 1);
  }
  // ここに来る \ の組は 2 文字（Tokenizer が \ と次の 1 文字を組にする）
  if (isAsciiLetter(c)) throw source.error(`bad escape ${escape}`, escape.length);
  return { op: 'LIT', c: escape.charCodeAt(1) };
}

function parseSub(source, state, verbose, nested) {
  const items = [];
  for (;;) {
    items.push(parseSeq(source, state, verbose, nested + 1, !nested && items.length === 0));
    if (!source.match('|')) break;
    if (!nested) verbose = state.flags & FLAG.VERBOSE;
  }
  if (items.length === 1) return items[0];
  // どの選択肢も 1 文字の物なら、文字の集合にまとめる（CPython の _parse_sub と同じ。a|b|[cd] → [abcd]）
  const set = [];
  for (const it of items) {
    if (it.length !== 1) return [{ op: 'BRANCH', items }];
    if (it[0].op === 'LIT') set.push(it[0]);
    else if (it[0].op === 'IN' && it[0].items[0].op !== 'NEGATE') set.push(...it[0].items);
    else return [{ op: 'BRANCH', items }];
  }
  return [{ op: 'IN', items: set }];
}

function parseFlags(source, state, ch) {
  let add = 0, del = 0;
  if (ch !== '-') {
    for (;;) {
      const flag = INLINE[ch];
      if (ch === 'L') throw source.error("bad inline flags: cannot use 'L' flag with a str pattern");
      add |= flag;
      if ((flag & TYPE_FLAGS) && (add & TYPE_FLAGS) !== flag) throw source.error("bad inline flags: flags 'a', 'u' and 'L' are incompatible");
      ch = source.get();
      if (ch === null) throw source.error('missing -, : or )');
      if (')-:'.includes(ch)) break;
      if (INLINE[ch] === undefined) throw source.error(/^\p{L}$/u.test(ch) ? 'unknown flag' : 'missing -, : or )', ch.length);
    }
  }
  if (ch === ')') { state.flags |= add; return null; }
  if (add & GLOBAL_FLAGS) throw source.error('bad inline flags: cannot turn on global flag', 1);
  if (ch === '-') {
    ch = source.get();
    if (ch === null) throw source.error('missing flag');
    if (INLINE[ch] === undefined) throw source.error(/^\p{L}$/u.test(ch) ? 'unknown flag' : 'missing flag', ch.length);
    for (;;) {
      const flag = INLINE[ch];
      if (flag & TYPE_FLAGS) throw source.error("bad inline flags: cannot turn off flags 'a', 'u' and 'L'");
      del |= flag;
      ch = source.get();
      if (ch === null) throw source.error('missing :');
      if (ch === ':') break;
      if (INLINE[ch] === undefined) throw source.error(/^\p{L}$/u.test(ch) ? 'unknown flag' : 'missing :', ch.length);
    }
  }
  if (del & GLOBAL_FLAGS) throw source.error('bad inline flags: cannot turn off global flag', 1);
  if (add & del) throw source.error('bad inline flags: flag turned on and off', 1);
  return [add, del];
}

function parseSeq(source, state, verbose, nested, first = false) {
  const seq = [];
  for (;;) {
    let ch = source.next;
    if (ch === null || ch === '|' || ch === ')') break;
    source.get();
    if (verbose) {
      if (WHITESPACE.includes(ch)) continue;
      if (ch === '#') {
        for (;;) { ch = source.get(); if (ch === null || ch === '\n') break; }
        continue;
      }
    }
    if (ch[0] === '\\') {
      seq.push(escapeExpr(source, ch, state));
    } else if (!SPECIAL.includes(ch)) {
      seq.push({ op: 'LIT', c: ch.charCodeAt(0) });
    } else if (ch === '[') {
      const here = source.tell() - 1;
      const set = [];
      const negate = source.match('^');
      for (;;) {
        let t = source.get();
        if (t === null) throw source.error('unterminated character set', source.tell() - here);
        if (t === ']' && set.length) break;
        let code1 = t[0] === '\\' ? classEscape(source, t) : { op: 'LIT', c: t.charCodeAt(0) };
        if (source.match('-')) {
          const that = source.get();
          if (that === null) throw source.error('unterminated character set', source.tell() - here);
          if (that === ']') {
            if (code1.op === 'IN') code1 = code1.items[0];
            set.push(code1, { op: 'LIT', c: 45 });
            break;
          }
          const code2 = that[0] === '\\' ? classEscape(source, that) : { op: 'LIT', c: that.charCodeAt(0) };
          if (code1.op !== 'LIT' || code2.op !== 'LIT' || code2.c < code1.c) {
            throw source.error(`bad character range ${t}-${that}`, t.length + 1 + that.length);
          }
          set.push({ op: 'RANGE', lo: code1.c, hi: code2.c });
        } else {
          if (code1.op === 'IN') code1 = code1.items[0];
          set.push(code1);
        }
      }
      if (set.length === 1 && set[0].op === 'LIT') seq.push(negate ? { op: 'NLIT', c: set[0].c } : set[0]);
      else seq.push({ op: 'IN', items: negate ? [{ op: 'NEGATE' }, ...set] : set });
    } else if ('*+?{'.includes(ch)) {
      const here = source.tell();
      let min, max;
      if (ch === '?') [min, max] = [0, 1];
      else if (ch === '*') [min, max] = [0, MAXREPEAT];
      else if (ch === '+') [min, max] = [1, MAXREPEAT];
      else {
        if (source.next === '}') { seq.push({ op: 'LIT', c: 123 }); continue; }
        [min, max] = [0, MAXREPEAT];
        let lo = '', hi = '';
        while (source.next !== null && DIGITS.includes(source.next)) lo += source.get();
        if (source.match(',')) { while (source.next !== null && DIGITS.includes(source.next)) hi += source.get(); } else hi = lo;
        if (!source.match('}')) { seq.push({ op: 'LIT', c: 123 }); source.seek(here); continue; }
        if (lo) { min = Number(lo); if (min >= MAXREPEAT) throw new ReOverflow('the repetition number is too large'); }
        if (hi) {
          max = Number(hi);
          if (max >= MAXREPEAT) throw new ReOverflow('the repetition number is too large');
          if (max < min) throw source.error('min repeat greater than max repeat', source.tell() - here);
        }
      }
      const last = seq.length ? seq[seq.length - 1] : null;
      if (!last || last.op === 'AT') throw source.error('nothing to repeat', source.tell() - here + ch.length);
      if (last.op === 'REPEAT') throw source.error('multiple repeat', source.tell() - here + ch.length);
      let item = [last];
      if (last.op === 'SUB' && last.group === null && !last.add && !last.del) item = last.p;
      const kind = source.match('?') ? 'MIN' : source.match('+') ? 'POSS' : 'MAX';
      seq[seq.length - 1] = { op: 'REPEAT', kind, min, max, item };
    } else if (ch === '.') {
      seq.push({ op: 'ANY' });
    } else if (ch === '(') {
      const start = source.tell() - 1;
      let capture = true, atomic = false, name = null, add = 0, del = 0;
      if (source.match('?')) {
        let c = source.get();
        if (c === null) throw source.error('unexpected end of pattern');
        if (c === 'P') {
          if (source.match('<')) {
            name = source.getuntil('>', 'group name');
            source.checkgroupname(name, 1);
          } else if (source.match('=')) {
            name = source.getuntil(')', 'group name');
            source.checkgroupname(name, 1);
            const gid = state.groupdict.get(name);
            if (gid === undefined) throw source.error(`unknown group name ${pyStrRepr(name)}`, name.length + 1);
            if (!state.checkgroup(gid)) throw source.error('cannot refer to an open group', name.length + 1);
            state.checklookbehindgroup(gid, source);
            seq.push({ op: 'GROUPREF', g: gid });
            continue;
          } else {
            c = source.get();
            if (c === null) throw source.error('unexpected end of pattern');
            throw source.error(`unknown extension ?P${c}`, c.length + 2);
          }
        } else if (c === ':') {
          capture = false;
        } else if (c === '#') {
          for (;;) {
            if (source.next === null) throw source.error('missing ), unterminated comment', source.tell() - start);
            if (source.get() === ')') break;
          }
          continue;
        } else if ('=!<'.includes(c)) {
          let dir = 1, lookbehindgroups;
          if (c === '<') {
            c = source.get();
            if (c === null) throw source.error('unexpected end of pattern');
            if (!'=!'.includes(c)) throw source.error(`unknown extension ?<${c}`, c.length + 2);
            dir = -1;
            lookbehindgroups = state.lookbehindgroups;
            if (lookbehindgroups === null) state.lookbehindgroups = state.groups;
          }
          const p = parseSub(source, state, verbose, nested + 1);
          if (dir < 0 && lookbehindgroups === null) state.lookbehindgroups = null;
          if (!source.match(')')) throw source.error('missing ), unterminated subpattern', source.tell() - start);
          let width = 0;
          if (dir < 0) {
            const [lo, hi] = getwidth(p, state);
            if (lo !== hi) throw new ReError('look-behind requires fixed-width pattern');
            width = lo;
          }
          seq.push({ op: 'ASSERT', dir, not: c === '!', p, width });
          continue;
        } else if (c === '(') {
          const condname = source.getuntil(')', 'group name');
          let condgroup;
          if (!isDecimalAscii(condname)) {
            source.checkgroupname(condname, 1);
            condgroup = state.groupdict.get(condname);
            if (condgroup === undefined) throw source.error(`unknown group name ${pyStrRepr(condname)}`, condname.length + 1);
          } else {
            condgroup = Number(condname);
            if (!condgroup) throw source.error('bad group number', condname.length + 1);
            if (condgroup >= MAXGROUPS) throw source.error(`invalid group reference ${condgroup}`, condname.length + 1);
            if (!state.grouprefpos.has(condgroup)) state.grouprefpos.set(condgroup, source.tell() - condname.length - 1);
          }
          state.checklookbehindgroup(condgroup, source);
          const yes = parseSeq(source, state, verbose, nested + 1);
          let no = null;
          if (source.match('|')) {
            no = parseSeq(source, state, verbose, nested + 1);
            if (source.next === '|') throw source.error('conditional backref with more than two branches');
          }
          if (!source.match(')')) throw source.error('missing ), unterminated subpattern', source.tell() - start);
          seq.push({ op: 'GREF_EXISTS', g: condgroup, yes, no });
          continue;
        } else if (c === '>') {
          capture = false; atomic = true;
        } else if (INLINE[c] !== undefined || c === '-') {
          const flags = parseFlags(source, state, c);
          if (flags === null) {
            if (!first || seq.length) throw source.error('global flags not at the start of the expression', source.tell() - start);
            verbose = state.flags & FLAG.VERBOSE;
            continue;
          }
          [add, del] = flags;
          capture = false;
        } else {
          throw source.error(`unknown extension ?${c}`, c.length + 1);
        }
      }
      let group = null;
      if (capture) {
        try {
          group = state.opengroup(name);
        } catch (e) {
          if (e instanceof ReError) throw source.error(e.msg, name.length + 1);
          throw e;
        }
      }
      const subVerbose = (verbose || (add & FLAG.VERBOSE)) && !(del & FLAG.VERBOSE);
      const p = parseSub(source, state, subVerbose, nested + 1);
      if (!source.match(')')) throw source.error('missing ), unterminated subpattern', source.tell() - start);
      if (group !== null) state.closegroup(group, p);
      seq.push(atomic ? { op: 'ATOMIC', p } : { op: 'SUB', group, add, del, p });
    } else if (ch === '^') {
      seq.push({ op: 'AT', at: 'BEGIN' });
    } else if (ch === '$') {
      seq.push({ op: 'AT', at: 'END' });
    }
  }
  // 名前も旗もない (?:…) は中身に開く
  for (let i = seq.length - 1; i >= 0; i--) {
    const n = seq[i];
    if (n.op === 'SUB' && n.group === null && !n.add && !n.del) seq.splice(i, 1, ...n.p);
  }
  return seq;
}

/**
 * パターンを読む。{ seq, flags, groups（グループの数 + 1 ではなく、グループの数）, groupindex（名前 → 番号の Map） }
 * @throws {ReError|ReOverflow}
 */
export function parsePattern(pattern, flags) {
  const source = new Tokenizer(pattern);
  const state = new State(flags);
  const seq = parseSub(source, state, flags & FLAG.VERBOSE, 0);
  let f = state.flags;
  if (f & FLAG.LOCALE) throw new ReError('cannot use LOCALE flag with a str pattern');
  if (!(f & FLAG.ASCII)) f |= FLAG.UNICODE;
  else if (f & FLAG.UNICODE) throw new ReError('ASCII and UNICODE flags are incompatible');
  if (source.next !== null) throw source.error('unbalanced parenthesis');
  for (const [g, pos] of state.grouprefpos) {
    if (g >= state.groups) throw new ReError(`invalid group reference ${g}`, pos);
  }
  return { seq, flags: f, groups: state.groups - 1, groupindex: state.groupdict };
}

// ── 置き換えの文字列（\1・\g<name>。CPython の parse_template） ────────────────

/** 置き換えの文字列を、文字列とグループの番号の並びにする */
export function parseTemplate(template, groups, groupindex) {
  const s = new Tokenizer(template);
  const result = [];
  let literal = '';
  const addgroup = (index, pos) => {
    if (index > groups) throw s.error(`invalid group reference ${index}`, pos);
    if (literal) result.push(literal);
    literal = '';
    result.push(index);
  };
  for (;;) {
    let t = s.get();
    if (t === null) break;
    if (t[0] !== '\\') { literal += t; continue; }
    const c = t[1];
    if (c === 'g') {
      if (!s.match('<')) throw s.error('missing <');
      const name = s.getuntil('>', 'group name');
      let index;
      if (!isDecimalAscii(name)) {
        s.checkgroupname(name, 1);
        if (!groupindex.has(name)) return { unknownName: name };
        index = groupindex.get(name);
      } else {
        index = Number(name);
        if (index >= MAXGROUPS) throw s.error(`invalid group reference ${index}`, name.length + 1);
      }
      addgroup(index, name.length + 1);
    } else if (c === '0') {
      if (s.next !== null && OCT.includes(s.next)) { t += s.get(); if (s.next !== null && OCT.includes(s.next)) t += s.get(); }
      literal += String.fromCharCode(parseInt(t.slice(1), 8) & 0xff);
    } else if (DIGITS.includes(c)) {
      let isOctal = false;
      if (s.next !== null && DIGITS.includes(s.next)) {
        t += s.get();
        if (OCT.includes(c) && OCT.includes(t[2]) && s.next !== null && OCT.includes(s.next)) {
          t += s.get();
          isOctal = true;
          const v = parseInt(t.slice(1), 8);
          if (v > 0o377) throw s.error(`octal escape value ${t} outside of range 0-0o377`, t.length);
          literal += String.fromCharCode(v);
        }
      }
      if (!isOctal) addgroup(Number(t.slice(1)), t.length - 1);
    } else if (ESCAPES[t] !== undefined) {
      literal += String.fromCharCode(ESCAPES[t]);
    } else {
      if (isAsciiLetter(c)) throw s.error(`bad escape ${t}`, t.length);
      literal += t;
    }
  }
  if (literal) result.push(literal);
  return { parts: result };
}

// ── 照合 ─────────────────────────────────────────────────────────────────────

const RE_DIGIT = /\p{Nd}/u;
const RE_WORD = /[\p{L}\p{N}_]/u;
/** str.isspace() と同じ文字（JS の \s から ﻿ を除き、\x1c〜\x1f・\x85 を足す） */
const RE_SPACE = /[\s\x1c-\x1f\x85]/u;
const isWordChar = (ch, ascii) => (ascii ? /[A-Za-z0-9_]/.test(ch) : RE_WORD.test(ch));
function category(cat, ch, ascii) {
  switch (cat) {
    case 'DIGIT': return ascii ? ch >= '0' && ch <= '9' : RE_DIGIT.test(ch);
    case 'NOT_DIGIT': return !category('DIGIT', ch, ascii);
    case 'SPACE': return ascii ? WHITESPACE.includes(ch) : ch !== '﻿' && RE_SPACE.test(ch);
    case 'NOT_SPACE': return !category('SPACE', ch, ascii);
    case 'WORD': return isWordChar(ch, ascii);
    default: return !isWordChar(ch, ascii);   // NOT_WORD
  }
}
const lower1 = (ch) => { const l = ch.toLowerCase(); return l.length === 1 ? l : ch; };
const upper1 = (ch) => { const u = ch.toUpperCase(); return u.length === 1 ? u : ch; };

function inSet(items, ch, ascii) {
  const code = ch.charCodeAt(0);
  for (const it of items) {
    if (it.op === 'LIT' ? it.c === code : it.op === 'RANGE' ? code >= it.lo && code <= it.hi : it.op === 'CAT' && category(it.cat, ch, ascii)) return true;
  }
  return false;
}

/** 1 文字に合う物の判定（LIT・NLIT・ANY・IN） */
function unitTest(n, flags) {
  const ic = flags & FLAG.IGNORECASE, ascii = flags & FLAG.ASCII;
  switch (n.op) {
    case 'ANY': return flags & FLAG.DOTALL ? () => true : (ch) => ch !== '\n';
    case 'LIT': {
      const c = String.fromCharCode(n.c);
      if (!ic) return (ch) => ch === c;
      const lc = lower1(c);
      return (ch) => ch === c || lower1(ch) === lc;
    }
    case 'NLIT': {
      const t = unitTest({ op: 'LIT', c: n.c }, flags);
      return (ch) => !t(ch);
    }
    default: {   // IN
      const neg = n.items[0].op === 'NEGATE';
      const items = neg ? n.items.slice(1) : n.items;
      const test = ic ? (ch) => inSet(items, ch, ascii) || inSet(items, lower1(ch), ascii) || inSet(items, upper1(ch), ascii)
        : (ch) => inSet(items, ch, ascii);
      return neg ? (ch) => !test(ch) : test;
    }
  }
}

/** マークを保存・復元する（失敗したときに、グループの位置を元に戻す） */
const saveMarks = (st) => [st.marks.slice(), st.lastindex];
const restoreMarks = (st, saved) => { st.marks = saved[0]; st.lastindex = saved[1]; };

/**
 * 並びを、照合の関数 (st, i, k) => bool にする（k は続きの照合。成功すれば true）
 */
function compileSeq(seq, flags) {
  let fn = (st, i, k) => k(i);
  for (let idx = seq.length - 1; idx >= 0; idx--) {
    const node = compileNode(seq[idx], flags);
    const next = fn;
    fn = (st, i, k) => node(st, i, (j) => next(st, j, k));
  }
  return fn;
}

function compileNode(n, flags) {
  if (UNIT_OPS.has(n.op)) {
    const t = unitTest(n, flags);
    return (st, i, k) => i < st.end && t(st.s[i]) && k(i + 1);
  }
  switch (n.op) {
    case 'AT': return compileAt(n.at, flags);
    case 'BRANCH': {
      const alts = n.items.map(b => compileSeq(b, flags));
      return (st, i, k) => alts.some(a => a(st, i, k));
    }
    case 'SUB': {
      const f2 = (flags | n.add) & ~n.del;
      const inner = compileSeq(n.p, f2);
      if (n.group === null) return inner;
      const g = n.group;
      return (st, i, k) => {
        const oldS = st.marks[2 * g], oldE = st.marks[2 * g + 1], oldLast = st.lastindex;
        const r = inner(st, i, (j) => {
          const pS = st.marks[2 * g], pE = st.marks[2 * g + 1], pLast = st.lastindex;
          st.marks[2 * g] = i; st.marks[2 * g + 1] = j; st.lastindex = g;
          if (k(j)) return true;
          st.marks[2 * g] = pS; st.marks[2 * g + 1] = pE; st.lastindex = pLast;
          return false;
        });
        if (!r) { st.marks[2 * g] = oldS; st.marks[2 * g + 1] = oldE; st.lastindex = oldLast; }
        return r;
      };
    }
    case 'ATOMIC': return atomic(compileSeq(n.p, flags));
    case 'ASSERT': {
      const inner = compileSeq(n.p, flags);
      const width = n.width;
      return (st, i, k) => {
        const saved = saveMarks(st);
        let ok;
        if (n.dir > 0) ok = inner(st, i, () => true);
        else ok = i - width >= 0 && inner(st, i - width, (j) => j === i);
        if (n.not) { restoreMarks(st, saved); return !ok && k(i); }
        if (!ok) return false;
        if (k(i)) return true;
        restoreMarks(st, saved);
        return false;
      };
    }
    case 'GROUPREF': {
      const ic = flags & FLAG.IGNORECASE;
      return (st, i, k) => {
        const s0 = st.marks[2 * n.g], e0 = st.marks[2 * n.g + 1];
        if (s0 < 0 || e0 < 0) return false;
        const len = e0 - s0;
        if (i + len > st.end) return false;
        for (let x = 0; x < len; x++) {
          const a = st.s[s0 + x], b = st.s[i + x];
          if (a !== b && !(ic && lower1(a) === lower1(b))) return false;
        }
        return k(i + len);
      };
    }
    case 'GREF_EXISTS': {
      const yes = compileSeq(n.yes, flags), no = n.no === null ? (st, i, k) => k(i) : compileSeq(n.no, flags);
      return (st, i, k) => (st.marks[2 * n.g] >= 0 && st.marks[2 * n.g + 1] >= 0 ? yes : no)(st, i, k);
    }
    default: return compileRepeat(n, flags);   // REPEAT
  }
}

/** アトミック：中が最初に成功した所で確定し、続きが失敗しても中には戻らない */
function atomic(inner) {
  return (st, i, k) => {
    const saved = saveMarks(st);
    let end = -1;
    if (!inner(st, i, (j) => { end = j; return true; })) return false;
    if (k(end)) return true;
    restoreMarks(st, saved);
    return false;
  };
}

function compileAt(at, flags) {
  const ml = flags & FLAG.MULTILINE, ascii = flags & FLAG.ASCII;
  const word = (st, i) => i >= 0 && i < st.end && isWordChar(st.s[i], ascii);
  switch (at) {
    case 'BEGIN': return ml ? (st, i, k) => (i === 0 || st.s[i - 1] === '\n') && k(i) : (st, i, k) => i === 0 && k(i);
    case 'BEGIN_STRING': return (st, i, k) => i === 0 && k(i);
    case 'END': return ml ? (st, i, k) => (i === st.end || st.s[i] === '\n') && k(i)
      : (st, i, k) => (i === st.end || (i === st.end - 1 && st.s[i] === '\n')) && k(i);
    case 'END_STRING': return (st, i, k) => i === st.end && k(i);
    case 'BOUNDARY': return (st, i, k) => st.end > 0 && word(st, i - 1) !== word(st, i) && k(i);
    default: return (st, i, k) => st.end > 0 && word(st, i - 1) === word(st, i) && k(i);   // NON_BOUNDARY
  }
}

function compileRepeat(n, flags) {
  const { min, max, kind } = n;
  // 1 文字の物の繰り返し：合う数を先に数えて、多い方（最短なら少ない方）から続きを試す
  if (n.item.length === 1 && UNIT_OPS.has(n.item[0].op)) {
    const t = unitTest(n.item[0], flags);
    return (st, i, k) => {
      let count = 0;
      const limit = Math.min(max, st.end - i);
      if (kind === 'MIN') {
        while (count < min) { if (count >= limit || !t(st.s[i + count])) return false; count++; }
        for (;;) {
          if (k(i + count)) return true;
          if (count >= limit || !t(st.s[i + count])) return false;
          count++;
        }
      }
      while (count < limit && t(st.s[i + count])) count++;
      if (count < min) return false;
      if (kind === 'POSS') return k(i + count);
      for (; count >= min; count--) if (k(i + count)) return true;
      return false;
    };
  }
  // 1 文字ずつの物の並び（(?:ab)*・(\d,)* など。幅が決まっていて、合い方は 1 通り）：同じく回数を先に数える（深い再帰にしない）。
  // 中身が 1 つのグループなら、グループの位置は最後の 1 回
  const simple = simpleItem(n.item, flags);
  if (simple) {
    const { tests, w, group } = simple;
    const one = (st, i) => {
      if (i + w > st.end) return false;
      for (let x = 0; x < w; x++) if (!tests[x](st.s[i + x])) return false;
      return true;
    };
    return (st, i, k) => {
      const at = (count) => {
        if (group === null || count === 0) return k(i + count * w);
        const g = group, pS = st.marks[2 * g], pE = st.marks[2 * g + 1], pLast = st.lastindex;
        st.marks[2 * g] = i + (count - 1) * w; st.marks[2 * g + 1] = i + count * w; st.lastindex = g;
        if (k(i + count * w)) return true;
        st.marks[2 * g] = pS; st.marks[2 * g + 1] = pE; st.lastindex = pLast;
        return false;
      };
      let count = 0;
      if (kind === 'MIN') {
        while (count < min) { if (!one(st, i + count * w)) return false; count++; }
        for (;;) {
          if (at(count)) return true;
          if (count >= max || !one(st, i + count * w)) return false;
          count++;
        }
      }
      while (count < max && one(st, i + count * w)) count++;
      if (count < min) return false;
      if (kind === 'POSS') return at(count);
      for (; count >= min; count--) if (at(count)) return true;
      return false;
    };
  }
  const item = compileSeq(n.item, flags);
  if (kind === 'POSS') {
    const greedy = compileRepeat({ ...n, kind: 'MAX' }, flags);
    return atomic(greedy);
  }
  if (kind === 'MAX') {
    const rep = (st, i, count, last, k) => {
      if (count < min) return item(st, i, (j) => rep(st, j, count + 1, i, k));
      if (count < max && i !== last && item(st, i, (j) => rep(st, j, count + 1, i, k))) return true;
      return k(i);
    };
    return (st, i, k) => rep(st, i, 0, -1, k);
  }
  const rep = (st, i, count, last, k) => {
    if (count < min) return item(st, i, (j) => rep(st, j, count + 1, i, k));
    if (k(i)) return true;
    return count < max && i !== last && item(st, i, (j) => rep(st, j, count + 1, i, k));
  };
  return (st, i, k) => rep(st, i, 0, -1, k);
}

/** 繰り返しの中身が、1 文字ずつの物（幅 1 以上）の並びか、それを 1 つだけ入れたグループなら、その判定の並び */
function simpleItem(item, flags) {
  let nodes = item, group = null;
  if (item.length === 1 && item[0].op === 'SUB' && item[0].group !== null) {
    nodes = item[0].p; group = item[0].group;
    flags = (flags | item[0].add) & ~item[0].del;
  }
  if (!nodes.length || !nodes.every(x => UNIT_OPS.has(x.op))) return null;
  return { tests: nodes.map(x => unitTest(x, flags)), w: nodes.length, group };
}

/** 読んだパターンを照合の関数にする */
export function compilePattern(parsed) {
  return { fn: compileSeq(parsed.seq, parsed.flags), groups: parsed.groups };
}

/**
 * 1 回照合する。mode：'search'・'match'・'fullmatch'。mustAdvance なら、pos で空に合うのは認めない（finditer・sub・split）。
 * 合えば marks（[start0, end0, start1, end1, …]。合わなかったグループは -1）と lastindex、合わなければ null
 */
export function execute(compiled, s, pos, end, mode, mustAdvance = false) {
  const st = { s, end, marks: null, lastindex: null };
  const tryAt = (p, advance) => {
    st.marks = new Array(2 * (compiled.groups + 1)).fill(-1);
    st.lastindex = null;
    let matchEnd = -1;
    const ok = compiled.fn(st, p, (j) => {
      if (mode === 'fullmatch' && j !== end) return false;
      if (advance && j === p) return false;
      matchEnd = j;
      return true;
    });
    if (!ok) return null;
    st.marks[0] = p; st.marks[1] = matchEnd;
    return { marks: st.marks, lastindex: st.lastindex };
  };
  if (pos > end) return null;
  if (mode !== 'search') return tryAt(pos, mustAdvance);
  for (let p = pos; p <= end; p++) {
    const r = tryAt(p, mustAdvance && p === pos);
    if (r) return r;
  }
  return null;
}
