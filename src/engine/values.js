/**
 * values.js — Python の値の表現と基本操作
 *
 * | Python | 表現 |
 * |---|---|
 * | int | 安全な整数の範囲（±(2^53−1)）は JS の number、それを超えたら BigInt（常にこの正規形に保つ） |
 * | float | PyFloat（不変。valueOf/toString を持つので、JS 前提のビューでも数値・'2.0' として扱われる） |
 * | str / bool / None | string / boolean / null |
 * | list | JS の Array |
 * | tuple | 凍結した Array ＋ 列挙されない印 __pytuple__ |
 * | dict | { __type__: 'PyDict', keys: [...], values: [...] }（挿入順。キーの検索用の索引は列挙されない _index） |
 * | set | Array ＋ 列挙されない印 __pyset__（入れた順。検索用の索引は列挙されない _index。CPython の表示順とは違う） |
 * | range | PyRange（不変） |
 * | 関数 | { __type__: 'JSFunction', ... }（JSVisualizer のビューが関数として扱う印をそのまま使う） |
 */

export class PyError extends Error {
  /**
   * @param {string} pyType  例：'ZeroDivisionError'
   * @param {string} message 初学者向けの日本語の説明
   * @param {{line:number,column:number}} [loc]
   */
  constructor(pyType, message, loc) {
    // 文が空なら型の名前だけ（queue.Empty など。CPython と同じ。ADR-048 の段階 2）
    const at = loc ? '（' + loc.line + '行目）' : '';
    super(pyType + (message ? ': ' + message : '') + at);
    this.name = pyType;
    this.pyType = pyType;
    this.pyMessage = message;   // except で捕まえたときの例外の引数（str(e)）
    this.loc = loc;
  }
}

export class PyFloat {
  constructor(v) { this.v = v; Object.freeze(this); }
  valueOf() { return this.v; }
  toString() { return floatRepr(this.v); }
  toJSON() { return this.v; }
}

export class PyRange {
  constructor(start, stop, step) { this.start = start; this.stop = stop; this.step = step; Object.freeze(this); }
  /** 安全な整数の範囲を超える値（BigInt）を含むか */
  get isBig() { return [this.start, this.stop, this.step].some(v => typeof v === 'bigint'); }
  /** 個数（正確な整数。2**53 を超えれば BigInt）。len() はこれで上限を調べる */
  get exactLength() {
    if (!this.isBig) return this.length;
    const [a, b, s] = [this.start, this.stop, this.step].map(BigInt);
    const n = s > 0n ? (b - a + s - 1n) / s : (a - b - s - 1n) / -s;
    return n > 0n ? normInt(n) : 0;
  }
  get length() {
    if (this.isBig) return Number(this.exactLength);
    const n = Math.ceil((this.stop - this.start) / this.step);
    return Math.max(0, n);
  }
  at(i) { return this.isBig ? intOp('+', this.start, intOp('*', i, this.step)) : this.start + i * this.step; }
  toString() { return this.step === 1 ? `range(${this.start}, ${this.stop})` : `range(${this.start}, ${this.stop}, ${this.step})`; }
}

/** slice(start, stop, step)（ADR-038）。不変。a[1:3] の添字を自作のクラスの __getitem__ に渡すときにも作る */
export class PySlice {
  constructor(start, stop, step) { this.start = start; this.stop = stop; this.step = step; Object.freeze(this); }
  toString() { return `slice(${repr(this.start)}, ${repr(this.stop)}, ${repr(this.step)})`; }
}

/** スライスの位置を整数（か null）にする：整数・bool・__index__ を持つ物・None（CPython と同じ。ADR-038） */
export function sliceInt(v, loc) {
  if (v === null || v === undefined) return null;
  v = mixinValue(v);   // IntEnum のメンバーは値で（ADR-024）
  if (isInt(v) || isBool(v)) return num(v);
  if (isInstance(v) && classLookup(v.cls, '__index__') !== undefined) return num(callSpecial(v, '__index__'));
  throw new PyError('TypeError', 'スライスの位置には整数か None を書きます', loc);
}
export const sliceInts = (sl, loc) => [sliceInt(sl.start, loc), sliceInt(sl.stop, loc), sliceInt(sl.step, loc)];

/** slice.indices(len) と同じ (start, stop, step)（CPython の PySlice_AdjustIndices） */
export function sliceAdjust(len, sl, loc) {
  const [lo, hi, st] = sliceInts(sl, loc);
  const step = st ?? 1;
  if (step === 0) throw new PyError('ValueError', 'スライスの step に 0 は使えません', loc);
  const fix = (v, dflt) => {
    if (v === null) return dflt;
    if (v < 0) { v += len; if (v < 0) v = step < 0 ? -1 : 0; } else if (v >= len) v = step < 0 ? len - 1 : len;
    return v;
  };
  return [fix(lo, step < 0 ? len - 1 : 0), fix(hi, step < 0 ? -1 : len), step];
}

/**
 * イテレーター（map・filter・iter() の結果。ADR-011）。要素は作ったときに全部求めておき（map の関数もその場で呼ぶ）、
 * next() や for で先頭から取り出す。取り出した要素は戻らない（CPython のイテレーターと同じく 1 回だけ使える）
 */
export class PyIterator {
  /**
   * items：先に全部を作った要素（iter(list) など）。src：1 つずつ作る JS のイテレーター（map・filter・zip・enumerate。ADR-018：
   * ジェネレーターや止まらないイテレーターを渡しても、要るだけ進める）
   */
  constructor(kind, items, src = null) { this.kind = kind; this.items = items; this.pos = 0; Object.defineProperty(this, 'src', { value: src, enumerable: false }); }
  /** 次の要素（{ done, value }） */
  step() {
    if (this.src) return this.src.next();
    return this.pos < this.items.length ? { done: false, value: this.items[this.pos++] } : { done: true, value: undefined };
  }
  toString() { return `<${this.kind} object>`; }
}

/**
 * ジェネレーター（ADR-018）。kind は 'generator'（ジェネレーター関数を呼んで作った物。実行の流れとして記録する）か
 * 'genexpr'（ジェネレーター式。流れにせず、反復している所の続きとして記録する）。
 * 状態（created・suspended・running・done）と、止まった所から続けるための駆動役は、評価器（interpreter.js）が持つ。
 * 中身は列挙しない（トレースには参照のまま記録され、比べるテストや画面が中に入らないように）
 */
export class PyGenerator {
  constructor(name, kind, impl) {
    this.name = name;
    Object.defineProperty(this, 'kind', { value: kind, enumerable: false });
    Object.defineProperty(this, 'impl', { value: impl, enumerable: false });
  }
  /** 実行の流れの番号（メモリのビューが、止まっているジェネレーターの箱へ矢印を引く。流れにしないものは null） */
  get flowId() { return this.impl.flow?.id ?? null; }
  toString() { return `<generator object ${this.name}>`; }
}

/**
 * コルーチン（async def の関数を呼んで作った物。ADR-020）。本体は await されるか、タスクにされるまで動かない。
 * 作りはジェネレーター（impl の状態と駆動役）と同じで、評価器の resumeGenerator が進める。反復はできない
 */
export class PyCoroutine {
  constructor(name, impl) {
    this.name = name;
    Object.defineProperty(this, 'impl', { value: impl, enumerable: false });
  }
  toString() { return `<coroutine object ${this.name}>`; }
}

/** ジェネレーターを進める（評価器が入れる。values.js から interpreter.js を import しないため） */
let genResume = null;
export function setGeneratorResume(fn) { genResume = fn; }
/** ジェネレーターを進める：how は 'next'・'send'（val を送る）・'close'。{ done, value }（done のとき value は return の値） */
export function generatorResume(g, how, val, loc) { return genResume(g, how, val, loc); }
const generatorNext = (g, loc) => genResume(g, 'next', null, loc);

/** with の __exit__ に渡すトレースバック（中身は持たない。表示は CPython と同じ <traceback object>。ADR-012） */
export class PyTraceback {
  toString() { return '<traceback object>'; }
}

export function floatRepr(v) {
  if (Number.isNaN(v)) return 'nan';
  if (v === Infinity) return 'inf';
  if (v === -Infinity) return '-inf';
  if (Object.is(v, -0)) return '-0.0';   // String(-0) は '0'。CPython は符号を残す（-(7 / 6 // 5) → -0.0。precedence.test.js が見つけた）
  // CPython の repr と同じく、最短の桁で表し、10 進の指数が -4 未満か 16 以上なら指数表記（1e+16・1e-05）にする
  const exp = v === 0 ? 0 : Number(v.toExponential().split('e')[1]);
  if (exp < -4 || exp >= 16) return v.toExponential().replace(/e([+-])(\d)$/, 'e$10$2');
  const s = String(v);   // この範囲では JS も固定小数点で、桁は最短（Python と同じ）
  return s.includes('.') ? s : `${s}.0`;
}

export const makeFloat = (v) => new PyFloat(v);

/**
 * float の // と % の結果（[商, 余り]）。CPython の float_divmod（Objects/floatobject.c）と同じ手順：
 * Math.floor(x / y) では、x / y の丸めで商が 1 ずれる（5 // 0.04 は 124.0。x / y は 125.0 に丸まる）。
 * 余りが 0 のときは割る数の符号、商が 0 のときは x / y の符号の 0 にする（0.0 % -5 → -0.0）。0 での割り算は呼び出し側で扱う
 */
/** 小数の正確な値 [分子, 分母]（BigInt。分母は 2 の累乗で正）。有限の数だけ */
export function floatToRatio(x) {
  if (Number.isInteger(x)) return [BigInt(x), 1n];
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const e = Number((bits >> 52n) & 0x7ffn);
  const m = bits & ((1n << 52n) - 1n);
  const mant = (e === 0 ? m : m | (1n << 52n)) * (bits >> 63n ? -1n : 1n);
  const exp = e === 0 ? -1074 : e - 1075;   // 整数でないので exp < 0
  return [mant, 1n << BigInt(-exp)];
}

/** v × 2^k（途中で丸めない。v は 53 ビットまでの整数） */
function ldexp(v, k) {
  while (k > 1000) { v *= 2 ** 1000; k -= 1000; }
  while (k < -1000) { v *= 2 ** -1000; k += 1000; }
  return v * 2 ** k;
}

/** 有理数 n / d（BigInt。d は正）を、最も近い小数にする（1 回だけ丸める。同じ近さなら偶数の側。非正規化数・あふれも扱う） */
export function ratioToFloat(n, d) {
  if (n === 0n) return 0;
  const neg = n < 0n;
  if (neg) n = -n;
  const bl = (x) => x.toString(2).length;
  const shift = bl(n) - bl(d) - 55;   // 商 q を 55 ビット以上にする：n / d ≈ q × 2^shift（余り r は丸めの判定に使う）
  const [N, D] = shift >= 0 ? [n, d << BigInt(shift)] : [n << BigInt(-shift), d];
  let q = N / D;
  const r = N % D;
  const L = bl(q);
  if (shift + L - 1 > 1023) return neg ? -Infinity : Infinity;
  const drop = Math.max(L - 53, -1074 - shift);   // 捨てるビットの数（非正規化数では多くなる）
  if (drop > L) return neg ? -0 : 0;
  const B = BigInt(drop);
  const low = q & ((1n << B) - 1n), half = 1n << (B - 1n);
  q >>= B;
  if (low > half || (low === half && (r !== 0n || (q & 1n)))) q += 1n;
  const v = ldexp(Number(q), shift + drop);
  return neg ? -v : v;
}

/**
 * float の累乗 x ** y。指数が整数なら、正確な値を BigInt で計算して 1 回だけ丸める（CPython が使う C の pow と同じ結果。
 * JS の ** は最後の桁がずれることがある：144 ** -3 は 3.348979766803841e-7、CPython は 3.3489797668038406e-07。precedence.test.js が見つけた）。
 * 指数が整数でない・大きすぎるときは JS の ** のまま
 */
export function floatPow(x, y) {
  if (!Number.isInteger(y) || y === 0 || Math.abs(y) > 1024 || !Number.isFinite(x) || x === 0) return x ** y;
  const [n, d] = floatToRatio(x);
  const k = BigInt(Math.abs(y));
  if (y > 0) return ratioToFloat(n ** k, d ** k);
  const sign = n < 0n && k % 2n === 1n ? -1n : 1n;
  return ratioToFloat(sign * d ** k, (n < 0n ? -n : n) ** k);
}

const zeroWithSignOf = (s) => (s < 0 || Object.is(s, -0) ? -0 : 0);   // C の copysign(0.0, s)

export function floatDivmod(x, y) {
  let mod = x % y;   // C の fmod と同じ
  let div = (x - mod) / y;
  if (mod) {
    if ((y < 0) !== (mod < 0)) { mod += y; div -= 1; }
  } else {
    mod = zeroWithSignOf(y);
  }
  let floordiv;
  if (div) {
    floordiv = Math.floor(div);
    if (div - floordiv > 0.5) floordiv += 1;
  } else {
    floordiv = zeroWithSignOf(x / y);
  }
  return [floordiv, mod];
}

/**
 * スナップショット用のクローンの hook（共通コアの deepClone に渡す）。
 * tuple の印（__pytuple__）を保ったままクローンする。PyFloat・PyRange は不変なので既定どおり参照を保持する。
 */
export function pyCloneHook(v, clone, seen) {
  // asyncio の Task・Future・Queue などは、状態が変わるので、その時の状態の写しにする（ADR-020）
  if (v !== null && typeof v === 'object' && typeof v.pySnapshot === 'function') {
    const c = v.pySnapshot(clone);
    seen.set(v, c);
    return c;
  }
  if (!Array.isArray(v)) return undefined;
  const marker = v.__pytuple__ === true ? '__pytuple__' : v.__pyset__ === true ? '__pyset__' : v.__pydeque__ === true ? '__pydeque__' : null;
  if (!marker) return undefined;
  const c = [];
  seen.set(v, c);
  for (const x of v) c.push(clone(x));
  Object.defineProperty(c, marker, { value: true, enumerable: false });
  if (v.pyCls) Object.defineProperty(c, 'pyCls', { value: v.pyCls, enumerable: false });   // 名前付きタプルのクラス（ADR-023）
  if (v.__pyfrozen__ === true) Object.defineProperty(c, '__pyfrozen__', { value: true, enumerable: false });   // frozenset（ADR-039）
  if (marker === '__pydeque__') Object.defineProperty(c, 'maxlen', { value: v.maxlen, enumerable: false, writable: true });   // deque（ADR-013）
  return marker === '__pytuple__' ? Object.freeze(c) : c;
}

/**
 * トレースに残す、その時の repr の写し（画面は中を見せずに repr で書く）。asyncio の値の写しと同じ形（ADR-020）。
 * itertools の count・functools の lru_cache・typing の型などが pySnapshot で返す（ADR-022）
 */
export const snapshotOf = (typeName_, text) => Object.freeze({
  __type__: 'PySnapshot', pyTypeName: typeName_, text, pyRepr() { return this.text; }, toString() { return this.text; },
});

export function makeTuple(items) {
  const t = [...items];
  Object.defineProperty(t, '__pytuple__', { value: true, enumerable: false });
  return Object.freeze(t);
}

export const isFloat = (v) => v instanceof PyFloat;
export const isInt   = (v) => typeof v === 'number' || typeof v === 'bigint';
export const isBool  = (v) => typeof v === 'boolean';
export const isNum   = (v) => isInt(v) || isFloat(v) || isBool(v);
export const isStr   = (v) => typeof v === 'string';
export const isTuple = (v) => Array.isArray(v) && v.__pytuple__ === true;
export const isSet   = (v) => Array.isArray(v) && v.__pyset__ === true;
/** frozenset：set と同じ配列に、列挙されない印 __pyfrozen__ を足したもの（ADR-039）。isSet も true（集合の演算・in・反復を共有する） */
export const isFrozenSet = (v) => isSet(v) && v.__pyfrozen__ === true;
export const isList  = (v) => Array.isArray(v) && !isTuple(v) && !isSet(v);
/** 添字・スライス・連結・繰り返しができる並び（list・tuple。set は含まない） */
export const isSeq   = (v) => Array.isArray(v) && !isSet(v);
export const isDict  = (v) => v !== null && typeof v === 'object' && v.__type__ === 'PyDict';
export const isFunc  = (v) => (v && v.__type__ === 'JSFunction') || typeof v === 'function';

import {
  isInstance, isClass, isException, callSpecial, exceptionText, classLookup, toPyException, EXCEPTIONS, invoke,
} from './objects.js';

/**
 * IntEnum・StrEnum のメンバーなら、その値（int・str）。ほかはそのまま（ADR-024）。
 * メンバーは列挙型のインスタンスのまま（repr は <P.HIGH: 3>）で、演算・比較・hash・添字・in・反復・書式の入口で値に読み替える
 */
export const mixinValue = (v) => (isInstance(v) && v.cls.enumMixin && Object.prototype.hasOwnProperty.call(v.attrs, 'value') ? v.attrs.value : v);
/** 文字列にするとき（str・format・%s）の値：IntEnum・StrEnum は値、class C(str, Enum) などはメンバーのまま（str() で C.RED。ADR-029） */
export const mixinStrValue = (v) => (isInstance(v) && v.cls.enumStrValue ? mixinValue(v) : v);

/** 名前付きタプル（lib/namedtuple.js。ADR-023）のクラスに特殊メソッド name があれば呼んで結果を返す。なければ undefined */
function namedTupleSpecial(v, name) {
  if (!isTuple(v) || !v.pyCls) return undefined;
  const m = classLookup(v.pyCls, name);
  return m === undefined ? undefined : invoke(m, [v]);
}

/** 数値を JS の number として取り出す（bool は 0/1、BigInt は近似）。float の計算に使う */
export const num = (v) => (isBool(v) ? (v ? 1 : 0) : isFloat(v) ? v.v : typeof v === 'bigint' ? Number(v) : v);

// ── int（number と BigInt） ─────────────────────────────────────────────────

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/** int を正規形にする：安全な整数の範囲なら number、超えたら BigInt */
export function normInt(x) {
  if (typeof x === 'bigint') return x <= MAX_SAFE && x >= -MAX_SAFE ? Number(x) : x;
  return Number.isSafeInteger(x) ? x : BigInt(x);
}

/** int（bool を含む）を BigInt にする */
export const big = (v) => BigInt(isBool(v) ? (v ? 1 : 0) : v);

function floorDivBig(a, b) {
  const q = a / b;
  return (a % b !== 0n && (a < 0n) !== (b < 0n)) ? q - 1n : q;
}

/**
 * int どうしの演算（+ - * // % ** & | ^ << >>）。結果は正規形の int。
 * number で正確に計算できる場合は number で、できない場合は BigInt で計算する。
 * 0 での割り算・負の指数は呼び出し側で扱う。
 */
export function intOp(op, a, b) {
  if (isBool(a)) a = a ? 1 : 0;
  if (isBool(b)) b = b ? 1 : 0;
  if (typeof a === 'number' && typeof b === 'number') {
    let r;
    switch (op) {
      case '+': r = a + b; break;
      case '-': r = a - b; break;
      case '*': r = a * b; break;
      case '**': r = a ** b; break;
      case '//': case '%': {
        let q = Math.floor(a / b);
        // 浮動小数点の割り算の丸めで 1 ずれる場合を直す（余りを b と同じ符号・|b| 未満にそろえる）
        let m = a - q * b;
        if (b > 0 ? m < 0 : m > 0) { q -= 1; m += b; }
        if (b > 0 ? m >= b : m <= b) { q += 1; m -= b; }
        r = op === '//' ? q : m;
        break;
      }
      default: r = NaN;   // ビット演算は BigInt で（JS の number のビット演算は 32 ビット）
    }
    if (Number.isSafeInteger(r)) return r;
  }
  const A = BigInt(a), B = BigInt(b);
  let R;
  switch (op) {
    case '+': R = A + B; break;
    case '-': R = A - B; break;
    case '*': R = A * B; break;
    case '**': R = A ** B; break;
    case '//': R = floorDivBig(A, B); break;
    case '%': R = A - B * floorDivBig(A, B); break;
    case '&': R = A & B; break;
    case '|': R = A | B; break;
    case '^': R = A ^ B; break;
    case '<<': R = A << B; break;
    case '>>': R = A >> B; break;
    default: throw new Error(`intOp: ${op}`);
  }
  return normInt(R);
}

/** int どうしの比較（負・0・正） */
function intCmp(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const A = big(a), B = big(b);
  return A < B ? -1 : A > B ? 1 : 0;
}

/** 整数と小数・小数どうしの比較。整数を小数に直さず、数としてそのまま比べる（2**53 + 1 と 2.0**53 は等しくない。NaN は比べられない） */
function realCmp(a, b) {
  const [x, y] = [a, b].map(v => (typeof v === 'bigint' ? v : num(v)));   // JS の < > は BigInt と number を正確に比べる
  return x < y ? -1 : x > y ? 1 : Number.isNaN(x) || Number.isNaN(y) ? NaN : 0;
}

// ── dict ──────────────────────────────────────────────────────────────────────

let funcIds = new WeakMap();
let nextFuncId = 1;

/**
 * 実行の始めに、同じ物ごとの番号（キー・hash() に使う）を数え直す（同じプログラムは何度実行しても同じ hash()。台帳 XR-017 と同じ）。
 * 番号の表も作り直す：数だけ戻すと、前の実行で番号の付いた組み込みのクラス（object・例外のクラスなど）と、新しく作った
 * クラスが同じ番号になり、辞書のキーがぶつかる（ADR-030 で見つけた）
 */
export function resetObjectKeys() { funcIds = new WeakMap(); nextFuncId = 1; }

const unhashable = (k, loc) => new PyError('TypeError', `${typeName(k)} は辞書のキーに使えません（unhashable type: '${typeName(k)}'）`, loc);

/**
 * インスタンスの __hash__（ADR-017）。クラス（の MRO）が __hash__ を書いていれば、それを呼んだ値（整数）を返す。
 * __eq__ だけを書いたクラス（と、その派生）は unhashable（CPython は __hash__ を None にする）。__hash__ = None と書いたクラスも。
 * どちらも書いていなければ null（object の既定：同じ物かで比べる）。
 */
export function userHash(k, loc) {
  for (const c of k.cls.mro) {
    if (Object.prototype.hasOwnProperty.call(c.attrs, '__hash__')) {
      if (c.attrs.__hash__ === null) throw unhashable(k, loc);
      const h = callSpecial(k, '__hash__', []);
      if (!(isInt(h) || isBool(h))) throw new PyError('TypeError', '__hash__() は整数を返さなければなりません', loc);
      const b = BigInt(isBool(h) ? num(h) : h);
      return normInt(b === -1n ? -2n : b);   // CPython は -1 を -2 にする
    }
    if (Object.prototype.hasOwnProperty.call(c.attrs, '__eq__')) throw unhashable(k, loc);
  }
  return null;
}

/**
 * dict・set のキーの同一性を表す文字列（Python の hash と == に相当）と、同じ文字列のキーを __eq__ で比べる必要があるか（eq）。
 * 1 と 1.0 と True は同じキー。list・dict は使えない（unhashable）。
 * 利用者の __hash__ を持つインスタンス（と、それを含むタプル）は、同じ hash の値のキーを __eq__ で比べる（ADR-017。CPython と同じ）
 */
function keyInfo(k, loc) {
  let eq = false;
  const h = (x) => {
    x = mixinValue(x);   // IntEnum・StrEnum のメンバーは値と同じキー（ADR-024）
    if (x === null || x === undefined) return 'N';
    if (isNum(x)) {
      const v = isFloat(x) ? x.v : isBool(x) ? (x ? 1 : 0) : x;
      // 整数に等しい大きな小数は、その整数と同じキー（2**70 と 2.0**70 は同じ。CPython と同じ）
      return `n:${isFloat(x) && Number.isInteger(v) && !Number.isSafeInteger(v) ? BigInt(v) : String(v)}`;
    }
    if (isStr(x)) return `s:${x}`;
    if (isTuple(x)) return `t:(${x.map(h).join(',')})`;
    if (isFrozenSet(x)) return `fs:{${x.map(h).sort().join(',')}}`;   // 要素の順によらない（ADR-039）
    if (x instanceof PyRange) return `r:${x.start},${x.stop},${x.step}`;
    if (x instanceof PySlice) return `sl:(${[x.start, x.stop, x.step].map(h).join(',')})`;   // Python 3.12 から slice はハッシュできる（ADR-038）
    // 組み込みのクラスで値として比べるもの（date・timedelta など）は、値からキーを作る（ADR-013）
    if (isInstance(x) && x.cls.valueKey) return `v:${x.cls.name}:${x.cls.valueKey(x)}`;
    if (isInstance(x)) {
      const uh = userHash(x, loc);
      if (uh !== null) { eq = true; return `u:${String(uh)}`; }
    }
    // 同じ物かで比べる組み込みの物（Future・Lock など。印 pyIdentityHash。ADR-048 の段階 2）
    if (isFunc(x) || isInstance(x) || isClass(x) || x?.pyIdentityHash === true) {
      if (!funcIds.has(x)) funcIds.set(x, nextFuncId++);
      return `f:${funcIds.get(x)}`;
    }
    throw unhashable(x, loc);
  };
  return { h: h(k), eq };
}

/** dict のキーの同一性を表す文字列（keyInfo の h） */
export const hashKey = (k, loc) => keyInfo(k, loc).h;

/**
 * 索引（hash の文字列 → 位置。eq のキーは位置の配列）。各位置のキーの keyInfo を _hashes に覚えておき、削除の後に作り直すときに
 * 利用者の __hash__ を呼び直さない（CPython も hash を覚えている。呼び直すと、トレースに余分な呼び出しが出る）
 */
function buildIndex(c, items) {
  if (!c._index) {
    if (!c._hashes || c._hashes.length !== items.length) hidden(c, '_hashes', items.map(k => keyInfo(k)));
    const idx = new Map();
    c._hashes.forEach(({ h, eq }, i) => {
      if (!eq) idx.set(h, i);
      else if (idx.has(h)) idx.get(h).push(i);
      else idx.set(h, [i]);
    });
    hidden(c, '_index', idx);
  }
  return c._index;
}
function hidden(obj, name, value) {
  Object.defineProperty(obj, name, { value, enumerable: false, writable: true, configurable: true });
}

/** キー k の位置（なければ undefined）と、keyInfo。eq のキーは、先に入れたキーを左にして == で比べる（CPython と同じ） */
function findKey(c, items, k, loc) {
  const info = keyInfo(k, loc);
  const e = buildIndex(c, items).get(info.h);
  if (e === undefined || !info.eq) return { info, pos: e };
  for (const p of e) if (items[p] === k || pyEq(items[p], k)) return { info, pos: p };
  return { info, pos: undefined };
}

/** 新しいキーを末尾に入れたことを、索引と _hashes に書く */
function addKey(c, items, info) {
  const idx = buildIndex(c, items);
  const pos = items.length - 1;
  if (!info.eq) idx.set(info.h, pos);
  else if (idx.has(info.h)) idx.get(info.h).push(pos);
  else idx.set(info.h, [pos]);
  c._hashes.push(info);
}

/** 位置 i のキーを消したことを、索引と _hashes に書く（索引は次に使うときに作り直す） */
function removeKey(c, i) {
  c._hashes?.splice(i, 1);
  c._index = null;
}

export function makeDict(entries = []) {
  const d = { __type__: 'PyDict', keys: [], values: [] };
  for (const [k, v] of entries) dictSet(d, k, v);
  return d;
}

export const dictSize = (d) => d.keys.length;

export function dictHas(d, k, loc) {
  return findKey(d, d.keys, k, loc).pos !== undefined;
}

/** 値を返す。キーがなければ dflt（省略時は KeyError） */
export function dictGet(d, k, loc, ...dflt) {
  const i = findKey(d, d.keys, k, loc).pos;
  if (i !== undefined) return d.values[i];
  if (dflt.length) return dflt[0];
  throw new PyError('KeyError', `辞書にキー ${repr(k)} がありません`, loc);
}

/** 既にあるキーは値だけを更新する（キーそのものは最初に入れたものを保つ。Python と同じ） */
export function dictSet(d, k, v, loc) {
  const { info, pos } = findKey(d, d.keys, k, loc);
  if (pos !== undefined) { d.values[pos] = v; d.viewOf?.(d); return; }
  d.keys.push(k);
  d.values.push(v);
  addKey(d, d.keys, info);
  d.viewOf?.(d);   // インスタンスの __dict__ なら、インスタンスの属性に書き戻す（ADR-027）
}

/** キーを削除して値を返す。キーがなければ KeyError */
export function dictDelete(d, k, loc) {
  const i = findKey(d, d.keys, k, loc).pos;
  if (i === undefined) throw new PyError('KeyError', `辞書にキー ${repr(k)} がありません`, loc);
  const v = d.values[i];
  d.keys.splice(i, 1);
  d.values.splice(i, 1);
  removeKey(d, i);
  d.viewOf?.(d);
  return v;
}

/** 中身を空にする（dict.clear・set.clear） */
export function clearKeys(c) {
  c._index = null;
  c._hashes = null;
  c.viewOf?.(c);
}

// ── インスタンスの __dict__（vars(obj)。ADR-027） ─────────────────────────────

/**
 * インスタンスの属性（attrs）を見せる辞書。インスタンスごとに 1 つ作り（vars(a) is a.__dict__）、
 * 辞書を書き換えたら attrs に書き戻す（viewOf）。attrs を書き換えたら refreshInstanceDict で辞書を作り直す
 */
export function instanceDict(obj, loc) {
  let d = obj.dictView;
  if (!d) {
    d = makeDict();
    Object.defineProperty(obj, 'dictView', { value: d, enumerable: false, configurable: true });
    Object.defineProperty(d, 'syncing', { value: false, writable: true, enumerable: false });
    Object.defineProperty(d, 'viewOf', {
      enumerable: false,
      value: (view) => {
        if (view.syncing) return;   // 作り直しの最中は書き戻さない（書き戻しても同じになるが、1 つ入れるたびに作り直さないため）
        const bad = view.keys.find(k => typeof k !== 'string');
        if (bad !== undefined) throw new PyError('NotImplemented', `__dict__ に文字列でないキー（${repr(bad)}）を入れる形はまだ対応していません`, loc);
        for (const k of Object.keys(obj.attrs)) delete obj.attrs[k];
        view.keys.forEach((k, i) => { obj.attrs[k] = view.values[i]; });
      },
    });
  }
  refreshInstanceDict(obj);
  return d;
}

/** インスタンスの attrs を書き換えた後に呼ぶ。__dict__ の辞書を作ったことがあれば、中身を attrs に合わせる */
export function refreshInstanceDict(obj) {
  const d = obj.dictView;
  if (!d) return;
  d.syncing = true;
  d.keys.length = 0; d.values.length = 0; d._index = null; d._hashes = null;
  for (const [k, v] of Object.entries(obj.attrs)) dictSet(d, k, v);
  d.syncing = false;
}

export const dictEntries = (d) => d.keys.map((k, i) => [k, d.values[i]]);

// ── set ───────────────────────────────────────────────────────────────────────

export function makeSet(items = [], loc) {
  const st = [];
  Object.defineProperty(st, '__pyset__', { value: true, enumerable: false });
  for (const x of items) setAdd(st, x, loc);
  return st;
}
/** frozenset を作る（ADR-039） */
export function makeFrozenSet(items = [], loc) {
  const st = makeSet(items, loc);
  Object.defineProperty(st, '__pyfrozen__', { value: true, enumerable: false });
  return st;
}
/** 集合の演算の結果：左の値（like）と同じ種類（set か frozenset）にする（CPython と同じ。frozenset | set は frozenset） */
export const setLike = (like, items, loc) => (isFrozenSet(like) ? makeFrozenSet(items, loc) : makeSet(items, loc));
export const setHas = (st, x, loc) => findKey(st, st, x, loc).pos !== undefined;
export function setAdd(st, x, loc) {
  const { info, pos } = findKey(st, st, x, loc);
  if (pos !== undefined) return;
  st.push(x);
  addKey(st, st, info);
}
/** 要素を取り除く。なければ false */
export function setDiscard(st, x, loc) {
  const i = findKey(st, st, x, loc).pos;
  if (i === undefined) return false;
  st.splice(i, 1);
  removeKey(st, i);
  return true;
}

export function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (isBool(v)) return 'bool';
  if (isInt(v)) return 'int';
  if (isFloat(v)) return 'float';
  if (isStr(v)) return 'str';
  if (isTuple(v)) return v.pyCls?.name ?? 'tuple';   // 名前付きタプルはそのクラスの名前（ADR-023）
  if (isSet(v)) return isFrozenSet(v) ? 'frozenset' : 'set';
  if (Array.isArray(v) && v.__pydeque__ === true) return 'deque';
  if (isList(v)) return 'list';
  if (isDict(v)) return v.subtype ?? 'dict';   // Counter・defaultdict（ADR-013）
  if (v instanceof PyRange) return 'range';
  if (v instanceof PySlice) return 'slice';
  if (v instanceof PyIterator) return v.kind;
  if (v instanceof PyGenerator) return 'generator';
  if (v instanceof PyCoroutine) return 'coroutine';
  if (v instanceof PyTraceback) return 'traceback';
  if (typeof v?.pyTypeName === 'string') return v.pyTypeName;   // asyncio の Task・Future・Queue など（ADR-020）
  if (v?.__type__ === 'PyProperty') return 'property';
  if (v?.__type__ === 'PyStaticMethod') return 'staticmethod';
  if (v?.__type__ === 'PyClassMethod') return 'classmethod';
  if (v === ELLIPSIS) return 'ellipsis';
  // C で書かれた型（datetime の型・re.Pattern など）は、エラーの文面で CPython と同じくモジュールの名前を付ける（ADR-047）
  if (isInstance(v)) return v.cls.qualifiedName ? `${v.cls.moduleName}.${v.cls.name}` : v.cls.name;
  if (isClass(v)) return 'type';
  if (v && v.constructor?.name === 'PyModule') return 'module';
  if (isFunc(v)) return typeof v === 'function' ? 'builtin_function_or_method' : 'function';
  return 'object';
}

export function truthy(v) {
  v = mixinValue(v);   // IntEnum・StrEnum（ADR-024）
  if (v === null || v === undefined || v === false) return false;
  if (isInt(v)) return v !== 0 && v !== 0n;
  if (isFloat(v)) return v.v !== 0;
  if (isStr(v) || Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return v.keys.length > 0;
  if (v instanceof PyRange) return v.length > 0;
  if (isInstance(v)) {
    const b = callSpecial(v, '__bool__');
    if (b !== undefined) return truthy(b);
    const n = callSpecial(v, '__len__');
    if (n !== undefined) return truthy(n);
  }
  return true;
}

// ── 文字列化（repr / str） ─────────────────────────────────────────────────

/** repr で \x・\u の形にする文字（CPython の str.isprintable() が偽のもの：制御文字・書式文字・サロゲート・私用・未割り当て・空白以外の区切り） */
export const NON_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
const REPR_ESC = { '\\': '\\\\', '\n': '\\n', '\t': '\\t', '\r': '\\r' };

export function strRepr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let body = '';
  for (const ch of s) {
    const n = ch.codePointAt(0);
    if (REPR_ESC[ch] !== undefined) body += REPR_ESC[ch];
    else if (ch === q) body += '\\' + ch;
    else if (ch === ' ' || !NON_PRINTABLE.test(ch)) body += ch;
    else if (n <= 0xff) body += `\\x${n.toString(16).padStart(2, '0')}`;
    else if (n <= 0xffff) body += `\\u${n.toString(16).padStart(4, '0')}`;
    else body += `\\U${n.toString(16).padStart(8, '0')}`;
  }
  return q + body + q;
}

export function repr(v, seen = new Set()) {
  if (v === null || v === undefined) return 'None';
  if (isBool(v)) return v ? 'True' : 'False';
  if (isInt(v)) return String(v);
  if (isFloat(v)) return v.toString();
  if (isStr(v)) return strRepr(v);
  if (v instanceof PyRange || v instanceof PySlice || v instanceof PyIterator || v instanceof PyGenerator || v instanceof PyCoroutine || v instanceof PyTraceback) return v.toString();
  if (typeof v?.pyRepr === 'function') return v.pyRepr(seen);   // asyncio の Task・Future・Queue など（ADR-020）
  if (typeof v === 'function') return v.isType ? `<class '${v.pyName}'>` : `<built-in function ${v.pyName ?? v.name}>`;
  if (isClass(v) && v.mro.some(c => c.isEnumBase)) return `<enum '${v.name}'>`;   // 列挙型（ADR-021）
  if (isClass(v)) return v.builtin ? `<class '${v.moduleName ? `${v.moduleName}.` : ''}${v.name}'>` : `<class '__main__.${v.name}'>`;
  if (isInstance(v)) {
    const r = callSpecial(v, '__repr__');
    if (r !== undefined) return str(r);
    if (isException(v)) return `${v.cls.name}(${[...v.args].map(x => repr(x)).join(', ')})`;
    if (v.cls.builtin && v.cls.moduleName) return `<${v.cls.moduleName}.${v.cls.name} object>`;
    return `<__main__.${v.cls.name} object>`;
  }
  if (v.__type__ === 'JSFunction') return v.isLambda ? '<function <lambda>>' : `<function ${v.wrappedName ?? v.name}>`;   // functools.wraps（ADR-022）
  if (v.__type__ === 'PyProperty') return '<property object>';
  if (v.__type__ === 'PyStaticMethod' || v.__type__ === 'PyClassMethod') {
    return `<${v.__type__ === 'PyStaticMethod' ? 'staticmethod' : 'classmethod'}(${repr(v.fn, seen)})>`;
  }
  if (seen.has(v)) return isDict(v) ? '{...}' : '[...]';
  const ntRepr = namedTupleSpecial(v, '__repr__');   // 名前付きタプルのクラスの __repr__（ADR-023）
  if (ntRepr !== undefined) return str(ntRepr);
  seen.add(v);
  try {
    if (isTuple(v) && v.pyCls) {   // 名前付きタプル：P(x=1, y=2)（ADR-023）
      const { fields } = v.pyCls.mro.find(c => c.namedTuple).namedTuple;
      return `${v.pyCls.name}(${fields.map((f, i) => `${f}=${repr(v[i], seen)}`).join(', ')})`;
    }
    if (isTuple(v)) return v.length === 1 ? `(${repr(v[0], seen)},)` : `(${v.map(x => repr(x, seen)).join(', ')})`;
    if (isFrozenSet(v)) return v.length === 0 ? 'frozenset()' : `frozenset({${v.map(x => repr(x, seen)).join(', ')}})`;   // ADR-039
    if (isSet(v)) return v.length === 0 ? 'set()' : `{${v.map(x => repr(x, seen)).join(', ')}}`;
    if (v.__pydeque__ === true) return `deque([${v.map(x => repr(x, seen)).join(', ')}]${v.maxlen != null ? `, maxlen=${v.maxlen}` : ''})`;
    if (Array.isArray(v)) return `[${v.map(x => repr(x, seen)).join(', ')}]`;
    if (isDict(v) && v.subtype === 'Counter') {   // 数の多い順に並べる（CPython と同じ。ADR-013）
      const order = v.keys.map((k, i) => i).sort((a, b) => (num(v.values[b]) - num(v.values[a])) || a - b);
      return v.keys.length ? `Counter({${order.map(i => `${repr(v.keys[i], seen)}: ${repr(v.values[i], seen)}`).join(', ')}})` : 'Counter()';
    }
    if (isDict(v) && v.subtype === 'defaultdict') {
      return `defaultdict(${v.factory === null ? 'None' : repr(v.factory, seen)}, {${v.keys.map((k, i) => `${repr(k, seen)}: ${repr(v.values[i], seen)}`).join(', ')}})`;
    }
    if (isDict(v)) return `{${v.keys.map((k, i) => `${repr(k, seen)}: ${repr(v.values[i], seen)}`).join(', ')}}`;
  } finally { seen.delete(v); }
  return String(v);
}

export function str(v) {
  if (isStr(v)) return v;
  if (isInstance(v)) {
    const r = callSpecial(v, '__str__');
    if (r !== undefined) return str(r);
    if (isException(v) && !classLookup(v.cls, '__repr__')) return exceptionText(v, str, repr);
  }
  const nt = namedTupleSpecial(v, '__str__');   // 名前付きタプルのクラスの __str__（ADR-023）
  if (nt !== undefined) return str(nt);
  return repr(v);
}

// ── 比較 ──────────────────────────────────────────────────────────────────────

export function pyEq(a, b) {
  a = mixinValue(a);   // IntEnum・StrEnum は値で比べる（ADR-024）
  b = mixinValue(b);
  if (isInstance(a) || isInstance(b)) {
    for (const [x, y] of [[a, b], [b, a]]) {
      const r = callSpecial(x, '__eq__', [y]);
      if (r !== undefined && r !== NOT_IMPLEMENTED) return truthy(r);
    }
    return a === b;
  }
  if (isNum(a) && isNum(b)) {
    if (!isFloat(a) && !isFloat(b)) return intCmp(a, b) === 0;
    return realCmp(a, b) === 0;
  }
  if (a === null || b === null || a === undefined || b === undefined) return (a ?? null) === (b ?? null);
  if (isStr(a) || isStr(b)) return a === b;
  if (isSet(a) || isSet(b)) return isSet(a) && isSet(b) && a.length === b.length && a.every(x => setHas(b, x));
  if (Array.isArray(a) && Array.isArray(b)) {
    if (isTuple(a) !== isTuple(b) || a.length !== b.length) return false;
    return a.every((x, i) => pyEq(x, b[i]));
  }
  if (isDict(a) && isDict(b)) {
    return a.keys.length === b.keys.length
      && a.keys.every((k, i) => dictHas(b, k) && pyEq(a.values[i], dictGet(b, k)));
  }
  if (a instanceof PySlice && b instanceof PySlice) return pyEq(a.start, b.start) && pyEq(a.stop, b.stop) && pyEq(a.step, b.step);
  if (a instanceof PyRange && b instanceof PyRange) return a.length === b.length && (a.length === 0 || (a.start === b.start && (a.length === 1 || a.step === b.step)));
  return a === b;
}

const SPECIAL_CMP = { '<': '__lt__', '>': '__gt__', '<=': '__le__', '>=': '__ge__' };
const REFLECTED = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };

/**
 * a <op> b（< > <= >=）を CPython と同じ手順で比べる：インスタンスなら、その演算子の特殊メソッドを呼び、
 * 定義がない（NotImplemented）なら、反対側の反射した特殊メソッドを呼ぶ（a > b なら b.__lt__(a)）。
 */
export function richCompare(a, b, op, loc) {
  a = mixinValue(a);   // ADR-024
  b = mixinValue(b);
  if (isInstance(a) || isInstance(b)) {
    const r = callSpecial(a, SPECIAL_CMP[op], [b]);
    if (r !== undefined && r !== NOT_IMPLEMENTED) return truthy(r);
    const rr = callSpecial(b, SPECIAL_CMP[REFLECTED[op]], [a]);
    if (rr !== undefined && rr !== NOT_IMPLEMENTED) return truthy(rr);
    throw new PyError('TypeError', `${typeName(a)} と ${typeName(b)} は「${op}」で比べられません`, loc);
  }
  const c = pyCmp(a, b, op, loc);
  return op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0;
}

/** a < b など順序の比較。戻り値は負・0・正（並べ替えなどに使う） */
/** 特殊メソッドが比較を扱わないことを表す値（NotImplemented） */
// どちらも 1 つだけの値なので、トレースに写すときも同じ物のままにする（pySnapshot。画面は repr で書く）
export const NOT_IMPLEMENTED = Object.freeze({ __notImplemented: true, toString: () => 'NotImplemented', pySnapshot: () => NOT_IMPLEMENTED });
/** ...（Ellipsis。ADR-021） */
export const ELLIPSIS = Object.freeze({ __ellipsis: true, toString: () => 'Ellipsis', pySnapshot: () => ELLIPSIS });

export function pyCmp(a, b, op, loc) {
  a = mixinValue(a);   // ADR-024
  b = mixinValue(b);
  if (isInstance(a) || isInstance(b)) {
    const lt = callSpecial(a, '__lt__', [b]);
    if (lt !== undefined && lt !== NOT_IMPLEMENTED) {
      if (truthy(lt)) return -1;
      const gt = callSpecial(b, '__lt__', [a]);
      return gt !== undefined && truthy(gt) ? 1 : 0;
    }
    const gt = callSpecial(b, '__lt__', [a]);
    if (gt !== undefined && gt !== NOT_IMPLEMENTED) return truthy(gt) ? 1 : (pyEq(a, b) ? 0 : -1);
  }
  if (isNum(a) && isNum(b)) {
    if (!isFloat(a) && !isFloat(b)) return intCmp(a, b);
    return realCmp(a, b);
  }
  if (isStr(a) && isStr(b)) return a < b ? -1 : a > b ? 1 : 0;
  if (a instanceof PySlice && b instanceof PySlice) return pyCmp(makeTuple([a.start, a.stop, a.step]), makeTuple([b.start, b.stop, b.step]), op, loc);   // (start, stop, step) の組で比べる（CPython と同じ。ADR-038）
  if (isSeq(a) && isSeq(b) && isTuple(a) === isTuple(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (!pyEq(a[i], b[i])) return pyCmp(a[i], b[i], op, loc);
    }
    return a.length - b.length;
  }
  throw new PyError('TypeError', `${typeName(a)} と ${typeName(b)} は「${op}」で比べられません`, loc);
}

// ── 反復 ──────────────────────────────────────────────────────────────────────

/** for 文や list() などで使う反復。list は Python と同じく、反復中の変更を反映する */
/**
 * v の要素を 1 つずつ出す JS のイテレーター。自作のクラスの __iter__ は、ここを呼んだ時にすぐ呼ぶ（CPython の iter() と同じ時。
 * zip(a, b) は a・b の __iter__ を両方呼んでから __next__ を呼ぶ。台帳 XR-048）
 */
export function iterate(v, loc) {
  v = mixinValue(v);   // StrEnum のメンバーは文字を 1 つずつ（ADR-024）
  if (isInstance(v) && classLookup(v.cls, '__iter__') !== undefined) return iterateIterator(callSpecial(v, '__iter__'), loc);
  return iterateValue(v, loc);
}

function* iterateValue(v, loc) {
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) yield v[i]; return; }
  if (isStr(v)) { yield* v; return; }
  if (v instanceof PyRange) { for (let i = 0; i < v.length; i++) yield v.at(i); return; }
  if (isDict(v)) { for (const k of [...v.keys]) yield k; return; }
  // イテレーターは写さずに参照のまま記録されるので（共通コアの clone）、進めても書き込みの追跡には知らせなくてよい（ADR-016）
  if (v instanceof PyIterator) { for (let r = v.step(); !r.done; r = v.step()) yield r.value; return; }
  // ジェネレーターは 1 つずつ進める（for の本体・list() などと交互に動く。ADR-018）
  if (v instanceof PyGenerator) { for (let r = generatorNext(v, loc); !r.done; r = generatorNext(v, loc)) yield r.value; return; }
  if (isClass(v) && v.enumMembers) { yield* [...v.enumMembers]; return; }   // 列挙型のメンバー（別名を除く。ADR-021）
  if (isInstance(v) && classLookup(v.cls, '__getitem__') !== undefined) {
    // __iter__ がなく __getitem__ があれば、0 から順に添字で取り出し、IndexError（か StopIteration）で終わる（CPython と同じ）
    for (let i = 0; ; i++) {
      let x;
      try { x = callSpecial(v, '__getitem__', [i]); } catch (e) { if (raised(e, 'IndexError') || raised(e, 'StopIteration')) return; throw e; }
      yield x;
    }
  }
  throw new PyError('TypeError', `${typeName(v)} は繰り返し（for など）に使えません`, loc);
}

/** e が Python の例外 name（かその派生）か */
const raised = (e, name) => toPyException(e)?.cls.mro.includes(EXCEPTIONS[name]) ?? false;

/** __next__ を持つ物（組み込みのイテレーター・ジェネレーター・__next__ のある自作のクラスのインスタンス。台帳 XR-048） */
export const isIterator = (v) => v instanceof PyIterator || v instanceof PyGenerator || (isInstance(v) && classLookup(v.cls, '__next__') !== undefined);

/** __iter__ が返した物か確かめる（イテレーターでなければ TypeError。CPython の iter() returned non-iterator） */
export function checkIterResult(it, loc) {
  if (!isIterator(it)) throw new PyError('TypeError', `__iter__() が返した ${typeName(it)} はイテレーターではありません`, loc);
  return it;
}

/** 自作のクラスの __next__ を 1 回呼ぶ（StopIteration なら { done: true }） */
export function instanceNext(it) {
  try { return { done: false, value: callSpecial(it, '__next__') }; } catch (e) { if (raised(e, 'StopIteration')) return { done: true, value: undefined }; throw e; }
}

/** イテレーターを最後まで進める（自作のクラスなら StopIteration が出るまで __next__ を呼ぶ。台帳 XR-048） */
function iterateIterator(it, loc) {
  checkIterResult(it, loc);
  if (!isInstance(it)) return iterateValue(it, loc);
  return (function* () { for (let r = instanceNext(it); !r.done; r = instanceNext(it)) yield r.value; })();
}

export function contains(container, item, loc) {
  container = mixinValue(container);   // ADR-024
  if (isStr(container)) item = mixinValue(item);
  if (isInstance(container)) {
    const r = callSpecial(container, '__contains__', [item]);
    if (r !== undefined) return truthy(r);
  }
  if (isStr(container)) {
    if (!isStr(item)) throw new PyError('TypeError', `文字列の in の左側は文字列でなければなりません（${typeName(item)}）`, loc);
    return container.includes(item);
  }
  if (isDict(container)) return dictHas(container, item, loc);
  // 列挙型：メンバーか、メンバーの値（CPython 3.12。ADR-021）
  if (isClass(container) && container.enumMembers) return container.enumMembers.some(m => m === item || pyEq(m.attrs.value, item));
  if (isSet(container)) return setHas(container, item, loc);
  if (container instanceof PyRange) {
    if (!isNum(item)) return false;
    if (typeof item === 'bigint' || container.isBig) {
      if (isFloat(item) && !Number.isInteger(item.v)) return false;
      const d = BigInt(isFloat(item) ? item.v : big(item)) - BigInt(container.start), s = BigInt(container.step);
      return d % s === 0n && d / s >= 0n && d / s < BigInt(container.exactLength);
    }
    const x = num(item);
    if (!Number.isInteger(x)) return false;
    const i = (x - container.start) / container.step;
    return Number.isInteger(i) && i >= 0 && i < container.length;
  }
  for (const x of iterate(container, loc)) if (pyEq(x, item)) return true;
  return false;
}
