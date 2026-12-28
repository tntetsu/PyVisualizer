/**
 * lib/re.js — re（正規表現。ADR-041）
 *
 * - パターンの読み取りと照合は lib/re-core.js（CPython 3.12 の re/_parser.py と _sre の写し）
 * - Pattern・Match は組み込みのクラスのインスタンス。属性（pattern・flags・groups・groupindex、string・re・pos・endpos・
 *   lastindex・lastgroup・regs）は CPython と同じ名前で、画面でもインスタンスの属性として見える
 * - フラグ（re.I など）はただの int（CPython は RegexFlag。print すると re.IGNORECASE ではなく 2 になる）
 */
import {
  PyError, PyIterator, makeTuple, makeDict, dictSet, dictEntries, isInt, isBool, isStr, typeName, strRepr, mixinValue,
} from '../values.js';
import { PyClass, ObjectClass, EXCEPTIONS, MODULE_EXCEPTIONS, isInstance, makeInstance } from '../objects.js';
import { signAll } from '../signatures.js';
import {
  FLAG, parsePattern, parseTemplate, compilePattern, execute, ReError, ReOverflow, ReUnsupported,
} from './re-core.js';

const def = (name, fn) => { fn.pyName = name; return fn; };

// ── 例外 ──────────────────────────────────────────────────────────────────────

export const ReErrorClass = new PyClass('error', [EXCEPTIONS.Exception], {}, { builtin: true });
ReErrorClass.moduleName = 're';
MODULE_EXCEPTIONS.error = ReErrorClass;

/** re.error（str(e) は「msg at position N」。パターンが複数の行なら「(line L, column C)」も。属性は CPython と同じ） */
function reError(e, pattern, loc) {
  let en = e.msg, lineno = null, colno = null;
  if (e.pos !== null) {
    en = `${e.msg} at position ${e.pos}`;
    const before = pattern.slice(0, e.pos);
    lineno = (before.match(/\n/g) ?? []).length + 1;
    colno = e.pos - before.lastIndexOf('\n');
    if (pattern.includes('\n')) en += ` (line ${lineno}, column ${colno})`;
  }
  const err = new PyError('error', `正規表現の書き方に誤りがあります（${en}）`, loc);
  err.pyAttrs = { msg: e.msg, pattern: e.pos === null ? null : pattern, pos: e.pos, lineno, colno };
  return err;
}

function convertError(e, pattern, loc) {
  if (e instanceof ReError) return reError(e, pattern, loc);
  if (e instanceof ReOverflow) return new PyError('OverflowError', '正規表現の繰り返しの回数が大きすぎます', loc);
  if (e instanceof ReUnsupported) return new PyError('NotImplemented', `正規表現の ${e.what} はまだ対応していません`, loc);
  return e;
}

// ── クラス ───────────────────────────────────────────────────────────────────

function builtinClass(name) {
  const cls = new PyClass(name, [ObjectClass], {}, { builtin: true });
  cls.moduleName = 're';
  cls.qualifiedName = true;   // エラーの文面は re.Pattern など（ADR-047）
  return cls;
}
export const PatternClass = builtinClass('Pattern');
export const MatchClass = builtinClass('Match');
const isPattern = (v) => isInstance(v) && v.cls === PatternClass;
const isMatch = (v) => isInstance(v) && v.cls === MatchClass;

/** パターンのインスタンスから、照合の関数（画面の写しには入れない） */
const COMPILED = new WeakMap();

const A = (v) => v.attrs;
/** マッチのグループの位置 [start0, end0, start1, end1, …]（属性 regs から読む。画面の写しの repr でも使えるように） */
const marksOf = (m) => A(m).regs.flatMap(r => [r[0], r[1]]);
/** パターンのグループの名前（番号 → 名前。属性 groupindex から） */
const groupNamesOf = (p) => new Map(dictEntries(A(p).groupindex).map(([name, g]) => [g, name]));

function strArg(v, loc) {
  const s = mixinValue(v);
  if (!isStr(s)) throw new PyError('TypeError', `正規表現で調べる値には文字列を渡します（${typeName(v)} が渡されました）`, loc);
  return s;
}
function intArg(v, what, loc) {
  const n = mixinValue(v);
  if (isBool(n)) return n ? 1 : 0;
  if (!isInt(n)) throw new PyError('TypeError', `${what} には整数を渡します（${typeName(v)} が渡されました）`, loc);
  return Number(n);
}

/** 引数を名前に割り当てる（位置・キーワード。足りない・多い・知らない名前はエラー） */
function bind(fname, names, required, args, kwargs, loc) {
  if (args.length > names.length) {
    throw new PyError('TypeError', `${fname}() の位置引数は ${required}〜${names.length} 個です（${args.length} 個渡されました）`, loc);
  }
  const out = {};
  names.forEach((n, i) => { if (i < args.length) out[n] = args[i]; });
  for (const [k, v] of Object.entries(kwargs)) {
    if (!names.includes(k)) throw new PyError('TypeError', `${fname}() に ${k} という名前の引数はありません`, loc);
    if (k in out) throw new PyError('TypeError', `${fname}() の引数 ${k} が 2 回指定されています`, loc);
    out[k] = v;
  }
  for (const n of names.slice(0, required)) {
    if (out[n] === undefined) throw new PyError('TypeError', `${fname}() に必要な位置引数 '${n}' がありません`, loc);
  }
  return out;
}

/** パターンを作る（同じ文字列・フラグは作り直さない。CPython のキャッシュと同じく、同じ Pattern を返す） */
function compile(pattern, flags, cache, loc) {
  if (isPattern(pattern)) {
    if (flags) throw new PyError('ValueError', 'コンパイル済みのパターンにはフラグを指定できません', loc);
    return pattern;
  }
  const src = mixinValue(pattern);
  if (!isStr(src)) throw new PyError('TypeError', `正規表現のパターンには文字列かコンパイル済みのパターンを渡します（${typeName(pattern)} が渡されました）`, loc);
  const key = `${flags}:${src}`;
  if (cache.has(key)) return cache.get(key);
  let parsed;
  try {
    parsed = parsePattern(src, flags);
  } catch (e) {
    throw convertError(e, src, loc);
  }
  const p = makeInstance(PatternClass);
  const groupindex = makeDict();
  for (const [name, g] of parsed.groupindex) dictSet(groupindex, name, g, loc);
  p.attrs = { pattern: src, flags: parsed.flags, groups: parsed.groups, groupindex };
  COMPILED.set(p, compilePattern(parsed));
  cache.set(key, p);
  return p;
}

/** 照合して Match を作る（合わなければ None） */
function runMatch(p, string, pos, endpos, mode, loc, mustAdvance = false) {
  const len = string.length;
  const start = Math.min(Math.max(pos, 0), len);
  const end = Math.min(Math.max(endpos, 0), len);
  const compiled = COMPILED.get(p);
  const groupNames = groupNamesOf(p);
  let r;
  try {
    r = execute(compiled, string, start, end, mode, mustAdvance);
  } catch (e) {
    if (e instanceof RangeError) throw new PyError('RecursionError', '正規表現の照合が深くなりすぎました（文字列が長すぎます）', loc);
    throw e;
  }
  if (!r) return null;
  const m = makeInstance(MatchClass);
  const regs = [];
  for (let g = 0; g < r.marks.length / 2; g++) regs.push(makeTuple([r.marks[2 * g], r.marks[2 * g + 1]]));
  m.attrs = {
    string, re: p, pos: start, endpos: end,
    lastindex: r.lastindex, lastgroup: r.lastindex === null ? null : groupNames.get(r.lastindex) ?? null,
    regs: makeTuple(regs),
  };
  return m;
}

/** グループの番号（数か名前）。ないものは IndexError */
function groupIndex(m, g, loc) {
  const p = A(m).re;
  const v = mixinValue(g);
  let idx = null;
  if (isInt(v) || isBool(v)) idx = Number(v);
  else if (isStr(v)) {
    const gi = groupNamesOf(p);
    for (const [n, name] of gi) if (name === v) idx = n;
  }
  if (idx === null || idx < 0 || idx > A(p).groups) throw new PyError('IndexError', 'そのグループはありません', loc);
  return idx;
}
function groupValue(m, idx, dflt = null) {
  const marks = marksOf(m);
  const s = marks[2 * idx], e = marks[2 * idx + 1];
  return s < 0 || e < 0 ? dflt : A(m).string.slice(s, e);
}

/** 置き換えの文字列を読む（\1・\g<name>。CPython と同じく、照合の前に読んで誤りを知らせる） */
function compileTemplate(p, template, loc) {
  let t;
  try {
    t = parseTemplate(template, A(p).groups, new Map([...groupNamesOf(p)].map(([g, n]) => [n, g])));
  } catch (e) {
    throw convertError(e, template, loc);
  }
  if (t.unknownName !== undefined) throw new PyError('IndexError', `グループの名前 ${strRepr(t.unknownName)} はありません`, loc);
  return t.parts;
}
/** 読んだ置き換えの文字列を展開する（合わなかったグループは空） */
const expandParts = (parts, m) => parts.map(x => (typeof x === 'number' ? groupValue(m, x, '') : x)).join('');

// ── Pattern のメソッド ─────────────────────────────────────────────────────────

const MAXSIZE = Number.MAX_SAFE_INTEGER;

function searchArgs(fname, args, kwargs, loc) {
  const a = bind(fname, ['string', 'pos', 'endpos'], 1, args, kwargs, loc);
  return [strArg(a.string, loc), a.pos === undefined ? 0 : intArg(a.pos, 'pos', loc), a.endpos === undefined ? MAXSIZE : intArg(a.endpos, 'endpos', loc)];
}

/** 合う所を順に（空に合った次は、同じ所で空に合うのを認めない。CPython の must_advance） */
function* iterMatches(p, string, pos, endpos, loc) {
  let at = pos, mustAdvance = false;
  const end = Math.min(Math.max(endpos, 0), string.length);
  for (;;) {
    if (at > end) return;
    const m = runMatch(p, string, at, endpos, 'search', loc, mustAdvance);
    if (!m) return;
    yield m;
    const marks = marksOf(m);
    mustAdvance = marks[1] === marks[0];
    at = marks[1];
  }
}

function findallItem(p, m) {
  const n = A(p).groups;
  if (n === 0) return groupValue(m, 0);
  if (n === 1) return groupValue(m, 1, '');
  const items = [];
  for (let g = 1; g <= n; g++) items.push(groupValue(m, g, ''));
  return makeTuple(items);
}

function subn(p, repl, string, count, ctx) {
  const loc = ctx.loc;
  const parts = isStr(mixinValue(repl)) ? compileTemplate(p, mixinValue(repl), loc) : null;
  let out = '', last = 0, n = 0;
  for (const m of iterMatches(p, string, 0, MAXSIZE, loc)) {
    if (count > 0 && n >= count) break;
    const marks = marksOf(m);
    out += string.slice(last, marks[0]);
    let r;
    if (parts !== null) r = expandParts(parts, m);
    else {
      r = mixinValue(ctx.call(repl, [m]));
      if (!isStr(r)) throw new PyError('TypeError', `re.sub() の置き換えの関数は文字列を返します（${typeName(r)} が返されました）`, loc);
    }
    out += r;
    last = marks[1];
    n++;
  }
  return [out + string.slice(last), n];
}

function split(p, string, maxsplit, loc) {
  const out = [];
  let last = 0, n = 0;
  for (const m of iterMatches(p, string, 0, MAXSIZE, loc)) {
    if (maxsplit > 0 && n >= maxsplit) break;
    const marks = marksOf(m);
    out.push(string.slice(last, marks[0]));
    for (let g = 1; g <= A(p).groups; g++) out.push(groupValue(m, g));
    last = marks[1];
    n++;
  }
  out.push(string.slice(last));
  return out;
}

const patternMethod = (name, fn) => def(name, ([self, ...args], kwargs, ctx) => fn(self, args, kwargs, ctx));

Object.assign(PatternClass.attrs, {
  search: patternMethod('search', (p, args, kw, ctx) => runMatch(p, ...searchArgs('search', args, kw, ctx.loc), 'search', ctx.loc)),
  match: patternMethod('match', (p, args, kw, ctx) => runMatch(p, ...searchArgs('match', args, kw, ctx.loc), 'match', ctx.loc)),
  fullmatch: patternMethod('fullmatch', (p, args, kw, ctx) => runMatch(p, ...searchArgs('fullmatch', args, kw, ctx.loc), 'fullmatch', ctx.loc)),
  findall: patternMethod('findall', (p, args, kw, ctx) => {
    const [s, pos, endpos] = searchArgs('findall', args, kw, ctx.loc);
    return [...iterMatches(p, s, pos, endpos, ctx.loc)].map(m => findallItem(p, m));
  }),
  finditer: patternMethod('finditer', (p, args, kw, ctx) => {
    const [s, pos, endpos] = searchArgs('finditer', args, kw, ctx.loc);
    return new PyIterator('callable_iterator', [], iterMatches(p, s, pos, endpos, ctx.loc));
  }),
  sub: patternMethod('sub', (p, args, kw, ctx) => {
    const a = bind('sub', ['repl', 'string', 'count'], 2, args, kw, ctx.loc);
    return subn(p, a.repl, strArg(a.string, ctx.loc), a.count === undefined ? 0 : intArg(a.count, 'count', ctx.loc), ctx)[0];
  }),
  subn: patternMethod('subn', (p, args, kw, ctx) => {
    const a = bind('subn', ['repl', 'string', 'count'], 2, args, kw, ctx.loc);
    return makeTuple(subn(p, a.repl, strArg(a.string, ctx.loc), a.count === undefined ? 0 : intArg(a.count, 'count', ctx.loc), ctx));
  }),
  split: patternMethod('split', (p, args, kw, ctx) => {
    const a = bind('split', ['string', 'maxsplit'], 1, args, kw, ctx.loc);
    return split(p, strArg(a.string, ctx.loc), a.maxsplit === undefined ? 0 : intArg(a.maxsplit, 'maxsplit', ctx.loc), ctx.loc);
  }),
  __repr__: def('__repr__', ([self]) => {
    const names = ['TEMPLATE', 'IGNORECASE', 'LOCALE', 'MULTILINE', 'DOTALL', 'UNICODE', 'VERBOSE', 'DEBUG', 'ASCII'];
    let flags = A(self).flags & ~FLAG.UNICODE;
    const shown = names.filter(n => flags & FLAG[n]).map(n => `re.${n}`);
    for (const n of names) flags &= ~FLAG[n];
    if (flags) shown.push(`0x${flags.toString(16)}`);
    return `re.compile(${strRepr(A(self).pattern)}${shown.length ? `, ${shown.join('|')}` : ''})`;
  }),
});

// ── Match のメソッド ───────────────────────────────────────────────────────────

const matchMethod = (name, fn) => def(name, ([self, ...args], kwargs, ctx) => fn(self, args, kwargs, ctx));

Object.assign(MatchClass.attrs, {
  group: matchMethod('group', (m, args, _kw, ctx) => {
    if (args.length === 0) return groupValue(m, 0);
    const vals = args.map(g => groupValue(m, groupIndex(m, g, ctx.loc)));
    return vals.length === 1 ? vals[0] : makeTuple(vals);
  }),
  __getitem__: matchMethod('__getitem__', (m, [g], _kw, ctx) => groupValue(m, groupIndex(m, g, ctx.loc))),
  groups: matchMethod('groups', (m, args, kw, ctx) => {
    const a = bind('groups', ['default'], 0, args, kw, ctx.loc);
    const d = a.default === undefined ? null : a.default;
    const items = [];
    for (let g = 1; g <= A(A(m).re).groups; g++) items.push(groupValue(m, g, d));
    return makeTuple(items);
  }),
  groupdict: matchMethod('groupdict', (m, args, kw, ctx) => {
    const a = bind('groupdict', ['default'], 0, args, kw, ctx.loc);
    const d = a.default === undefined ? null : a.default;
    const out = makeDict();
    for (const [g, name] of [...groupNamesOf(A(m).re)].sort((x, y) => x[0] - y[0])) dictSet(out, name, groupValue(m, g, d), ctx.loc);
    return out;
  }),
  start: matchMethod('start', (m, args, _kw, ctx) => marksOf(m)[2 * (args.length ? groupIndex(m, args[0], ctx.loc) : 0)]),
  end: matchMethod('end', (m, args, _kw, ctx) => marksOf(m)[2 * (args.length ? groupIndex(m, args[0], ctx.loc) : 0) + 1]),
  span: matchMethod('span', (m, args, _kw, ctx) => {
    const g = args.length ? groupIndex(m, args[0], ctx.loc) : 0;
    return makeTuple([marksOf(m)[2 * g], marksOf(m)[2 * g + 1]]);
  }),
  expand: matchMethod('expand', (m, [template], _kw, ctx) => expandParts(compileTemplate(A(m).re, strArg(template, ctx.loc), ctx.loc), m)),
  __repr__: def('__repr__', ([self]) => {
    const marks = marksOf(self);
    return `<re.Match object; span=(${marks[0]}, ${marks[1]}), match=${strRepr(groupValue(self, 0))}>`;
  }),
});

signAll(MatchClass.attrs, 'Match', true);   // 引数の決まり（ADR-049）

// ── モジュール ────────────────────────────────────────────────────────────────

/** re の特別な文字に \ を付ける（CPython 3.7 からの re.escape と同じ文字） */
const ESCAPE_CHARS = new Set('()[]{}?*+-|^$\\.&~# \t\n\r\v\f');

export function makeReModule() {
  const cache = new Map();
  const withPattern = (fname, names, required, fn) => def(fname, (args, kwargs, ctx) => {
    const a = bind(fname, names, required, args, kwargs, ctx.loc);
    const flags = a.flags === undefined ? 0 : intArg(a.flags, 'flags', ctx.loc);
    return fn(compile(a.pattern, flags, cache, ctx.loc), a, ctx);
  });
  const S = (a, ctx) => strArg(a.string, ctx.loc);
  return {
    compile: withPattern('compile', ['pattern', 'flags'], 1, (p) => p),
    search: withPattern('search', ['pattern', 'string', 'flags'], 2, (p, a, ctx) => runMatch(p, S(a, ctx), 0, MAXSIZE, 'search', ctx.loc)),
    match: withPattern('match', ['pattern', 'string', 'flags'], 2, (p, a, ctx) => runMatch(p, S(a, ctx), 0, MAXSIZE, 'match', ctx.loc)),
    fullmatch: withPattern('fullmatch', ['pattern', 'string', 'flags'], 2, (p, a, ctx) => runMatch(p, S(a, ctx), 0, MAXSIZE, 'fullmatch', ctx.loc)),
    findall: withPattern('findall', ['pattern', 'string', 'flags'], 2, (p, a, ctx) => [...iterMatches(p, S(a, ctx), 0, MAXSIZE, ctx.loc)].map(m => findallItem(p, m))),
    finditer: withPattern('finditer', ['pattern', 'string', 'flags'], 2, (p, a, ctx) => new PyIterator('callable_iterator', [], iterMatches(p, S(a, ctx), 0, MAXSIZE, ctx.loc))),
    sub: withPattern('sub', ['pattern', 'repl', 'string', 'count', 'flags'], 3,
      (p, a, ctx) => subn(p, a.repl, S(a, ctx), a.count === undefined ? 0 : intArg(a.count, 'count', ctx.loc), ctx)[0]),
    subn: withPattern('subn', ['pattern', 'repl', 'string', 'count', 'flags'], 3,
      (p, a, ctx) => makeTuple(subn(p, a.repl, S(a, ctx), a.count === undefined ? 0 : intArg(a.count, 'count', ctx.loc), ctx))),
    split: withPattern('split', ['pattern', 'string', 'maxsplit', 'flags'], 2,
      (p, a, ctx) => split(p, S(a, ctx), a.maxsplit === undefined ? 0 : intArg(a.maxsplit, 'maxsplit', ctx.loc), ctx.loc)),
    escape: def('escape', (args, kwargs, ctx) => {
      const a = bind('escape', ['pattern'], 1, args, kwargs, ctx.loc);
      return [...strArg(a.pattern, ctx.loc)].map(ch => (ESCAPE_CHARS.has(ch) ? `\\${ch}` : ch)).join('');
    }),
    purge: def('purge', () => { cache.clear(); return null; }),
    error: ReErrorClass,
    Pattern: PatternClass,
    Match: MatchClass,
    NOFLAG: 0,
    I: FLAG.IGNORECASE, IGNORECASE: FLAG.IGNORECASE,
    M: FLAG.MULTILINE, MULTILINE: FLAG.MULTILINE,
    S: FLAG.DOTALL, DOTALL: FLAG.DOTALL,
    X: FLAG.VERBOSE, VERBOSE: FLAG.VERBOSE,
    A: FLAG.ASCII, ASCII: FLAG.ASCII,
    U: FLAG.UNICODE, UNICODE: FLAG.UNICODE,
  };
}
