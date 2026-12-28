/**
 * modules.js — import できるモジュール（ADR-007・ADR-013）
 *
 * math・random・time・datetime・collections・copy・statistics・string・asyncio（ADR-020）・enum・dataclasses・abc（ADR-021）・
 * heapq（ADR-013 の追記）・itertools・functools・typing・__future__（ADR-022）・json（ADR-040）・re（ADR-041）・sys（ADR-044）・bisect・operator（ADR-045）・threading（ADR-048）。
 * モジュールは PyModule（名前と属性）。スナップショットでは参照を保持する。
 * random（乱数の状態）・time（仮の時計）は実行ごとに状態を持つので、モジュールは実行ごとに作り、
 * 同じ実行の中では同じものを返す（import を 2 回しても同じモジュール）。
 */
import { makeRandomModule } from './lib/random.js';
import { makeDatetimeModule, makeTimeModule } from './lib/datetime.js';
import { makeCollectionsModule, makeCopyModule, makeStatisticsModule, makeStringModule } from './lib/collections.js';
import { makeAsyncioModule } from './asyncio.js';
import { makeEnumModule, makeDataclassesModule, makeAbcModule } from './lib/classlib.js';
import { makeHeapqModule } from './lib/heapq.js';
import { makeThreadingModule } from './lib/threading.js';
import { makeQueueModule } from './lib/queue.js';
import { makeFuturesModule, makeConcurrentModule } from './lib/futures.js';
import { makeItertoolsModule } from './lib/itertools.js';
import { makeFunctoolsModule } from './lib/functools.js';
import { makeTypingModule, makeFutureModule } from './lib/typing.js';
import { makeJsonModule } from './lib/json.js';
import { makeReModule } from './lib/re.js';
import { makeSysModule } from './lib/sys.js';
import { makeBisectModule } from './lib/bisect.js';
import { makeOperatorModule } from './lib/operator.js';
import { BUILTINS } from './builtins.js';
import { missingModule } from './unsupported.js';   // ADR-051
import { asIndex, asFloat, hasSpecial } from './special.js';   // ADR-052
import { callSpecial } from './objects.js';
import { signAll } from './signatures.js';   // 引数の決まり（ADR-049）
import {
  PyError, makeFloat, makeTuple, floatPow, floatToRatio, ratioToFloat, isInt, isBool, isNum, num, normInt, intOp, typeName, iterate,
} from './values.js';

export class PyModule {
  constructor(name, attrs) { this.name = name; this.attrs = attrs; Object.freeze(this); }
  toString() { return `<module '${this.name}'>`; }
}

const def = (name, fn) => { fn.pyName = name; return fn; };

/** 引数を JS の数値にする（数でなければ TypeError） */
function x(v0, fname, loc) {
  const v = asFloat(v0, loc);
  if (!isNum(v)) throw new PyError('TypeError', `math.${fname}() には数を渡します（${typeName(v)} が渡されました）`, loc);
  const r = num(v);
  if (typeof v === 'bigint' && !Number.isFinite(r)) throw new PyError('OverflowError', '整数が大きすぎて小数にできません', loc);
  return r;
}
/** 対数：小数にできないほど大きな整数は、0.5 以上 1 未満の数 × 2 の累乗に分けて求める（CPython の loghelper と同じ） */
function logOf(f, v, fname, loc) {
  if (typeof v === 'bigint' && v <= 0n) throw domain(loc);
  if (typeof v === 'bigint' && !Number.isFinite(num(v))) {
    const bits = v.toString(2).length;
    return f(Number(v >> BigInt(bits - 64)) / 2 ** 64) + f(2) * bits;
  }
  const d = x(v, fname, loc);
  if (d <= 0) throw domain(loc);
  return f(d);
}
const domain = (loc) => new PyError('ValueError', '数学の関数の定義域の外の値です（math domain error）', loc);
/** 有限の引数から、結果があふれて inf になったとき（CPython の math range error） */
const rangeCheck = (r, args, loc) => {
  if (!Number.isFinite(r) && !Number.isNaN(r) && args.every(Number.isFinite)) throw new PyError('OverflowError', '数学の関数の結果が大きすぎます（math range error）', loc);
  return r;
};
/** 小数を、Python と同じく int にする（大きければ BigInt） */
const toInt = (f, loc) => {
  if (!Number.isFinite(f)) throw new PyError(Number.isNaN(f) ? 'ValueError' : 'OverflowError', '整数にできない値です', loc);
  return normInt(BigInt(f));
};
function intArg(v0, fname, loc) {
  const v = asIndex(v0, loc);
  if (!(isInt(v) || isBool(v))) throw new PyError('TypeError', `math.${fname}() には整数を渡します（${typeName(v)} が渡されました）`, loc);
  return isBool(v) ? (v ? 1 : 0) : v;
}

function factorial(n, loc) {
  if (n < 0) throw new PyError('ValueError', 'math.factorial() に負の数は使えません', loc);
  let r = 1;
  for (let i = 2; i <= n; i++) r = intOp('*', r, i);
  return r;
}

const noTrunc = (v, loc) => { throw new PyError('TypeError', `${typeName(v)} には __trunc__ がないので使えません`, loc); };

/** 1 引数の小数の関数（定義域を調べる） */
const f1 = (name, f, ok = () => true) => def(name, (args, _k, ctx) => {
  const v = x(args[0], name, ctx.loc);
  if (!ok(v)) throw domain(ctx.loc);
  return makeFloat(rangeCheck(f(v), [v], ctx.loc));
});

const MATH = {
  pi: makeFloat(Math.PI),
  e: makeFloat(Math.E),
  tau: makeFloat(2 * Math.PI),
  inf: makeFloat(Infinity),
  nan: makeFloat(NaN),
  sqrt: f1('sqrt', Math.sqrt, (v) => v >= 0),
  exp: f1('exp', Math.exp),
  log2: def('log2', (args, _k, ctx) => makeFloat(logOf(Math.log2, args[0], 'log2', ctx.loc))),
  log10: def('log10', (args, _k, ctx) => makeFloat(logOf(Math.log10, args[0], 'log10', ctx.loc))),
  sin: f1('sin', Math.sin), cos: f1('cos', Math.cos), tan: f1('tan', Math.tan),
  asin: f1('asin', Math.asin, (v) => v >= -1 && v <= 1), acos: f1('acos', Math.acos, (v) => v >= -1 && v <= 1),
  atan: f1('atan', Math.atan),
  fabs: f1('fabs', Math.abs),
  // 双曲線関数など（ADR-052）。cosh・cbrt・exp2 は、JS の結果が CPython と最後の桁で違うことがあるので扱わない
  sinh: f1('sinh', Math.sinh), tanh: f1('tanh', Math.tanh), asinh: f1('asinh', Math.asinh),
  acosh: f1('acosh', Math.acosh, (v) => v >= 1), atanh: f1('atanh', Math.atanh, (v) => v > -1 && v < 1),
  log1p: f1('log1p', Math.log1p, (v) => v > -1), expm1: f1('expm1', Math.expm1),
  fmod: def('fmod', (args, _k, ctx) => {
    const [a, b] = args.map(v => x(v, 'fmod', ctx.loc));
    if (b === 0 && !Number.isNaN(a) || !Number.isFinite(a) && !Number.isNaN(a) && !Number.isNaN(b)) throw domain(ctx.loc);
    return makeFloat(a % b);
  }),
  copysign: def('copysign', (args, _k, ctx) => {
    const [a, b] = args.map(v => x(v, 'copysign', ctx.loc));
    return makeFloat(b < 0 || Object.is(b, -0) ? -Math.abs(a) : Math.abs(a));
  }),
  modf: def('modf', (args, _k, ctx) => {
    const v = x(args[0], 'modf', ctx.loc), whole = Math.trunc(v);
    const frac = Number.isFinite(v) ? v - whole : Number.isNaN(v) ? v : 0;
    return makeTuple([makeFloat(frac === 0 && (v < 0 || Object.is(v, -0)) ? -0 : frac), makeFloat(whole)]);
  }),
  prod: def('prod', (args, kwargs, ctx) => {
    let r = kwargs.start ?? 1;
    for (const v of iterate(args[0], ctx.loc)) r = ctx.binop('*', r, v);
    return r;
  }),
  lcm: def('lcm', (args, _k, ctx) => {
    let r = 1n;
    for (const v of args) {
      let a = BigInt(intArg(v, 'lcm', ctx.loc));
      if (a < 0n) a = -a;
      if (a === 0n || r === 0n) { r = 0n; continue; }
      let [p, q] = [r, a];
      while (q) [p, q] = [q, p % q];
      r = r / p * a;
    }
    return normInt(r);
  }),
  dist: def('dist', (args, _k, ctx) => {
    const [p, q] = args.map(v => [...iterate(v, ctx.loc)].map(e => x(e, 'dist', ctx.loc)));
    if (p.length !== q.length) throw new PyError('ValueError', 'math.dist() の 2 つの点は、同じ次元でなければなりません', ctx.loc);
    return makeFloat(Math.hypot(...p.map((v, i) => v - q[i])));
  }),
  degrees: f1('degrees', (v) => v * 180 / Math.PI),
  radians: f1('radians', (v) => v * Math.PI / 180),
  log: def('log', (args, _k, ctx) => {
    const v = logOf(Math.log, args[0], 'log', ctx.loc);
    if (args.length < 2) return makeFloat(v);
    const b = logOf(Math.log, args[1], 'log', ctx.loc);
    if (b === 0) throw new PyError('ZeroDivisionError', '0 で割ることはできません（小数の割り算）', ctx.loc);
    return makeFloat(v / b);
  }),
  pow: def('pow', (args, _k, ctx) => {
    const [b, e] = [x(args[0], 'pow', ctx.loc), x(args[1], 'pow', ctx.loc)];
    return makeFloat(rangeCheck(floatPow(b, e), [b, e], ctx.loc));
  }),
  atan2: def('atan2', (args, _k, ctx) => makeFloat(Math.atan2(x(args[0], 'atan2', ctx.loc), x(args[1], 'atan2', ctx.loc)))),
  hypot: def('hypot', (args, _k, ctx) => makeFloat(Math.hypot(...args.map(a => x(a, 'hypot', ctx.loc))))),
  floor: def('floor', (args, _k, ctx) => (hasSpecial(args[0], '__floor__') ? callSpecial(args[0], '__floor__') : isInt(args[0]) ? args[0] : toInt(Math.floor(x(args[0], 'floor', ctx.loc)), ctx.loc))),
  ceil: def('ceil', (args, _k, ctx) => (hasSpecial(args[0], '__ceil__') ? callSpecial(args[0], '__ceil__') : isInt(args[0]) ? args[0] : toInt(Math.ceil(x(args[0], 'ceil', ctx.loc)), ctx.loc))),
  trunc: def('trunc', (args, _k, ctx) => (hasSpecial(args[0], '__trunc__') ? callSpecial(args[0], '__trunc__') : !isNum(args[0]) ? noTrunc(args[0], ctx.loc) : isInt(args[0]) ? args[0] : toInt(Math.trunc(x(args[0], 'trunc', ctx.loc)), ctx.loc))),
  isqrt: def('isqrt', (args, _k, ctx) => {
    const n = BigInt(intArg(args[0], 'isqrt', ctx.loc));
    if (n < 0n) throw new PyError('ValueError', 'math.isqrt() に負の数は使えません', ctx.loc);
    if (n < 2n) return normInt(n);
    let r = BigInt(Math.floor(Math.sqrt(Number(n))));
    while (r * r > n) r -= 1n;
    while ((r + 1n) * (r + 1n) <= n) r += 1n;
    return normInt(r);
  }),
  gcd: def('gcd', (args, _k, ctx) => {
    let g = 0n;
    for (const a of args) {
      let b = BigInt(intArg(a, 'gcd', ctx.loc));
      if (b < 0n) b = -b;
      while (b) [g, b] = [b, g % b];
    }
    return normInt(g);
  }),
  factorial: def('factorial', (args, _k, ctx) => factorial(intArg(args[0], 'factorial', ctx.loc), ctx.loc)),
  comb: def('comb', (args, _k, ctx) => {
    const n = intArg(args[0], 'comb', ctx.loc), k = intArg(args[1], 'comb', ctx.loc);
    if (n < 0 || k < 0) throw new PyError('ValueError', 'math.comb() に負の数は使えません', ctx.loc);
    if (k > n) return 0;
    let r = 1;
    for (let i = 1; i <= Math.min(k, n - k); i++) r = intOp('//', intOp('*', r, n - Math.min(k, n - k) + i), i);
    return r;
  }),
  perm: def('perm', (args, _k, ctx) => {
    const n = intArg(args[0], 'perm', ctx.loc), k = args.length > 1 ? intArg(args[1], 'perm', ctx.loc) : n;
    if (n < 0 || k < 0) throw new PyError('ValueError', 'math.perm() に負の数は使えません', ctx.loc);
    if (k > n) return 0;
    let r = 1;
    for (let i = n - k + 1; i <= n; i++) r = intOp('*', r, i);
    return r;
  }),
  isclose: def('isclose', (args, kw, ctx) => {
    const a = x(args[0], 'isclose', ctx.loc), b = x(args[1], 'isclose', ctx.loc);
    const rel = kw.rel_tol !== undefined ? num(kw.rel_tol) : 1e-9, abs = kw.abs_tol !== undefined ? num(kw.abs_tol) : 0;
    return a === b || Math.abs(a - b) <= Math.max(rel * Math.max(Math.abs(a), Math.abs(b)), abs);
  }),
  isfinite: def('isfinite', (args, _k, ctx) => Number.isFinite(x(args[0], 'isfinite', ctx.loc))),
  isinf: def('isinf', (args, _k, ctx) => { const v = x(args[0], 'isinf', ctx.loc); return v === Infinity || v === -Infinity; }),
  isnan: def('isnan', (args, _k, ctx) => Number.isNaN(x(args[0], 'isnan', ctx.loc))),
  fsum: def('fsum', (args, _k, ctx) => {
    // 正確な和を 1 回だけ丸める（CPython と同じ。fsum([0.1] * 10) は 1.0）。inf・nan が混ざれば普通に足す
    const xs = [...iterate(args[0], ctx.loc)].map(v => x(v, 'fsum', ctx.loc));
    if (!xs.every(Number.isFinite)) return makeFloat(xs.reduce((a, b) => a + b, 0));
    let [n, d] = [0n, 1n];
    for (const v of xs) {
      const [vn, vd] = floatToRatio(v);   // 分母はどちらも 2 の累乗なので、大きいほうにそろえて足す
      if (vd > d) { n *= vd / d; d = vd; }
      n += vn * (d / vd);
    }
    return makeFloat(ratioToFloat(n, d));
  }),
};

/** モジュールの名前 → 属性を作る関数 */
const FACTORIES = {
  math: () => MATH,
  random: makeRandomModule,
  time: makeTimeModule,
  datetime: makeDatetimeModule,
  collections: makeCollectionsModule,
  copy: makeCopyModule,
  statistics: makeStatisticsModule,
  string: makeStringModule,
  asyncio: makeAsyncioModule,   // ADR-020
  enum: makeEnumModule,   // enum・dataclasses・abc（ADR-021）
  dataclasses: makeDataclassesModule,
  abc: makeAbcModule,
  heapq: makeHeapqModule,   // 優先度つきキュー（ADR-013 の追記。台帳 XR-049）
  itertools: makeItertoolsModule,   // itertools・functools・typing（ADR-022）
  functools: makeFunctoolsModule,
  typing: () => makeTypingModule(BUILTINS),
  json: makeJsonModule,   // dumps・loads（ADR-040）
  re: makeReModule,   // 正規表現（ADR-041）
  sys: makeSysModule,   // 標準入出力・exit・setrecursionlimit（ADR-044）
  bisect: makeBisectModule,   // 二分探索（ADR-045）
  operator: makeOperatorModule,   // 演算子の関数・itemgetter・attrgetter・methodcaller（ADR-045）
  threading: makeThreadingModule,   // Thread・Lock・RLock（ADR-048 の段階 1）・Event・Condition・Semaphore（段階 2）
  queue: makeQueueModule,   // Queue・LifoQueue・PriorityQueue（ADR-048 の段階 2）
  concurrent: makeConcurrentModule,   // パッケージ（下の concurrent.futures を入れる）
  'concurrent.futures': makeFuturesModule,   // ThreadPoolExecutor・Future・as_completed・wait（ADR-048 の段階 2）
  __future__: makeFutureModule,   // from __future__ import annotations（型注釈は評価しないので、何もしない）
};
// 案内の一覧には __future__ を出さない（import はできる）
// パッケージ（concurrent）は、その下のモジュール（concurrent.futures）の名前で並べる
export const AVAILABLE_MODULES = Object.keys(FACTORIES).filter(n => !n.startsWith('__') && !Object.keys(FACTORIES).some(m => m.startsWith(`${n}.`)));

/**
 * モジュールを読み込む。ないものは ModuleNotFoundError。
 * @param {object} [rt] 実行の状態（rt.modules に、この実行で読み込んだモジュールを覚える）
 */
export function importModule(name, loc, rt = {}) {
  // ドットを含む名前（concurrent.futures）：上のパッケージから順に読み込み、パッケージの属性に下のモジュールを入れる（CPython と同じ）
  const dot = name.lastIndexOf('.');
  if (dot > 0) {
    const parent = importModule(name.slice(0, dot), loc, rt);
    const m = importOne(name, loc, rt);
    parent.attrs[name.slice(dot + 1)] = m;
    return m;
  }
  return importOne(name, loc, rt);
}

function importOne(name, loc, rt) {
  if (!Object.prototype.hasOwnProperty.call(FACTORIES, name)) {
    throw missingModule(name, AVAILABLE_MODULES, loc);
  }
  rt.modules ??= new Map();
  if (!rt.modules.has(name)) rt.modules.set(name, new PyModule(name, signAll(FACTORIES[name](), name)));
  return rt.modules.get(name);
}

export const isModule = (v) => v instanceof PyModule;
