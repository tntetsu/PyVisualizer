/**
 * builtins.js — 組み込み関数とメソッド（Phase 0 スパイク）
 *
 * 組み込み関数は JS の関数 (args, kwargs, ctx) => value として表す。変数の環境（Environment）には入れず、
 * 名前の解決の最後（LEGB の B）でだけ参照するので、変数ビューに print や len が並ぶことはない。
 */
import {
  PyError, PyRange, PySlice, sliceAdjust, makeFloat, makeTuple, makeDict, dictSet, dictGet, dictHas, dictDelete, dictEntries,
  intOp, normInt, makeSet, makeFrozenSet, setLike, isFrozenSet, setAdd, setHas, setDiscard, isSet, NOT_IMPLEMENTED, ELLIPSIS,
  isFloat, isInt, isBool, isNum, isStr, isTuple, isList, isDict, num, typeName,
  truthy, repr, str, pyEq, pyCmp, richCompare, iterate, PyIterator, clearKeys, userHash, hashKey, NON_PRINTABLE,
  PyGenerator, PyCoroutine, generatorResume, checkIterResult, instanceNext, mixinValue, mixinStrValue, instanceDict, refreshInstanceDict,
} from './values.js';

import {
  ObjectClass, EXCEPTIONS, isClass, isInstance, classLookup, callSpecial, makeException, PyRaise,
  invoke, isStaticMethod, isClassMethod, isProperty, makeProperty, isCallable,
} from './objects.js';
import { sign, signAll } from './signatures.js';   // 引数の決まり（ADR-049）
import { splitText, rsplitText, splitLines, replaceText, findText, rfindText, countText, matchAt, sliceBounds, titleText, capitalizeText, swapCaseText } from './text.js';
import { isModule } from './modules.js';
import { missingAttr, missingInModule } from './unsupported.js';   // まだ対応していない名前と書き間違いを見分ける（ADR-051）
import { hasSpecial, asIndex, intFrom, asFloat, isAttributeError, makeObjectMethods } from './special.js';   // 特殊メソッド（ADR-052）
import { OBJECT_DIR, TYPE_DIR, EXCEPTION_DIR } from './dir-names.js';   // dir() の名前の表（CPython 3.12。ADR-036）
import { noteHeapWrite } from 'js-interpreter/core';   // 書き込みの追跡（ADR-016。共通コア）
import { COUNTER_METHODS, DEQUE_METHODS, isDeque, counterBinop } from './lib/collections.js';
import { checkFrozen, isEnumMember } from './lib/classlib.js';
import { namedTupleField, namedTupleSetAttr } from './lib/namedtuple.js';
import { isCachedProperty, isSingleDispatchMethod } from './lib/functools.js';

const def = (name, fn) => { fn.pyName = name; return fn; };
/** 組み込みの型（int・str など）。isinstance の型に使え、repr は <class 'int'> */
const defType = (name, fn) => { def(name, fn); fn.isType = true; return fn; };

/** 組み込みの型の名前 → その型の値か */
const TYPE_TESTS = {
  int: (v) => isInt(v) || isBool(v) || v?.cls?.enumMixin === 'int', bool: isBool, float: isFloat, str: (v) => isStr(v) || v?.cls?.enumMixin === 'str',   // IntEnum・StrEnum（ADR-024）
  list: (v) => isList(v) && !isDeque(v), tuple: isTuple, dict: isDict, set: (v) => isSet(v) && !isFrozenSet(v), frozenset: isFrozenSet, object: () => true, slice: (v) => v instanceof PySlice,
  // collections（ADR-013）
  Counter: (v) => isDict(v) && v.subtype === 'Counter', defaultdict: (v) => isDict(v) && v.subtype === 'defaultdict', deque: isDeque,
};

/** isinstance(v, t)。t はクラス・組み込みの型・それらのタプル */
function isInstanceOf(v, t, loc) {
  if (isTuple(t)) return t.some(x => isInstanceOf(v, x, loc));
  if (isClass(t)) {
    if (t === ObjectClass) return true;
    if (isTuple(v) && v.pyCls) return v.pyCls.mro.includes(t);   // 名前付きタプル（ADR-023）
    return isInstance(v) && v.cls.mro.includes(t);
  }
  if (typeof t === 'function' && t.isType) return TYPE_TESTS[t.pyName]?.(v) ?? false;
  throw new PyError('TypeError', 'isinstance() の 2 番目の引数は、クラスか型（またはそのタプル）です', loc);
}

/** 値としての int を正確に取り出す（調べ方と文面は toInt と同じ） */
function exactInt(v0, loc, what) {
  const v = asIndex(v0, loc);
  const n = toInt(v, loc, what);
  return isInt(v) ? v : n;
}

/** 位置や個数に使う int を JS の number で取り出す（大きすぎる値は近似になるが、範囲外として扱われる） */
function toInt(v0, loc, what = 'int') {
  const v = asIndex(v0, loc);
  if (isInt(v) || isBool(v)) return num(v);
  throw new PyError('TypeError', `${what} には整数が必要です（${typeName(v)} が渡されました）`, loc);
}

/** 銀行家の丸め（Python の round と同じく、ちょうど半分なら偶数へ） */
function roundHalfEven(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** round(整数, n)：n が負なら 10 の -n 乗の倍数に、ちょうど半分なら偶数へ（CPython と同じ） */
function roundInt(v, n) {
  const x = intOp('+', 0, v);
  if (n >= 0) return x;
  const X = BigInt(x);
  if (-n > String(X).length) return 0;   // 桁の数より大きい丸めは 0（大きな累乗を作らない）
  const p = 10n ** BigInt(-n), neg = X < 0n, a = neg ? -X : X;
  let q = a / p;
  const twice = (a % p) * 2n;
  if (twice > p || (twice === p && q % 2n === 1n)) q += 1n;
  return normInt(neg ? -q * p : q * p);
}

/**
 * round(x, n)：double の正確な 10 進展開（toFixed(100)）で丸める。CPython と同じく
 * round(2.675, 2) は 2.67（2.675 の実際の値は 2.67499…）、ちょうど半分なら偶数へ。
 */
function roundDigits(x, n) {
  if (!Number.isFinite(x)) return x;
  if (n < 0) { const p = 10 ** -n; return roundHalfEven(x / p) * p; }
  const neg = x < 0;
  const exact = Math.abs(x).toFixed(100);
  const [ip, fp] = exact.split('.');
  const keep = ip + fp.slice(0, n), rest = fp.slice(n);
  let digits = BigInt(keep);
  const half = rest[0] > '5' || (rest[0] === '5' && /[1-9]/.test(rest.slice(1)));
  const tie = rest[0] === '5' && !/[1-9]/.test(rest.slice(1));
  if (half || (tie && digits % 2n === 1n)) digits += 1n;
  const s = digits.toString().padStart(n + 1, '0');
  const v = Number(n > 0 ? `${s.slice(0, -n)}.${s.slice(-n)}` : s);
  return neg ? -v : v;
}

function sortItems(items, kwargs, ctx) {
  const keyFn = kwargs.key ?? null;
  const keyed = items.map(v => ({ v, k: keyFn === null ? v : ctx.call(keyFn, [v]) }));
  // reverse=True は CPython と同じく、逆にしてから安定に並べ、また逆にする（同じ値の要素は元の順のまま）
  const rev = truthy(kwargs.reverse ?? false);
  if (rev) keyed.reverse();
  keyed.sort((a, b) => pyCmp(a.k, b.k, '<', ctx.loc));
  if (rev) keyed.reverse();
  return keyed.map(x => x.v);
}

function minMax(name, sign) {
  return def(name, (args, kwargs, ctx) => {
    const items = args.length === 1 ? [...iterate(args[0], ctx.loc)] : args;
    if (args.length > 1 && kwargs.default !== undefined) throw new PyError('TypeError', `${name}() に値を 2 個以上渡すときは、default を指定できません`, ctx.loc);
    if (items.length === 0 && kwargs.default !== undefined) return kwargs.default;
    if (items.length === 0) throw new PyError('ValueError', `${name}() に空の並びが渡されました`, ctx.loc);
    const keyFn = kwargs.key ?? null;
    let best = items[0], bestK = keyFn ? ctx.call(keyFn, [best]) : best;
    for (const v of items.slice(1)) {
      const k = keyFn ? ctx.call(keyFn, [v]) : v;
      // CPython と同じく、max は「k > 最大」、min は「k < 最小」で比べる
      if (richCompare(k, bestK, sign > 0 ? '>' : '<', ctx.loc)) { best = v; bestK = k; }
    }
    return best;
  });
}

/**
 * 書式指定（f 文字列・format()・str.format）。CPython の文法 [[fill]align][sign][#][0][width][grouping][.precision][type]
 * の主要部分（type：b c d e E f F g G n o s x X %。ADR-011 で整理）
 */
// ── 小数の正確な丸め（CPython と同じく、2 進の正確な値を偶数への丸めで 10 進にする。ADR-011） ──

/** 有限の x ≥ 0 を、x = m × 2^e（m・e は BigInt）に分ける */
function decompose(x) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const expBits = Number((bits >> 52n) & 0x7ffn);
  const frac = bits & ((1n << 52n) - 1n);
  return expBits === 0 ? { m: frac, e: -1074n } : { m: frac | (1n << 52n), e: BigInt(expBits - 1075) };
}

/** round(x × 10^k) を偶数への丸めで正確に求める（x ≥ 0、k は負でもよい） */
function scaledRound(x, k) {
  const { m, e } = decompose(x);
  let num = m, den = 1n;
  if (e >= 0n) num <<= e; else den <<= -e;
  if (k >= 0) num *= 10n ** BigInt(k); else den *= 10n ** BigInt(-k);
  const q = num / den, r2 = (num % den) * 2n;
  return r2 > den || (r2 === den && q % 2n === 1n) ? q + 1n : q;
}

/** 固定小数点で小数 p 桁（x ≥ 0） */
function toFixedEven(x, p) {
  const n = scaledRound(x, p).toString().padStart(p + 1, '0');
  return p > 0 ? `${n.slice(0, -p)}.${n.slice(-p)}` : n;
}

/** 指数表記で小数 p 桁（x ≥ 0）。指数は 2 桁以上（1.50e+02） */
function toExpEven(x, p) {
  if (x === 0) return `${(0).toFixed(p)}e+00`;
  let e10 = Math.floor(Math.log10(x));
  let n = scaledRound(x, p - e10);
  if (n >= 10n ** BigInt(p + 1)) { e10++; n = scaledRound(x, p - e10); }
  else if (n < 10n ** BigInt(p)) { e10--; n = scaledRound(x, p - e10); }
  const d = n.toString();
  const mant = p > 0 ? `${d[0]}.${d.slice(1)}` : d;
  return `${mant}e${e10 < 0 ? '-' : '+'}${String(Math.abs(e10)).padStart(2, '0')}`;
}

/** 書式のエラーに出す型の名前（CPython の型の名前：C で書かれた datetime・re の型・deque はモジュールの名前が付く。ADR-043） */
function formatTypeName(v) {
  if (isDeque(v)) return 'collections.deque';
  return typeName(v);
}

export function formatValue(v, spec, loc) {
  // __format__ を持つインスタンス（自作のクラス・datetime・IntEnum など）は、書式指定が空でも __format__ に任せる（ADR-043）
  if (isInstance(v)) {
    const r = callSpecial(v, '__format__', [spec]);
    if (r !== undefined) {
      if (!isStr(r)) throw new PyError('TypeError', `__format__ は文字列を返します（${typeName(r)} が返されました）`, loc);
      return r;
    }
  }
  if (!spec) return str(v);
  v = mixinStrValue(v);   // IntEnum・StrEnum（ADR-024）
  // 列挙型のメンバー：str() の C.RED に書式を当てる（CPython 3.12 の Enum.__format__。ADR-029）
  if (isInstance(v) && (v.cls.enumMixin || isEnumMember(v))) v = str(v);
  const isNumber = isNum(v);
  // 数・文字列でない値（None・リスト・__format__ のないインスタンスなど）は、書式指定を受け付けない（object.__format__。ADR-043）
  if (!isNumber && !isStr(v)) throw new PyError('TypeError', `${formatTypeName(v)} の値に書式指定「${spec}」は付けられません`, loc);
  const tn = typeName(v);
  const m = spec.match(/^(?:(.)?([<>=^]))?([+\- ])?(z)?(#)?(0)?(\d*)([,_])?(?:\.(\d+))?(.?)$/s);
  if (!m) throw new PyError('ValueError', `書式指定「${spec}」は ${tn} の値に使えない形です`, loc);
  const [, fill0, align0, sign0, zneg, alt, zero, width, grouping, prec, type] = m;
  const sign = sign0 ?? '-';
  const p = prec === undefined ? undefined : Number(prec);
  const isIntValue = isInt(v) || isBool(v);
  // 桁区切りの検査は、型の検査より先（CPython の書式指定の読み取りと同じ順）
  if (grouping) {
    const t = type || (isStr(v) ? 's' : '');
    const ok = 'defgEGF%'.includes(t) || (grouping === '_' && 'boxX'.includes(t));
    if (!ok) throw new PyError('ValueError', `書式「${t}」に桁区切り「${grouping}」は付けられません`, loc);
  }
  const known = type === '' || 'bcdeEfFgGnosxX%'.includes(type);
  if (!known || (isStr(v) && type !== 's' && type !== '') || (!isStr(v) && type === 's')
    || (isFloat(v) && type !== '' && 'bcdoxX'.includes(type))) {
    throw new PyError('ValueError', `書式「${type}」は ${tn} の値には使えません`, loc);
  }
  if (isStr(v)) {
    if (sign0) throw new PyError('ValueError', '文字列の書式に符号は付けられません', loc);
    if (zneg) throw new PyError('ValueError', '文字列の書式に z は付けられません', loc);
    if (alt) throw new PyError('ValueError', '文字列の書式に # は付けられません', loc);
    if (align0 === '=') throw new PyError('ValueError', '文字列の書式に「=」の揃えは使えません', loc);
  }
  let body, prefix = '', negative = false;
  if (isStr(v)) {
    body = str(v);
    if (p !== undefined) body = [...body].slice(0, p).join('');
  } else if ('bcdoxX'.includes(type) && type !== '' || ((type === '' || type === 'n') && isIntValue)) {
    if (p !== undefined) throw new PyError('ValueError', `整数の書式に精度（.${p}）は指定できません`, loc);
    if (zneg) throw new PyError('ValueError', '整数の書式に z は付けられません', loc);
    if (type === 'c' && sign0) throw new PyError('ValueError', '整数の書式「c」に符号は付けられません', loc);
    if (type === 'c' && alt) throw new PyError('ValueError', '整数の書式「c」に # は付けられません', loc);
    const b = BigInt(isBool(v) ? num(v) : v);
    negative = b < 0n;
    const a = negative ? -b : b;
    if (type === 'c') {
      if (negative || a > 0x10FFFFn) throw new PyError('OverflowError', `書式「c」に使える文字の番号の範囲外です（${b}）`, loc);
      body = String.fromCodePoint(Number(a));
    }
    else {
      const base = { b: 2, o: 8, x: 16, X: 16 }[type] ?? 10;
      body = a.toString(base);
      if (type === 'X') body = body.toUpperCase();
      if (alt && base !== 10) prefix = { 2: '0b', 8: '0o', 16: type === 'X' ? '0X' : '0x' }[base];
    }
  } else {
    let x = num(v) * (type === '%' ? 100 : 1);
    negative = x < 0 || Object.is(x, -0);
    x = Math.abs(x);
    const t = type === '' || type === 'n' ? 'g' : type;
    if (!Number.isFinite(x)) body = Number.isNaN(x) ? 'nan' : 'inf';
    else if ('fF%'.includes(t)) body = toFixedEven(x, p ?? 6) + (alt && p === 0 ? '.' : '');   // # は小数点を残す（3.）
    else if ('eE'.includes(t)) body = alt && p === 0 ? toExpEven(x, 0).replace('e', '.e') : toExpEven(x, p ?? 6);
    else {   // g・G・型なし（型なしは、精度がなければ str と同じ）
      if (type === '' && p === undefined) {
        body = str(makeFloat(x));
        if (alt && !body.includes('.')) body = body.replace(/(e|$)/, '.$1');   // # は小数点を残す（1e20 → 1.e+20）
      }
      else {
        const P = p === undefined ? 6 : Math.max(p, 1);
        const exp = x === 0 ? 0 : Number(toExpEven(x, P - 1).split('e')[1]);
        // 型なしは、指数が精度 − 1 以上なら指数表記（100.0 を .3 → 1e+02）。g は精度以上で指数表記
        if (exp >= -4 && exp < (type === '' ? P - 1 : P)) {
          body = toFixedEven(x, Math.max(P - 1 - exp, 0));
          if (!alt) body = body.includes('.') ? body.replace(/\.?0+$/, '') : body;
          else if (!body.includes('.')) body += '.';
          if (type === '' && !body.includes('.') && !alt) body += '.0';
        } else {
          body = toExpEven(x, P - 1);
          if (!alt) body = body.replace(/\.?0+e/, 'e');
        }
      }
    }
    if ('EFG'.includes(t)) body = body.toUpperCase();
    if (t === '%') body += '%';
    // z：丸めて 0 になった負の数の符号を落とす（f"{-0.001:z.2f}" は 0.00。ADR-043）
    if (zneg && negative && Number.isFinite(x) && !/[1-9]/.test(body.replace(/e.*$/i, ''))) negative = false;
  }
  const signStr = isNumber && type !== 'c' && type !== 's' ? (negative ? '-' : sign === '+' ? '+' : sign === ' ' ? ' ' : '') : '';
  const w = Number(width || 0);
  const align = align0 ?? (zero && isNumber ? '=' : isNumber ? '>' : '<');
  // 幅の前の 0 は、埋める文字を書いていなければ「0 で埋める」。そろえ方を書いても同じ（f"{5:>05b}" は 00101。台帳 XR-081）
  const fill = fill0 ?? (zero ? '0' : ' ');
  if (grouping) {
    const every = 'boxX'.includes(type) && type !== '' ? 4 : 3;
    const digit = type === 'x' || type === 'X' ? '[0-9a-fA-F]' : '[0-9]';   // 小数の指数の e を数字に数えない
    const group = (d) => d.replace(new RegExp(`\\B(?=(${digit}{${every}})+(?!${digit}))`, 'g'), grouping);
    body = body.replace(new RegExp(`^${digit}+`), (d) => {
      let g = group(d);
      // 0 で埋めるときは、埋めた 0 にも桁区切りを入れる（f"{7:09,}" は 0,000,007。幅を 1 つ超えることがある）
      if (fill === '0' && align === '=') {
        const min = w - [...signStr + prefix].length - ([...body].length - d.length);
        while (g.length < min) { d = '0' + d; g = group(d); }
      }
      return g;
    });
  }
  const core = signStr + prefix + body;
  const n = Math.max(0, w - [...core].length);
  if (align === '=') return signStr + prefix + fill.repeat(n) + body;
  if (align === '>') return fill.repeat(n) + core;
  if (align === '<') return core + fill.repeat(n);
  return fill.repeat(Math.floor(n / 2)) + core + fill.repeat(Math.ceil(n / 2));
}

/**
 * 文字列の % 書式（printf 形式）。fmt % args。
 * 対応：%[-+ 0][幅][.精度](d i s r f F e E g G x X o c %)。%(名前)s の形は未対応。
 */
export function percentFormat(fmt, args, loc, getItem = null) {
  const list = isTuple(args) ? [...args] : [args];
  // 辞書（と __getitem__ を持つ物・リスト）なら %(名前)s で引ける（CPython：タプル・文字列でない mapping。ADR-037）
  const mapping = !isTuple(args) && !isStr(args) && (isDict(args) || isList(args) || (isInstance(args) && classLookup(args.cls, '__getitem__') !== undefined));
  let k = 0;
  const next = () => {
    if (k >= list.length) throw new PyError('TypeError', '% 書式に対して値が足りません', loc);
    return list[k++];
  };
  const lookup = (name) => {
    if (!mapping) throw new PyError('TypeError', '%(名前)s の形の書式には辞書が必要です', loc);
    k = Infinity;   // 名前で引いた後は、名前のない % は値を取れない（CPython と同じ）
    return isInstance(args) ? callSpecial(args, '__getitem__', [name]) : getItem(args, name, loc);
  };
  // %(名前) の名前の中の丸括弧は、対になっていれば名前に含める（CPython：'%(a(b))s'）
  const out = fmt.replace(/%(\((?:[^()]|\([^()]*\))*\))?([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?([diouxXeEfFgGcrsa%])/g, (all, key, flags, width, prec, type) => {
    const fromKey = key ? lookup(key.slice(1, -1)) : undefined;
    if (type === '%') return '%';
    if (width === '*') width = String(num(next()));
    if (prec === '*') prec = String(num(next()));
    const v0 = key ? fromKey : next();
    // IntEnum・StrEnum は値で（%r だけは <P.HIGH: 3>。ADR-024）。class C(str, Enum) の %s は C.RED（ADR-029）
    const v = type === 'r' || type === 'a' ? v0 : type === 's' ? mixinStrValue(v0) : mixinValue(v0);
    let s;
    // 整数：精度は桁の数の下限（%.3d は 005）。接頭辞は符号の後
    const intDigits = (t, prefix = '') => `${t[0] === '-' ? '-' : ''}${prefix && type === 'o' ? '0o' : prefix}${t.replace('-', '').padStart(Number(prec ?? 0), '0')}`;
    switch (type) {
      case 'd': case 'i': case 'u':
        if (!isNum(v)) throw new PyError('TypeError', `%${type} には数が必要です（${typeName(v)} が渡されました）`, loc);
        s = String(isFloat(v) ? Math.trunc(v.v) : num(v) === v ? v : num(v));
        if (typeof v === 'bigint') s = String(v);
        s = intDigits(s);
        break;
      case 'x': case 'X': case 'o': {
        if (!(isInt(v) || isBool(v))) throw new PyError('TypeError', `%${type} には整数が必要です（${typeName(v)} が渡されました）`, loc);
        const b = BigInt(isBool(v) ? num(v) : v);
        s = (b < 0n ? '-' : '') + (b < 0n ? -b : b).toString(type === 'o' ? 8 : 16);
        s = intDigits(s, flags.includes('#') ? '0x' : '');   // %#x・%#o の 0x・0o（前は捨てていた。ADR-051）
        if (type === 'X') s = s.toUpperCase();
        break;
      }
      case 'e': case 'E': case 'f': case 'F': case 'g': case 'G': {
        if (!isNum(v)) throw new PyError('TypeError', `%${type} には数が必要です（${typeName(v)} が渡されました）`, loc);
        // format() の書式指定と同じ規則（%g の指数表記・%.0f の偶数への丸め。以前は JS の toPrecision などで、'%g' % 1234567.0 が 1234570 になった）
        s = formatValue(v, `${flags.includes('#') ? '#' : ''}.${prec ?? 6}${type}`, loc);
        break;
      }
      case 'c': s = isStr(v) ? v : String.fromCodePoint(num(v)); break;
      case 'r': case 'a': s = repr(v); break;
      default: s = str(v); if (prec !== undefined) s = s.slice(0, Number(prec));
    }
    if (/[+ ]/.test(flags) && /^[\da-fA-F]/.test(s) && 'diuxXoeEfFgG'.includes(type)) s = (flags.includes('+') ? '+' : ' ') + s;
    const w = Number(width ?? 0);
    if (s.length < w) {
      if (flags.includes('-')) s = s.padEnd(w);
      else if (flags.includes('0') && 'diuxXoeEfFgG'.includes(type)) {
        const head = s.match(/^[-+ ]?(?:0[xXo])?/)[0];   // 符号と 0x の後を 0 で埋める
        s = head + s.slice(head.length).padStart(w - head.length, '0');
      }
      else s = s.padStart(w);
    }
    return s;
  });
  if (k < list.length && isTuple(args) && !mapping) throw new PyError('TypeError', '% 書式に対して値が多すぎます', loc);
  return out;
}


// ── ADR-011 で足した組み込み関数の部品 ─────────────────────────────────────────

/** int("ff", 16)。基数 0 は接頭辞（0x・0o・0b）から決める */
function parseIntBase(s, base, loc) {
  if (base !== 0 && (base < 2 || base > 36)) throw new PyError('ValueError', 'int() の基数は 2〜36 か 0 にします', loc);
  let t = s.trim().replace(/_/g, '').toLowerCase();
  const neg = t.startsWith('-');
  if (t[0] === '-' || t[0] === '+') t = t.slice(1);
  const prefixes = { 16: '0x', 8: '0o', 2: '0b' };
  if (base === 0) {
    const p = Object.entries(prefixes).find(([, pre]) => t.startsWith(pre));
    base = p ? Number(p[0]) : 10;
  }
  if (prefixes[base] && t.startsWith(prefixes[base])) t = t.slice(2);
  const digits = '0123456789abcdefghijklmnopqrstuvwxyz'.slice(0, base);
  if (t === '' || [...t].some(ch => !digits.includes(ch))) {
    throw new PyError('ValueError', `${repr(s)} は ${base} 進数の整数に変換できません`, loc);
  }
  let r = 0n;
  for (const ch of t) r = r * BigInt(base) + BigInt(digits.indexOf(ch));
  return normInt(neg ? -r : r);
}

/** a の mod m での逆元（なければ null） */
function modInverse(a, m) {
  let [r0, r1, s0, s1] = [a, m, 1n, 0n];
  while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  return r0 === 1n ? ((s0 % m) + m) % m : null;
}

/** hex()・bin()・oct() */
function radix(v0, base, prefix, loc) {
  const v = asIndex(v0, loc);
  if (!(isInt(v) || isBool(v))) throw new PyError('TypeError', `${typeName(v)} には整数が必要です（${typeName(v)} が渡されました）`, loc);
  const b = BigInt(isBool(v) ? num(v) : v);
  return (b < 0n ? '-' : '') + prefix + (b < 0n ? -b : b).toString(base);
}

/** id()：オブジェクトごとに決まった番号（CPython のアドレスとは違う）。
 *  番号の表は実行の状態 rt に持たせ、実行ごとに数え直す（同じプログラムは何度実行しても同じ数。台帳 XR-017） */
function objectId(v, rt) {
  rt.ids ??= { objects: new WeakMap(), primitives: new Map(), next: 0 };
  const isObj = v !== null && (typeof v === 'object' || typeof v === 'function');
  const table = isObj ? rt.ids.objects : rt.ids.primitives;
  const key = isObj ? v : `${typeof v}:${String(v)}`;
  if (!table.has(key)) table.set(key, 4_300_000_000 + 16 * rt.ids.next++);
  return table.get(key);
}

/** hash()：int・bool・整数の float は CPython と同じ値。変更できる値は TypeError */
function pyHash(v, loc) {
  v = mixinValue(v);   // IntEnum・StrEnum のメンバーは値と同じ hash（ADR-024）
  if (isList(v) || isDict(v) || (isSet(v) && !isFrozenSet(v))) throw new PyError('TypeError', `${typeName(v)} は辞書のキーに使えません（unhashable type: '${typeName(v)}'）`, loc);
  if (isFrozenSet(v)) {   // 要素の順によらない値（ADR-039。CPython とは値が違う）
    const key = hashKey(v, loc);
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
    return h === -1 ? -2 : h;
  }
  if (isBool(v)) return num(v);
  if (isInt(v)) {
    const M = (1n << 61n) - 1n;
    const b = BigInt(v);
    const h = (b < 0n ? -((-b) % M) : b % M);
    return normInt(h === -1n ? -2n : h);
  }
  if (isFloat(v) && Number.isInteger(v.v)) return pyHash(normInt(BigInt(v.v)), loc);
  if (isTuple(v) && v.pyCls) return pyHash(makeTuple(v), loc);   // 名前付きタプルは同じ要素の tuple と同じ値（ADR-023）
  // インスタンス：利用者の __hash__ の値。__eq__ だけを書いたクラスは TypeError（ADR-017）。既定は同じ物ごとの番号（CPython はアドレスから）
  if (isInstance(v) && !v.cls.valueKey) {
    const h = userHash(v, loc);
    if (h !== null) return h;
    return Number(String(hashKey(v, loc)).slice(2));
  }
  const s = repr(v);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

/** getattr などの属性の名前（文字列でなければ TypeError。CPython と同じ） */
function attrName(name, loc) {
  if (!isStr(name)) throw new PyError('TypeError', `属性の名前は文字列でなければなりません（${typeName(name)} が渡されました）`, loc);
  return name;
}

/** exit()・quit()：SystemExit を送出する（捕まえられなければ、そこで実行を終える） */
export function exitProgram(args, ctx) {
  const exc = makeException(EXCEPTIONS.SystemExit, args.length ? [args[0]] : []);
  throw new PyRaise(exc, ctx.loc, 'SystemExit');
}

/** "{} {name} {0:.2f} {!r}".format(...)（ADR-011） */
function strFormat(fmt, args, kwargs, loc) {
  let auto = 0;
  return fmt.replace(/\{\{|\}\}|\{([^{}!:]*)(?:!([rsa]))?(?::([^{}]*))?\}/g, (all, field, conv, spec) => {
    if (all === '{{') return '{';
    if (all === '}}') return '}';
    const m = field.match(/^([^.[]*)(.*)$/);
    const head = m[1];
    let v;
    if (head === '') v = args[auto++];
    else if (/^\d+$/.test(head)) v = args[Number(head)];
    else {
      if (!Object.prototype.hasOwnProperty.call(kwargs, head)) throw new PyError('KeyError', `書式の名前 ${repr(head)} に対応する引数がありません`, loc);
      v = kwargs[head];
    }
    if (v === undefined) throw new PyError('IndexError', `書式の {} に対して引数が足りません`, loc);
    for (const [, attr, key] of m[2].matchAll(/\.(\w+)|\[([^\]]*)\]/g)) {
      v = attr !== undefined ? getAttr(v, attr, loc) : (isDict(v) ? dictGet(v, /^\d+$/.test(key) ? Number(key) : key, loc) : v[Number(key)]);
    }
    if (conv === 'r' || conv === 'a') v = repr(v); else if (conv === 's') v = str(v);
    return formatValue(v, spec ?? '', loc);
  });
}

const stripChars = (c) => `[${escRe(c)}]`;
const padTo = (s, w, fill, where) => {
  const n = Math.max(0, w - [...s].length);
  if (where === 'left') return fill.repeat(n) + s;
  if (where === 'right') return s + fill.repeat(n);
  // center：CPython と同じく、余りが奇数なら幅が奇数のときに左を多くする
  const left = Math.floor(n / 2) + (n & w & 1);
  return fill.repeat(left) + s + fill.repeat(n - left);
};

// ── 文字列のメソッドの引数（ADR-049） ──
/** 探す文字列（文字列でなければ TypeError。JS の indexOf は数も文字列にして探すので、黙って違う答えになる） */
function strArg(v0, loc) {
  const v = mixinValue(v0);   // StrEnum のメンバーも（ADR-024）
  if (!isStr(v)) throw new PyError('TypeError', `文字列を渡します（${typeName(v)} が渡されました）`, loc);
  return v;
}
/** 空でない区切り文字 */
function sepArg(v, loc) {
  const sep = strArg(v, loc);
  if (sep === '') throw new PyError('ValueError', '区切り文字に空の文字列は使えません', loc);
  return sep;
}
/** split・rsplit の [区切り（None は空白）, 回数（負なら制限なし）] */
function splitArgs([sep0 = null, max = -1], loc) {
  const sep = mixinValue(sep0);
  if (sep !== null && !isStr(sep)) throw new PyError('TypeError', `区切り文字には文字列か None を渡します（${typeName(sep)} が渡されました）`, loc);
  const n = toInt(max, loc);
  return [sep === null ? null : sepArg(sep, loc), n < 0 ? Infinity : n];
}
/** find・count などの [探す文字列, 始まり, 終わり] */
const findArgs = (s, [x, start = null, stop = null], loc) => [strArg(x, loc), ...boundsOf(s.length, start, stop, loc)];
function boundsOf(n, start, stop, loc) {
  const at = (v) => {
    if (v === null || isInt(v) || isBool(v)) return v === null ? null : num(v);
    throw new PyError('TypeError', 'スライスの位置には整数か None を書きます', loc);
  };
  return sliceBounds(n, at(start), at(stop));
}
function foundAt(i, x, loc) {
  if (i < 0) throw new PyError('ValueError', `文字列の中に ${repr(x)} が見つかりません`, loc);
  return i;
}
/** startswith・endswith：文字列か、文字列のタプル（どれかに合えばよい） */
function affixMatch(name, s, [x0, start = null, stop = null], loc) {
  const x = mixinValue(x0);
  if (!isStr(x) && !isTuple(x)) throw new PyError('TypeError', `${name}() の最初の引数には、文字列か文字列のタプルを渡します（${typeName(x)} が渡されました）`, loc);
  const [from, to] = boundsOf(s.length, start, stop, loc);
  return (isStr(x) ? [x] : [...x]).some(p0 => {
    const p = mixinValue(p0);
    if (!isStr(p)) throw new PyError('TypeError', `${name}() のタプルには文字列だけを入れます（${typeName(p)} が入っています）`, loc);
    return matchAt(s, p, from, to, name === 'endswith');
  });
}
/** strip などの取り除く文字（None は空白） */
function stripArg(name, v0 = null, loc) {
  const v = mixinValue(v0);
  if (v !== null && !isStr(v)) throw new PyError('TypeError', `${name}() の引数には文字列か None を渡します`, loc);
  return v;
}
/** center・ljust・rjust の [幅, 埋める文字] */
function padArgs([w, fill0 = ' '], loc) {
  const fill = mixinValue(fill0);
  if (!isStr(fill)) throw new PyError('TypeError', `埋める文字には文字列を渡します（${typeName(fill)} が渡されました）`, loc);
  if ([...fill].length !== 1) throw new PyError('TypeError', '埋める文字は 1 文字にします', loc);
  return [toInt(w, loc), fill];
}

export const BUILTINS = {
  print: def('print', (args, kwargs, ctx) => {
    for (const k of ['sep', 'end']) {
      const v = mixinValue(kwargs[k] ?? null);
      if (v !== null && !isStr(v)) throw new PyError('TypeError', `print() の ${k} には文字列か None を渡します（${typeName(v)} が渡されました）`, ctx.loc);
    }
    const sep = str(kwargs.sep ?? ' ');
    const end = str(kwargs.end ?? '\n');
    const file = kwargs.file ?? null;
    if (file !== null) {   // file=sys.stderr など：CPython と同じく、値・区切り・終わりを 1 つずつ file.write() に渡す（ADR-049）
      const write = getAttr(file, 'write', ctx.loc);
      args.forEach((a, i) => { if (i) ctx.call(write, [sep]); ctx.call(write, [str(a)]); });
      ctx.call(write, [end]);
      return null;
    }
    ctx.rt.recorder?.write(args.map(str).join(sep) + end);   // 改行のない出力も断片として記録する（joinConsoleLines で行にまとめられる）
    return null;
  }),
  len: def('len', (args, _k, ctx) => {
    const v = args[0];
    if (isInstance(v)) {
      const n = callSpecial(v, '__len__');
      if (n !== undefined) return n;
    }
    if (isStr(v) || Array.isArray(v)) return v.length;
    if (isDict(v)) return v.keys.length;
    if (v instanceof PyRange) {
      const n = v.exactLength;
      if (n >= 2n ** 63n) throw new PyError('OverflowError', '長さが大きすぎます（len() は 2**63 未満の長さだけを返せます）', ctx.loc);
      return n;
    }
    if (isClass(v) && v.enumMembers) return v.enumMembers.length;   // 列挙型のメンバーの数（ADR-021）
    throw new PyError('TypeError', `${typeName(v)} には len() を使えません`, ctx.loc);
  }),
  range: def('range', (args, _k, ctx) => {
    const n = args.map(a => exactInt(a, ctx.loc, 'range()'));
    if (n.length === 1) return new PyRange(0, n[0], 1);
    if (n[2] === 0) throw new PyError('ValueError', 'range() の step に 0 は使えません', ctx.loc);
    return new PyRange(n[0], n[1], n[2] ?? 1);
  }),
  // slice(stop)・slice(start, stop[, step])（ADR-038）。位置の型は使うときに調べる（CPython と同じ。slice(1, 2.5) も作れる）
  slice: defType('slice', (args) => {
    return args.length === 1 ? new PySlice(null, args[0], null) : new PySlice(args[0], args[1], args[2] ?? null);
  }),
  abs: def('abs', (args, _k, ctx) => {
    if (isInstance(args[0])) { const r = callSpecial(args[0], '__abs__'); if (r !== undefined) return r; }
    if (!isNum(args[0])) throw new PyError('TypeError', `${typeName(args[0])} には abs() を使えません`, ctx.loc);
    return isFloat(args[0]) ? makeFloat(Math.abs(args[0].v)) : (num(args[0]) < 0 ? intOp('-', 0, args[0]) : intOp('+', 0, args[0]));
  }),
  min: minMax('min', -1),
  max: minMax('max', 1),
  sum: def('sum', (args, _k, ctx) => {
    let acc = args[1] ?? 0;
    if (isStr(acc)) throw new PyError('TypeError', "sum() では文字列を足せません（''.join(並び) を使います）", ctx.loc);
    // 小数になってからは、CPython 3.12 と同じく誤差を補正して足す（Neumaier の方法。sum([0.1] * 10) は 1.0）。
    // 補正するのは小数を足すときだけで、整数を足すときはそのまま（CPython と同じ）
    let c = 0;
    for (const v0 of iterate(args[0], ctx.loc)) {
      const v = mixinValue(v0);   // IntEnum のメンバー（ADR-024）
      // 数でないもの（初めの値にリスト・タプル、__add__ のある自作のクラス）は、+ と同じ決まりで足す（sum([[1], [2]], []) は [1, 2]。台帳 XR-081）
      if (!isNum(v) || !isNum(acc)) { acc = ctx.binop('+', acc, v0); continue; }
      if (!isFloat(acc)) { acc = isFloat(v) ? makeFloat(num(acc) + num(v)) : intOp('+', acc, v); continue; }
      const f = acc.v, x = num(v);
      if (isFloat(v)) {
        const t = f + x;
        c += Math.abs(f) >= Math.abs(x) ? (f - t) + x : (x - t) + f;
        acc = makeFloat(t);
      } else {
        acc = makeFloat(f + x);
      }
    }
    if (isFloat(acc) && c && Number.isFinite(c)) acc = makeFloat(acc.v + c);
    return acc;
  }),
  sorted: def('sorted', (args, kwargs, ctx) => {
    return sortItems([...iterate(args[0], ctx.loc)], kwargs, ctx);
  }),
  reversed: def('reversed', (args, _k, ctx) => { 
    const [v] = args, r = callSpecial(v, '__reversed__');
    if (r !== undefined) return r;
    const sequence = isInstance(v) ? ['__len__', '__getitem__'].every(n => hasSpecial(v, n)) : isList(v) || isTuple(v) || isStr(v) || isDict(v) || isDeque(v) || v instanceof PyRange || isClass(v);
    if (!sequence) throw new PyError('TypeError', `${typeName(v)} は逆の順に取り出せません`, ctx.loc);
    return [...iterate(v, ctx.loc)].reverse();
  }),
  // enumerate・zip・map・filter は、CPython と同じく 1 つずつ作るイテレーター（ジェネレーターや止まらないイテレーターを渡しても、
  // 要るだけ進める。ADR-018）。引数の反復の始まり（iter()）は、作った時に行う
  enumerate: def('enumerate', (args, _k, ctx) => {
    const start = exactInt(args[1] ?? 0, ctx.loc);
    const it = iterate(args[0], ctx.loc);
    return new PyIterator('enumerate', [], (function* () { let i = start; for (const v of it) { yield makeTuple([i, v]); i = intOp('+', i, 1); } })());
  }),
  zip: def('zip', (args, kwargs, ctx) => {
    const its = args.map(a => iterate(a, ctx.loc));
    const strict = truthy(kwargs.strict ?? false);
    // zip(…, strict=True)：長さが違えば ValueError（ADR-049）。i 番目が短いか長いか
    const uneven = (i, how) => new PyError('ValueError', i === 1 ? `zip() の 2 番目の引数が、1 番目の引数より${how}です`
      : `zip() の ${i + 1} 番目の引数が、1〜${i} 番目の引数より${how}です`, ctx.loc);
    return new PyIterator('zip', [], (function* () {
      if (!its.length) return;
      for (;;) {
        const row = [];
        for (const [i, it] of its.entries()) {
          const r = it.next();
          if (r.done) {
            if (strict && i > 0) throw uneven(i, '短い');
            if (strict) for (let j = 1; j < its.length; j++) if (!its[j].next().done) throw uneven(j, '長い');
            return;
          }
          row.push(r.value);
        }
        yield makeTuple(row);
      }
    })());
  }),
  str:  defType('str', (args) => (args.length ? str(args[0]) : '')),
  repr: def('repr', (args) => repr(args[0])),
  bool: defType('bool', (args) => (args.length ? truthy(args[0]) : false)),
  int: defType('int', (args, _k, ctx) => {
    if (!args.length) return 0;
    const v = args[0];
    if (args[1] !== undefined && !isStr(v)) {
      throw new PyError('TypeError', v === undefined ? 'int() に基数だけが渡されています（文字列が要ります）' : 'int() に基数を渡すときは、最初の引数を文字列にします', ctx.loc);
    }
    if (isBool(v)) return num(v);
    if (isInt(v)) return v;
    if (isFloat(v)) {
      if (!Number.isFinite(v.v)) throw new PyError('ValueError', `${repr(v)} は整数に変換できません`, ctx.loc);
      return normInt(BigInt(Math.trunc(v.v)));
    }
    const converted = args.length === 1 ? intFrom(v, ctx.loc) : undefined;
    if (converted !== undefined) return converted;
    if (isStr(v) && args.length > 1) return parseIntBase(v, toInt(args[1], ctx.loc), ctx.loc);   // int("ff", 16)（ADR-011）
    if (isStr(v) && /^\s*[+-]?\d+\s*$/.test(v.replace(/_/g, ''))) return normInt(BigInt(v.replace(/_/g, '').trim()));
    if (!isStr(v)) throw new PyError('TypeError', `int() には数か文字列を渡します（${typeName(v)} が渡されました）`, ctx.loc);
    throw new PyError('ValueError', `${repr(v)} は整数に変換できません`, ctx.loc);
  }),
  float: defType('float', (args, _k, ctx) => {
    if (!args.length) return makeFloat(0);
    const v = asFloat(args[0], ctx.loc);
    if (typeof v === 'bigint' && !Number.isFinite(num(v))) throw new PyError('OverflowError', '整数が大きすぎて小数にできません', ctx.loc);
    if (isNum(v)) return makeFloat(num(v));
    if (isStr(v)) {
      // CPython が受け付ける形だけ（inf・nan・数字の間の _）。JS の Number() は '0x10' を受け付け、'inf' を受け付けない
      const t = v.trim();
      const special = t.match(/^([+-]?)(inf|infinity|nan)$/i);
      if (special) return makeFloat((special[1] === '-' ? -1 : 1) * (/^nan$/i.test(special[2]) ? NaN : Infinity));
      if (/^[+-]?(\d(_?\d)*(\.(\d(_?\d)*)?)?|\.\d(_?\d)*)([eE][+-]?\d(_?\d)*)?$/.test(t)) return makeFloat(Number(t.replace(/_/g, '')));
    }
    if (!isStr(v)) throw new PyError('TypeError', `float() には数か文字列を渡します（${typeName(v)} が渡されました）`, ctx.loc);
    throw new PyError('ValueError', `${repr(v)} は小数に変換できません`, ctx.loc);
  }),
  list:  defType('list', (args, _k, ctx) => (args.length ? [...iterate(args[0], ctx.loc)] : [])),
  tuple: defType('tuple', (args, _k, ctx) => makeTuple(args.length ? [...iterate(args[0], ctx.loc)] : [])),
  set:   defType('set', (args, _k, ctx) => makeSet(args.length ? [...iterate(args[0], ctx.loc)] : [], ctx.loc)),
  // frozenset（ADR-039）。frozenset(frozenset) はそのものを返す（CPython と同じ）
  frozenset: defType('frozenset', (args, _k, ctx) => {
    if (isFrozenSet(args[0])) return args[0];
    return makeFrozenSet(args.length ? [...iterate(args[0], ctx.loc)] : [], ctx.loc);
  }),
  dict:  defType('dict', (args, kwargs, ctx) => {
    const d = makeDict();
    dictUpdateFrom(d, args, kwargs, 'dict', ctx.loc);
    return d;
  }),
  round: def('round', (args, _k, ctx) => {
    if (hasSpecial(args[0], '__round__')) return callSpecial(args[0], '__round__', args.length === 1 || args[1] === null ? [] : [args[1]]);
    if ((isInt(args[0]) || isBool(args[0])) && (args.length === 1 || args[1] === null)) return intOp('+', 0, args[0]);
    // 整数は、小数に直さずに整数のまま丸める（round(12345678901234567890, -2) の桁を落とさない）
    if (isInt(args[0]) || isBool(args[0])) return roundInt(args[0], toInt(args[1], ctx.loc));
    if (!isNum(args[0])) throw new PyError('TypeError', `${typeName(args[0])} には __round__ がないので使えません`, ctx.loc);
    const x = num(args[0]);
    if (args.length === 1 || args[1] === null) return normInt(roundHalfEven(x));
    const r = roundDigits(x, toInt(args[1], ctx.loc));
    return makeFloat(r);
  }),
  chr: def('chr', (args, _k, ctx) => String.fromCodePoint(toInt(args[0], ctx.loc, 'chr()'))),
  ord: def('ord', (args, _k, ctx) => {
    if (!isStr(args[0]) || [...args[0]].length !== 1) throw new PyError('TypeError', 'ord() には 1 文字の文字列が必要です', ctx.loc);
    return args[0].codePointAt(0);
  }),
  object: ObjectClass,
  ...EXCEPTIONS,
  NotImplemented: NOT_IMPLEMENTED,
  Ellipsis: ELLIPSIS,
  isinstance: def('isinstance', (args, _k, ctx) => { return isInstanceOf(args[0], args[1], ctx.loc); }),
  issubclass: def('issubclass', (args, _k, ctx) => {
    const [c, t] = args;
    if (!isClass(c)) throw new PyError('TypeError', 'issubclass() の最初の引数はクラスです', ctx.loc);
    return (isTuple(t) ? [...t] : [t]).some(x => isClass(x) && c.mro.includes(x));
  }),
  type: def('type', (args, kwargs, ctx) => {
    if (args.length === 3) throw new PyError('NotImplemented', 'type() でクラスを作る形（引数 3 個）はまだ対応していません', ctx.loc);
    if (args.length !== 1 || Object.keys(kwargs).length) throw new PyError('TypeError', 'type() の引数は 1 個か 3 個です', ctx.loc);
    const v = args[0];
    if (isInstance(v)) return v.cls;
    if (isTuple(v) && v.pyCls) return v.pyCls;   // 名前付きタプル（ADR-023）
    const tn = typeName(v);
    return BUILTINS[tn]?.isType ? BUILTINS[tn] : defType(tn, () => { throw new PyError('TypeError', `${tn} は呼び出せません`, ctx.loc); });
  }),
  super: def('super', (args, _k, ctx) => {
    if (args.length === 2) return { __type__: 'PySuper', cls: args[0], self: args[1] };
    if (args.length === 1) throw new PyError('NotImplemented', '引数が 1 個の super() はまだ対応していません', ctx.loc);
    let e = ctx.env;
    while (e && !e.fn) e = e.parent;
    const fn = e?.fn;
    if (!fn?.ownerClass) throw new PyError('RuntimeError', 'super() は、クラスの中で定義したメソッドの中で使います', ctx.loc);
    const first = fn.paramSpec[0];
    if (!first) throw new PyError('RuntimeError', 'super() を使うメソッドには self の引数が必要です', ctx.loc);
    return { __type__: 'PySuper', cls: fn.ownerClass, self: e.bindings.get(first.name) };
  }),
  hasattr: def('hasattr', (args, _k, ctx) => {
    attrName(args[1], ctx.loc);
    try { getAttr(args[0], args[1], ctx.loc); return true; } catch (e) {
      if (e.existsInPython) return true;   // まだ対応していないが、Python にはある（ADR-051）
      if (isAttributeError(e)) return false;
      throw e;
    }
  }),
  getattr: def('getattr', (args, _k, ctx) => {
    attrName(args[1], ctx.loc);
    try { return getAttr(args[0], args[1], ctx.loc); } catch (e) {
      if (args.length > 2 && isAttributeError(e)) return args[2];
      throw e;
    }
  }),
  // 名前の一覧：locals()・globals()・dir()（ADR-032）
  locals: def('locals', (args, _k, ctx) => { return namespaceDict(ctx.env, 'locals', ctx.loc); }),
  globals: def('globals', (args, _k, ctx) => { return globalsDict(rootEnv(ctx.env), ctx.loc); }),
  dir: def('dir', (args, kwargs, ctx) => {
    if (!args.length) return [...namespaceDict(ctx.env, 'dir', ctx.loc).keys].sort();
    return dirOf(args[0], ctx);   // 属性の名前の一覧（ADR-035・ADR-036）
  }),
  // vars(obj)：インスタンスの __dict__（ADR-027）。引数なしは locals() と同じ（ADR-032）。クラス・モジュールはまだ扱わない
  vars: def('vars', (args, kwargs, ctx) => {
    if (!args.length) return namespaceDict(ctx.env, 'vars', ctx.loc);
    const [obj] = args;
    if (isInstance(obj) && !obj.cls.enumMembers) return getAttr(obj, '__dict__', ctx.loc);
    if (isClass(obj)) throw new PyError('NotImplemented', 'vars() にクラスを渡す形はまだ対応していません', ctx.loc);
    if (isModule(obj)) throw new PyError('NotImplemented', 'vars() にモジュールを渡す形はまだ対応していません', ctx.loc);
    if (isInstance(obj)) throw new PyError('NotImplemented', 'vars() に列挙型のメンバーを渡す形はまだ対応していません', ctx.loc);
    throw new PyError('TypeError', 'vars() の引数には __dict__ のあるもの（インスタンスなど）を渡します', ctx.loc);
  }),
  setattr: def('setattr', (args, _k, ctx) => { setAttr(args[0], attrName(args[1], ctx.loc), args[2], ctx.loc); return null; }),
  delattr: def('delattr', (args, _k, ctx) => { delAttr(args[0], attrName(args[1], ctx.loc), ctx.loc); return null; }),
  // input()：画面の入力欄に書いた行を 1 行ずつ読む（ADR-007）。端末と同じく、プロンプトの後に読んだ行を表示する
  // ── 入門でよく使う組み込み関数（ADR-011） ──
  map: def('map', (args, _k, ctx) => {
    if (args.length < 2) throw new PyError('TypeError', 'map() には引数が 2 個以上必要です', ctx.loc);
    const its = args.slice(1).map(a => iterate(a, ctx.loc));
    return new PyIterator('map', [], (function* () {
      for (;;) {
        const row = [];
        for (const it of its) { const r = it.next(); if (r.done) return; row.push(r.value); }
        yield ctx.call(args[0], row);
      }
    })());
  }),
  filter: def('filter', (args, _k, ctx) => {
    const it = iterate(args[1], ctx.loc);
    return new PyIterator('filter', [], (function* () { for (const v of it) if (truthy(args[0] === null ? v : ctx.call(args[0], [v]))) yield v; })());
  }),
  iter: def('iter', (args, _k, ctx) => {
    if (args.length === 2) {   // iter(関数, 終わりの値)：関数を呼び続け、終わりの値が返ったら止まる（ADR-049）
      if (!isCallable(args[0])) throw new PyError('TypeError', '引数が 2 個の iter() の最初の引数には、呼び出せるものを渡します', ctx.loc);
      return new PyIterator('callable_iterator', [], (function* () {
        for (;;) { const v = ctx.call(args[0], []); if (v === args[1] || pyEq(v, args[1])) return; yield v; }
      })());
    }
    if (args[0] instanceof PyIterator || args[0] instanceof PyGenerator) return args[0];
    // 自作のクラス：__iter__ の結果をそのまま返す。__getitem__ だけなら添字で取り出すイテレーター（台帳 XR-048）
    if (isInstance(args[0]) && classLookup(args[0].cls, '__iter__') !== undefined) return checkIterResult(callSpecial(args[0], '__iter__'), ctx.loc);
    if (isInstance(args[0]) && classLookup(args[0].cls, '__getitem__') !== undefined) return new PyIterator('iterator', [], iterate(args[0], ctx.loc));
    const kind = isList(args[0]) ? 'list_iterator' : isTuple(args[0]) ? 'tuple_iterator' : isStr(args[0]) ? 'str_ascii_iterator'
      : isDict(args[0]) ? 'dict_keyiterator' : isSet(args[0]) ? 'set_iterator' : args[0] instanceof PyRange ? 'range_iterator' : 'iterator';
    return new PyIterator(kind, [...iterate(args[0], ctx.loc)]);
  }),
  next: def('next', (args, _k, ctx) => {
    const it = args[0];
    if (isInstance(it) && classLookup(it.cls, '__next__') !== undefined) {   // 自作のイテレーター（台帳 XR-048）
      if (args.length === 1) return callSpecial(it, '__next__');   // StopIteration は、利用者が投げた物のまま
      const r = instanceNext(it);
      return r.done ? args[1] : r.value;
    }
    if (!(it instanceof PyIterator) && !(it instanceof PyGenerator)) throw new PyError('TypeError', `${typeName(it)} はイテレーターではありません`, ctx.loc);
    const r = it instanceof PyGenerator ? generatorResume(it, 'next', null, ctx.loc) : it.step();
    if (!r.done) return r.value;
    if (args.length > 1) return args[1];
    throw stopIteration(it instanceof PyGenerator ? r.value : null, ctx.loc);   // ジェネレーターの return の値は StopIteration の値（ADR-018）
  }),
  any: def('any', (args, _k, ctx) => { for (const v of iterate(args[0], ctx.loc)) if (truthy(v)) return true; return false; }),
  all: def('all', (args, _k, ctx) => { for (const v of iterate(args[0], ctx.loc)) if (!truthy(v)) return false; return true; }),
  divmod: def('divmod', (args, _k, ctx) => {
    // 小数を 0 で割るときだけ、CPython の文面が // と違う（float divmod()）
    const [x, y] = args;
    for (const [v0, name, o] of [[x, '__divmod__', y], [y, '__rdivmod__', x]]) {
      const v = callSpecial(v0, name, [o]);
      if (v !== undefined && v !== NOT_IMPLEMENTED) return v;
    }
    if ([x, y].some(v => isInstance(v) && !v.cls.builtin)) throw new PyError('TypeError', `「divmod()」は ${typeName(x)} と ${typeName(y)} の組み合わせには使えません`, ctx.loc);
    if (isNum(x) && isNum(y) && num(y) === 0 && (isFloat(x) || isFloat(y))) {
      throw new PyError('ZeroDivisionError', '0 で割ることはできません（小数の divmod()）', ctx.loc);
    }
    return makeTuple([ctx.binop('//', args[0], args[1]), ctx.binop('%', args[0], args[1])]);
  }),
  pow: def('pow', (args, _k, ctx) => {
    if ((args[2] ?? null) === null) return ctx.binop('**', args[0], args[1]);
    if (!args.every(a => isInt(a) || isBool(a))) throw new PyError('TypeError', '引数が 3 個の pow() には、整数だけを渡します', ctx.loc);
    const [b, e, m] = args.map(a => BigInt(asInt(a)));   // toInt は JS の number にするので、大きな整数の桁が落ちる（台帳 XR-068）
    if (m === 0n) throw new PyError('ValueError', 'pow() の 3 番目の引数に 0 は使えません', ctx.loc);
    const mm = m < 0n ? -m : m;
    let base = ((b % mm) + mm) % mm, k = e;
    if (e < 0n) {   // 指数が負なら逆元を使う（CPython 3.8 以降。pow(2, -1, 5) == 3）
      const inv = modInverse(base, mm);
      if (inv === null) throw new PyError('ValueError', 'pow() の底が、法に対して逆元を持ちません', ctx.loc);
      base = inv; k = -e;
    }
    let r = 1n % mm;   // pow(x, 0, 1) は 0
    while (k > 0n) { if (k & 1n) r = (r * base) % mm; base = (base * base) % mm; k >>= 1n; }
    return normInt(m < 0n && r > 0n ? r + m : r);
  }),
  hex: def('hex', (args, _k, ctx) => radix(args[0], 16, '0x', ctx.loc)),
  bin: def('bin', (args, _k, ctx) => radix(args[0], 2, '0b', ctx.loc)),
  oct: def('oct', (args, _k, ctx) => radix(args[0], 8, '0o', ctx.loc)),
  callable: def('callable', (args) => isCallable(args[0])),
  format: def('format', (args, _k, ctx) => { return formatValue(args[0], args[1] ?? '', ctx.loc); }),
  id: def('id', (args, _k, ctx) => objectId(args[0], ctx.rt)),
  hash: def('hash', (args, _k, ctx) => pyHash(args[0], ctx.loc)),
  // ── デコレーターで使う組み込み（ADR-012） ──
  staticmethod: def('staticmethod', (args, _k, ctx) => { return { __type__: 'PyStaticMethod', fn: args[0], name: args[0]?.name ?? args[0]?.pyName }; }),
  classmethod: def('classmethod', (args, _k, ctx) => { return { __type__: 'PyClassMethod', fn: args[0], name: args[0]?.name ?? args[0]?.pyName }; }),
  property: def('property', (args) => makeProperty(args[0] ?? null, args[1] ?? null)),
  open: def('open', (_a, _k, ctx) => {   // ファイルは使えない（ADR-012 で with を入れたので、名前がないエラーより分かりやすくする）
    throw new PyError('NotImplemented', 'open() によるファイルの読み書きはまだ対応していません（データはプログラムの中に書いてください）', ctx.loc);
  }),
  // aiter・anext は今は扱わない（2026-12-14、田中さん。名前がないエラーより分かりやすくする。ADR-044）
  aiter: def('aiter', (_a, _k, ctx) => { throw new PyError('NotImplemented', 'aiter() はまだ対応していません', ctx.loc); }),
  anext: def('anext', (_a, _k, ctx) => { throw new PyError('NotImplemented', 'anext() はまだ対応していません', ctx.loc); }),
  exit: def('exit', (args, _k, ctx) => exitProgram(args, ctx)),
  quit: def('quit', (args, _k, ctx) => exitProgram(args, ctx)),
  input: def('input', (args, _k, ctx) => {
    const rt = ctx.rt;
    if (args.length) rt.recorder?.write(str(args[0]));
    const lines = rt.stdin ?? [];
    rt.stdinPos = rt.stdinPos ?? 0;
    if (rt.stdinPos >= lines.length) {
      throw new PyError('EOFError', '入力が足りません（画面の「入力」の欄に、input() で読む行を書いてください）', ctx.loc);
    }
    const line = lines[rt.stdinPos++];
    rt.recorder?.write(`${line}\n`);
    return line;
  }),
};

// IntEnum・StrEnum のメンバーを値として受け取る組み込み関数（int(P.HIGH)・len(C.RED)・range(P.HIGH) など。ADR-024）
for (const n of ['len', 'range', 'abs', 'int', 'float', 'round', 'chr', 'ord', 'divmod', 'pow', 'hex', 'bin', 'oct']) {
  const f = BUILTINS[n];
  const w = (args, kwargs, ctx) => f(args.map(mixinValue), kwargs, ctx);
  for (const k of Object.keys(f)) w[k] = f[k];
  BUILTINS[n] = w;
}

signAll(BUILTINS, 'builtins');   // 引数の決まり（ADR-049。signatures.js）

// ── メソッド ────────────────────────────────────────────────────────────────

const LIST_METHODS = {
  append: (l, [x]) => { l.push(x); return null; },
  extend: (l, [it], _k, ctx) => { l.push(...iterate(it, ctx.loc)); return null; },
  insert: (l, [i, x]) => {
    const n = l.length; let k = num(i); if (k < 0) k = Math.max(0, k + n); l.splice(Math.min(k, n), 0, x); return null;
  },
  pop: (l, args, _k, ctx) => {
    if (l.length === 0) throw new PyError('IndexError', '空のリストから pop() しようとしました', ctx.loc);
    let i = args.length ? num(args[0]) : l.length - 1;
    if (i < 0) i += l.length;
    if (i < 0 || i >= l.length) throw new PyError('IndexError', `pop() の位置 ${num(args[0])} がリストの範囲外です`, ctx.loc);
    return l.splice(i, 1)[0];
  },
  remove: (l, [x], _k, ctx) => {
    const i = l.findIndex(v => pyEq(v, x));
    if (i < 0) throw new PyError('ValueError', `リストに ${repr(x)} がありません`, ctx.loc);
    l.splice(i, 1); return null;
  },
  index: (l, [x, start = 0, stop = Infinity], _k, ctx) => {
    for (const v of [start, stop]) if (v !== Infinity && !isInt(v) && !isBool(v)) throw new PyError('TypeError', 'index() の範囲には整数を書きます', ctx.loc);
    const [from, to] = sliceBounds(l.length, num(start), stop === Infinity ? null : num(stop));
    for (let i = from; i < to; i++) if (l[i] === x || pyEq(l[i], x)) return i;
    if (isTuple(l)) throw new PyError('ValueError', 'タプルの中にその値がありません', ctx.loc);
    if (isDeque(l)) throw new PyError('ValueError', `${repr(x)} は deque にありません`, ctx.loc);
    throw new PyError('ValueError', `${repr(x)} はリストにありません`, ctx.loc);
  },
  count: (l, [x]) => l.filter(v => pyEq(v, x)).length,
  sort: (l, _a, kwargs, ctx) => { const s = sortItems([...l], kwargs, ctx); l.splice(0, l.length, ...s); return null; },
  reverse: (l) => { l.reverse(); return null; },
  copy: (l) => [...l],
  clear: (l) => { l.length = 0; return null; },
};

/** str.maketrans：文字の番号 → 置き換え先（番号・文字列・None）の辞書 */
function makeTrans([x, y, z], loc) {
  const d = makeDict();
  if (y === undefined) {
    if (!isDict(x)) throw new PyError('TypeError', 'str.maketrans() に引数を 1 個だけ渡すときは、辞書を渡します', loc);
    for (const [k, v] of dictEntries(x)) {
      if (isStr(k) && [...k].length !== 1) throw new PyError('ValueError', '変換の表のキーの文字列は、1 文字でなければなりません', loc);
      if (!isStr(k) && !isInt(k) && !isBool(k)) throw new PyError('TypeError', '変換の表のキーは、文字列か整数でなければなりません', loc);
      dictSet(d, isStr(k) ? k.codePointAt(0) : k, v, loc);
    }
    return d;
  }
  [x, y, z ?? ''].forEach((v, i) => {
    if (!isStr(v)) throw new PyError('TypeError', `maketrans() の ${i + 1} 番目の引数には文字列を渡します（${typeName(v)} が渡されました）`, loc);
  });
  const [a, b] = [[...x], [...y]];
  if (a.length !== b.length) throw new PyError('ValueError', 'maketrans() の最初の 2 つの引数は、同じ長さでなければなりません', loc);
  a.forEach((c, i) => dictSet(d, c.codePointAt(0), b[i].codePointAt(0), loc));
  for (const c of z ?? '') dictSet(d, c.codePointAt(0), null, loc);
  return d;
}

/** s.translate(表)：表にない文字はそのまま、None は消す */
function translate(s, table, loc) {
  if (!isDict(table) || table.subtype) throw new PyError('NotImplemented', 'str.translate() に dict 以外の表を渡す形はまだ対応していません', loc);
  let out = '';
  for (const c of s) {
    const code = c.codePointAt(0);
    const v = dictHas(table, code, loc) ? dictGet(table, code, loc) : c;
    if (v === null) continue;
    if (isStr(v)) out += v;
    else if (!isInt(v) && !isBool(v)) throw new PyError('TypeError', '変換の表の値は、整数・None・文字列のどれかでなければなりません', loc);
    else if (v < 0 || v > 0x10ffff) throw new PyError('ValueError', '変換の表の値が、文字の番号の範囲（0x110000 未満）にありません', loc);
    else out += String.fromCodePoint(num(v));
  }
  return out;
}

/** 大文字・小文字を区別しない比較のための形。JS にないので、1 文字ずつ大文字にしてから小文字にする（ı とチェロキー文字だけ決まりが違う） */
const caseFold = (s) => [...s].map((c) => {
  if (c === 'ı' || /[\u13a0-\u13f5]/.test(c)) return c;
  if (/[\u13f8-\u13fd\uab70-\uabbf]/.test(c)) return c.toUpperCase();
  return [...c.toUpperCase()].map(x => x.toLowerCase()).join('');
}).join('');

/** タブを、size の倍数の桁まで空白にする（改行で桁を 0 に戻す） */
function expandTabs(s, size) {
  let col = 0, out = '';
  for (const c of s) {
    if (c === '\t') { const n = size > 0 ? size - (col % size) : 0; out += ' '.repeat(n); col += n; } else { out += c; col = c === '\n' || c === '\r' ? 0 : col + 1; }
  }
  return out;
}

/** 単語の先頭だけが大文字か */
function isTitle(s) {
  let prevCased = false, any = false;
  for (const c of s) {
    const upper = /[\p{Lu}\p{Lt}]/u.test(c), lower = /\p{Ll}/u.test(c);
    if (upper ? prevCased : lower && !prevCased) return false;
    prevCased = upper || lower;
    any ||= prevCased;
  }
  return any;
}

const STR_METHODS = {
  translate: (s, [table], _k, ctx) => translate(s, table, ctx.loc),
  maketrans: (_s, args, _k, ctx) => makeTrans(args, ctx.loc),
  casefold: (s) => caseFold(s),
  expandtabs: (s, [size = 8], _k, ctx) => expandTabs(s, toInt(size, ctx.loc)),
  istitle: (s) => isTitle(s),
  isascii: (s) => /^[\0-\x7f]*$/.test(s),
  isidentifier: (s) => /^[\p{XID_Start}_]\p{XID_Continue}*$/u.test(s),
  isprintable: (s) => [...s].every(c => c === ' ' || !NON_PRINTABLE.test(c)),
  format_map: (s, [m], _k, ctx) => {
    if (!isDict(m) || m.subtype) throw new PyError('NotImplemented', 'str.format_map() に dict 以外を渡す形はまだ対応していません', ctx.loc);
    return strFormat(s, [], Object.fromEntries(dictEntries(m)), ctx.loc);
  },
  upper: (s) => s.toUpperCase(),
  lower: (s) => s.toLowerCase(),
  strip: (s, [c0], _k, ctx) => { const c = stripArg('strip', c0, ctx.loc); return c === null ? s.trim() : c === '' ? s : s.replace(new RegExp(`^${stripChars(c)}+|${stripChars(c)}+$`, 'g'), ''); },
  lstrip: (s, [c0], _k, ctx) => { const c = stripArg('lstrip', c0, ctx.loc); return c === null ? s.trimStart() : c === '' ? s : s.replace(new RegExp(`^${stripChars(c)}+`), ''); },
  rstrip: (s, [c0], _k, ctx) => { const c = stripArg('rstrip', c0, ctx.loc); return c === null ? s.trimEnd() : c === '' ? s : s.replace(new RegExp(`${stripChars(c)}+$`), ''); },
  // 名前で渡した sep・maxsplit は、評価器が位置に直して渡す（signatures.js。ADR-049）
  split: (s, args, _k, ctx) => splitText(s, ...splitArgs(args, ctx.loc)),
  rsplit: (s, args, _k, ctx) => rsplitText(s, ...splitArgs(args, ctx.loc)),
  join: (s, [it], _k, ctx) => {
    const items = [...iterate(it, ctx.loc)].map(mixinValue);   // StrEnum のメンバーも（ADR-024）
    const bad = items.find(x => !isStr(x));
    if (bad !== undefined) throw new PyError('TypeError', `join() に文字列でない値（${typeName(bad)}）が含まれています`, ctx.loc);
    return items.join(s);
  },
  replace: (s, [a, b, count = -1], _k, ctx) => {
    [a, b].forEach((v, i) => { if (!isStr(mixinValue(v))) throw new PyError('TypeError', `replace() の ${i + 1} 番目の引数には文字列を渡します（${typeName(v)} が渡されました）`, ctx.loc); });
    return replaceText(s, mixinValue(a), mixinValue(b), toInt(count, ctx.loc));
  },
  find: (s, args, _k, ctx) => findText(s, ...findArgs(s, args, ctx.loc)),
  count: (s, args, _k, ctx) => countText(s, ...findArgs(s, args, ctx.loc)),
  startswith: (s, args, _k, ctx) => affixMatch('startswith', s, args, ctx.loc),
  endswith: (s, args, _k, ctx) => affixMatch('endswith', s, args, ctx.loc),
  isdigit: (s) => s.length > 0 && /^\d+$/.test(s),
  isalpha: (s) => s.length > 0 && /^\p{L}+$/u.test(s),
  // ── ADR-011 で足したもの ──
  format: (s, args, kwargs, ctx) => strFormat(s, args, kwargs, ctx.loc),
  zfill: (s, [w0], _k, ctx) => { const w = toInt(w0, ctx.loc); return /^[+-]/.test(s) ? s[0] + s.slice(1).padStart(w - 1, '0') : s.padStart(w, '0'); },
  center: (s, args, _k, ctx) => padTo(s, ...padArgs(args, ctx.loc), 'center'),
  ljust: (s, args, _k, ctx) => padTo(s, ...padArgs(args, ctx.loc), 'right'),
  rjust: (s, args, _k, ctx) => padTo(s, ...padArgs(args, ctx.loc), 'left'),
  title: (s) => titleText(s),
  capitalize: (s) => capitalizeText(s),
  swapcase: (s) => swapCaseText(s),
  isalnum: (s) => s.length > 0 && /^[\p{L}\p{N}]+$/u.test(s),
  isspace: (s) => s.length > 0 && /^\s+$/.test(s),
  isupper: (s) => /\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s),
  islower: (s) => /\p{Ll}/u.test(s) && !/\p{Lu}/u.test(s),
  isdecimal: (s) => s.length > 0 && /^\p{Nd}+$/u.test(s),
  isnumeric: (s) => s.length > 0 && /^\p{N}+$/u.test(s),
  rfind: (s, args, _k, ctx) => rfindText(s, ...findArgs(s, args, ctx.loc)),
  index: (s, args, _k, ctx) => foundAt(findText(s, ...findArgs(s, args, ctx.loc)), args[0], ctx.loc),
  rindex: (s, args, _k, ctx) => foundAt(rfindText(s, ...findArgs(s, args, ctx.loc)), args[0], ctx.loc),
  partition: (s, [x], _k, ctx) => { const sep = sepArg(x, ctx.loc), i = s.indexOf(sep); return makeTuple(i < 0 ? [s, '', ''] : [s.slice(0, i), sep, s.slice(i + sep.length)]); },
  rpartition: (s, [x], _k, ctx) => { const sep = sepArg(x, ctx.loc), i = s.lastIndexOf(sep); return makeTuple(i < 0 ? ['', '', s] : [s.slice(0, i), sep, s.slice(i + sep.length)]); },
  splitlines: (s, [keepends = false]) => splitLines(s, truthy(keepends)),
  removeprefix: (s, [p]) => (s.startsWith(p) ? s.slice(p.length) : s),
  removesuffix: (s, [p]) => (p && s.endsWith(p) ? s.slice(0, -p.length) : s),
};

// ── dir(obj)（ADR-035・ADR-036） ──────────────────────────────────────────────

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const notSupportedDir = (cls, loc) => new PyError('NotImplemented', `dir() にクラス ${cls.name} とそのインスタンスを渡す形はまだ対応していません（int・str を混ぜた列挙型・名前付きタプル・__slots__ のあるクラスなど）`, loc);

/**
 * dir(クラス) の名前（CPython 3.12 と同じ）：object の名前に、MRO のクラスごとの名前を足す。
 * 自作のクラスは属性と __dict__・__module__・__weakref__（型注釈があれば __annotations__、dataclass・抽象基底クラスはその名前も）、
 * 組み込みの例外は表の名前、abc.ABC は __slots__ など。ほかの組み込みのクラスを基底に持つクラスは「まだ対応していません」
 */
function classDirNames(cls, loc) {
  const names = new Set(OBJECT_DIR);
  const add = (...ks) => ks.forEach(k => names.add(k));
  for (const c of cls.mro) {
    if (c === ObjectClass) continue;
    if (c.builtin) {
      if (EXCEPTIONS[c.name] === c && EXCEPTION_DIR[c.name]) add(...EXCEPTION_DIR[c.name]);
      else if (c.isABC) add('__abstractmethods__', '__module__', '__slots__', '_abc_impl');   // abc.ABC
      else throw notSupportedDir(cls, loc);
      continue;
    }
    if (hasOwn(c.attrs, '__slots__') || c.enumMixin) throw notSupportedDir(cls, loc);
    add(...Object.keys(c.attrs), '__dict__', '__module__', '__weakref__');
    if (c.annotations?.length) add('__annotations__');
    if (c.isABC) add('__abstractmethods__', '_abc_impl');
    if (c.dataclassFields) add('__dataclass_fields__', '__dataclass_params__', '__match_args__');
  }
  return names;
}

/** dir(列挙型のクラス)：CPython 3.12 の EnumType.__dir__ と同じ（決まった名前とメンバーの名前。別名とメソッドは入らない） */
function enumClassDir(cls, loc) {
  if (cls.enumMixin) throw notSupportedDir(cls, loc);
  return ['__class__', '__contains__', '__doc__', '__getitem__', '__init_subclass__', '__iter__', '__len__', '__members__',
    '__module__', '__name__', '__qualname__', ...cls.enumMembers.map(m => m.attrs.name)].sort();
}

/** dir(列挙型のメンバー)：CPython 3.12 の Enum.__dir__ と同じ（決まった名前、name・value、_ で始まらないメソッドと属性。メンバーの名前は除く） */
function enumMemberDir(obj, loc) {
  const cls = obj.cls;
  if (cls.enumMixin) throw notSupportedDir(cls, loc);
  const names = new Set(['__class__', '__doc__', '__eq__', '__hash__', '__module__', 'name', 'value']);
  const public_ = (k) => k[0] !== '_' && !cls.enumNames.has(k);
  for (const k of Object.keys(obj.attrs)) if (public_(k)) names.add(k);
  for (const c of cls.mro) if (!c.builtin) for (const k of Object.keys(c.attrs)) if (public_(k)) names.add(k);
  return [...names].sort();
}

/**
 * dir(obj)：属性の名前を並べ替えたリスト（CPython 3.12 と同じ）。
 * インスタンスのクラスに __dir__ があれば、それを呼んで並べ替える。組み込みの値と型は表（dir-names.js）から。
 * モジュールは、エンジンにある名前だけ（CPython の __doc__・__loader__ などは入れない）
 */
function dirOf(obj, ctx) {
  const loc = ctx.loc;
  if (isInstance(obj) && classLookup(obj.cls, '__dir__') !== undefined) {
    return sortItems([...iterate(callSpecial(obj, '__dir__'), loc)], {}, ctx);
  }
  if (isModule(obj)) return Object.keys(obj.attrs).sort();
  if (isClass(obj)) return obj.enumMembers ? enumClassDir(obj, loc) : [...classDirNames(obj, loc)].sort();
  if (isInstance(obj)) {
    if (obj.cls.enumMembers) return enumMemberDir(obj, loc);
    const names = classDirNames(obj.cls, loc);
    for (const k of Object.keys(obj.attrs)) names.add(k);
    return [...names].sort();
  }
  if (typeof obj === 'function' && obj.isType && hasOwn(TYPE_DIR, obj.pyName)) return [...TYPE_DIR[obj.pyName]];   // dir(int)
  if (typeof obj !== 'function' && hasOwn(TYPE_DIR, typeName(obj))) return [...TYPE_DIR[typeName(obj)]];   // dir(1)・dir([])
  throw new PyError('NotImplemented', `dir() に組み込みの値（${typeName(obj)}）を渡す形はまだ対応していません`, loc);
}

// ── locals()・globals()・vars()・dir()（ADR-032） ──────────────────────────────

const rootEnv = (env) => { let e = env; while (e.parent) e = e.parent; return e; };

/**
 * 引数のない locals()・vars()・dir() が見る名前の辞書。関数の中ならその呼び出しの辞書、モジュールの最上位なら globals() と同じ辞書。
 * 内包表記の中は、CPython 3.12 と同じく外側の関数の辞書に内包表記の変数を加えたもの（3.12 は内包表記を関数の中に展開する）。
 * モジュールの最上位の内包表記の中は、モジュールの変数と内包表記の変数を入れた新しい辞書。クラスの本体はまだ扱わない
 */
function namespaceDict(env, fname, loc) {
  const comps = [];
  let e = env;
  while (e.kind === 'comprehension') { comps.unshift(e); e = e.parent; }
  if (e.kind === 'class') throw new PyError('NotImplemented', `クラスの本体の中の ${fname}() はまだ対応していません`, loc);
  if (!e.parent) {
    const g = globalsDict(e, loc);
    if (!comps.length) return g;
    const d = makeDict(dictEntries(g));
    for (const c of comps) for (const [k, v] of c.bindings) dictSet(d, k, v);
    return d;
  }
  return functionLocals(e, comps);
}

/**
 * 関数の呼び出しの locals()：呼び出しごとに 1 つの辞書を作り、呼ぶたびに今の変数に合わせ直す（CPython 3.12 と同じ。
 * 辞書を書き換えても変数は変わらず、次の locals() で変数の値に戻る。変数でないキーを足すと残る）。
 * 並びは関数の中で名前が出てくる順、その後に内包表記の変数。値のない変数（内包表記を出た後のその変数も）はキーを消す
 */
function functionLocals(env, comps = []) {
  let d = env.localsView;
  if (!d) {
    d = makeDict();
    Object.defineProperty(env, 'localsView', { value: d, enumerable: false });
    Object.defineProperty(d, 'compNames', { value: new Set(), enumerable: false });
  }
  const values = new Map();
  for (const name of env.pyScope ? env.pyScope.locals : env.bindings.keys()) if (env.bindings.has(name)) values.set(name, env.bindings.get(name));
  for (const c of comps) for (const [k, v] of c.bindings) { values.set(k, v); d.compNames.add(k); }
  const names = new Set([...(env.pyScope ? env.pyScope.locals : env.bindings.keys()), ...d.compNames]);
  for (const name of names) {
    if (values.has(name)) dictSet(d, name, values.get(name));
    else if (dictHas(d, name)) dictDelete(d, name);
  }
  noteHeapWrite();   // 辞書の中身を書き換えた（ADR-016）
  return d;
}

/**
 * globals()（とモジュールの最上位の locals()）：モジュールの変数を見せる 1 つの辞書。
 * 辞書を書き換えると変数に書き戻し、変数を書き換えると辞書を合わせ直す（CPython と同じく、辞書が変数そのもの）。
 * CPython の __name__・__builtins__ などのモジュールの名前は入れない
 */
function globalsDict(root, loc) {
  let d = root.globalsView;
  if (d) return d;
  d = makeDict();
  Object.defineProperty(root, 'globalsView', { value: d, enumerable: false });
  Object.defineProperty(d, 'syncing', { value: false, writable: true, enumerable: false });
  const b = root.bindings;
  const refresh = () => {
    if (d.syncing) return;
    d.syncing = true;
    d.keys.length = 0; d.values.length = 0; d._index = null; d._hashes = null;
    for (const [k, v] of b) dictSet(d, k, v);
    d.syncing = false;
    noteHeapWrite();
  };
  // 変数の書き込み（代入・del・def・import など。どれもこの Map を通る）の後に、辞書を合わせ直す
  const proto = Object.getPrototypeOf(b);
  Object.defineProperty(b, 'set', { value(k, v) { const r = proto.set.call(this, k, v); refresh(); return r; }, configurable: true });
  Object.defineProperty(b, 'delete', { value(k) { const r = proto.delete.call(this, k); refresh(); return r; }, configurable: true });
  // 辞書の書き換え（g["x"] = 1・del g["x"]・update など）を変数に書き戻す
  Object.defineProperty(d, 'viewOf', {
    enumerable: false,
    value: (view) => {
      if (view.syncing) return;
      const bad = view.keys.find(k => typeof k !== 'string');
      if (bad !== undefined) throw new PyError('NotImplemented', `globals() に文字列でないキー（${repr(bad)}）を入れる形はまだ対応していません`, loc);
      view.syncing = true;
      const want = new Map(view.keys.map((k, i) => [k, view.values[i]]));
      for (const k of [...b.keys()]) if (!want.has(k)) proto.delete.call(b, k);
      for (const [k, v] of want) if (b.get(k) !== v || !b.has(k)) proto.set.call(b, k, v);
      view.syncing = false;
    },
  });
  refresh();
  return d;
}

/**
 * 辞書として読める物（辞書・keys() を持つインスタンス）の [キー, 値] の並び。読めない物は null。
 * keys() を持つ物は、keys() のキーごとに obj[キー] を引く（CPython と同じ。dict.update・{**a}・f(**a)。ADR-031・ADR-034）
 */
export function mappingEntries(src, loc, put = null) {
  if (!isDict(src) && !(isInstance(src) && classLookup(src.cls, 'keys') !== undefined)) return null;
  // put を渡すと、組を 1 つ読むごとに入れる（d.update(obj) で、次の __getitem__ の中から見た d に前のキーが入っている。CPython と同じ）
  const out = [];
  const add = put ?? ((k, v) => out.push([k, v]));
  if (isDict(src)) {
    for (const [k, v] of dictEntries(src)) add(k, v);
    return out;
  }
  for (const k of iterate(callSpecial(src, 'keys'), loc)) {
    if (classLookup(src.cls, '__getitem__') === undefined) throw new PyError('TypeError', `${typeName(src)} には [ ] で添字を付けられません`, loc);
    add(k, callSpecial(src, '__getitem__', [k]));
  }
  return out;
}

/**
 * dict(...)・d.update(...) の中身：辞書か (キー, 値) の組の並びを 1 つと、キーワード引数を、この順に d に入れる（CPython と同じ）。
 * 組の並びの要素が並びでない・長さが 2 でないときの文面は、何番目の要素かを書く（CPython：dictionary update sequence element #0 ...）
 */
function dictUpdateFrom(d, args, kwargs, fname, loc) {
  if (args.length > 1) throw new PyError('TypeError', `${fname}() は位置引数を 1 個までしか受け取りません（${args.length} 個渡されました）`, loc);
  if (args.length) {
    const src = args[0];
    if (!mappingEntries(src, loc, (k, v) => dictSet(d, k, v, loc))) {
      let i = 0;
      for (const pair of iterate(src, loc)) {
        let kv;
        try { kv = [...iterate(pair, loc)]; } catch (e) {
          if (e instanceof PyError && e.pyType === 'TypeError' && e.pyMessage === `${typeName(pair)} は繰り返し（for など）に使えません`) {
            throw new PyError('TypeError', `辞書の更新の並びの ${i} 番目の要素 ${repr(pair)} は (キー, 値) の組に変換できません`, loc);
          }
          throw e;
        }
        if (kv.length !== 2) throw new PyError('ValueError', `辞書の更新の並びの ${i} 番目の要素の長さが ${kv.length} です（(キー, 値) の 2 つ組でなければなりません）`, loc);
        dictSet(d, kv[0], kv[1], loc);
        i++;
      }
    }
  }
  for (const [k, v] of Object.entries(kwargs ?? {})) dictSet(d, k, v, loc);
}

/** dict.fromkeys(並び, 値=None) */
function dictFromKeys([keys, value = null], loc) {
  const d = makeDict();
  for (const k of iterate(keys, loc)) dictSet(d, k, value, loc);
  return d;
}

const DICT_METHODS = {
  fromkeys: (_d, args, _k, ctx) => dictFromKeys(args, ctx.loc),
  popitem: (d, _a, _k, ctx) => {
    if (!d.keys.length) throw new PyError('KeyError', '空の辞書から popitem() しようとしました', ctx.loc);
    const k = d.keys[d.keys.length - 1];
    return makeTuple([k, dictDelete(d, k, ctx.loc)]);
  },
  get: (d, [k, dflt = null], _k, ctx) => dictGet(d, k, ctx.loc, dflt),
  keys: (d) => [...d.keys],
  values: (d) => [...d.values],
  items: (d) => dictEntries(d).map(kv => makeTuple(kv)),
  pop: (d, [k, ...rest], _k, ctx) => {
    if (dictHas(d, k, ctx.loc)) return dictDelete(d, k, ctx.loc);
    if (rest.length) return rest[0];
    throw new PyError('KeyError', `辞書にキー ${repr(k)} がありません`, ctx.loc);
  },
  setdefault: (d, [k, dflt = null], _k, ctx) => {
    if (!dictHas(d, k, ctx.loc)) dictSet(d, k, dflt, ctx.loc);
    return dictGet(d, k, ctx.loc);
  },
  update: (d, args, kwargs, ctx) => { dictUpdateFrom(d, args, kwargs, 'update', ctx.loc); return null; },
  copy: (d) => makeDict(dictEntries(d)),
  clear: (d) => { d.keys.length = 0; d.values.length = 0; clearKeys(d); return null; },
};

const SET_METHODS = {
  add: (st, [x], _k, ctx) => { setAdd(st, x, ctx.loc); return null; },
  remove: (st, [x], _k, ctx) => {
    if (!setDiscard(st, x, ctx.loc)) throw new PyError('KeyError', `集合に ${repr(x)} がありません`, ctx.loc);
    return null;
  },
  discard: (st, [x], _k, ctx) => { setDiscard(st, x, ctx.loc); return null; },
  pop: (st, _a, _k, ctx) => {
    if (st.length === 0) throw new PyError('KeyError', '空の集合から pop() しようとしました', ctx.loc);
    const x = st[0];
    setDiscard(st, x, ctx.loc);
    return x;
  },
  clear: (st) => { st.length = 0; clearKeys(st); return null; },
  // frozenset の copy はそのもの（CPython と同じ。ADR-039）
  copy: (st, _a, _k, ctx) => (isFrozenSet(st) ? st : makeSet([...st], ctx.loc)),
  update: (st, args, _k, ctx) => { for (const a of args) for (const x of iterate(a, ctx.loc)) setAdd(st, x, ctx.loc); return null; },
  // 新しい集合を返すメソッドは、元と同じ種類（set か frozenset）を返す（ADR-039）
  union: (st, args, _k, ctx) => setLike(st, [...st, ...args.flatMap(a => [...iterate(a, ctx.loc)])], ctx.loc),
  intersection: (st, args, _k, ctx) => setLike(st, setIntersect(st, args, ctx), ctx.loc),
  difference: (st, args, _k, ctx) => setLike(st, setSubtract(st, args, ctx), ctx.loc),
  symmetric_difference: (st, [o], _k, ctx) => setLike(st, setSymDiff(st, o, ctx), ctx.loc),
  intersection_update: (st, args, _k, ctx) => { setReplace(st, setIntersect(st, args, ctx), ctx); return null; },
  difference_update: (st, args, _k, ctx) => { setReplace(st, setSubtract(st, args, ctx), ctx); return null; },
  symmetric_difference_update: (st, [o], _k, ctx) => { setReplace(st, setSymDiff(st, o, ctx), ctx); return null; },
  issubset: (st, [o], _k, ctx) => { const os = makeSet([...iterate(o, ctx.loc)], ctx.loc); return st.every(x => setHas(os, x, ctx.loc)); },
  issuperset: (st, [o], _k, ctx) => [...iterate(o, ctx.loc)].every(x => setHas(st, x, ctx.loc)),
  isdisjoint: (st, [o], _k, ctx) => ![...iterate(o, ctx.loc)].some(x => setHas(st, x, ctx.loc)),
};
/** frozenset のメソッド：set のうち、中身を変えないものだけ（ADR-039） */
const FROZENSET_METHODS = Object.fromEntries(['copy', 'union', 'intersection', 'difference', 'symmetric_difference', 'issubset', 'issuperset', 'isdisjoint']
  .map(k => [k, SET_METHODS[k]]));
function setIntersect(st, args, ctx) {
  const others = args.map(a => makeSet([...iterate(a, ctx.loc)], ctx.loc));
  return st.filter(x => others.every(o => setHas(o, x, ctx.loc)));
}
function setSubtract(st, args, ctx) {
  const others = args.map(a => makeSet([...iterate(a, ctx.loc)], ctx.loc));
  return st.filter(x => !others.some(o => setHas(o, x, ctx.loc)));
}
function setSymDiff(st, o, ctx) {
  const os = makeSet([...iterate(o, ctx.loc)], ctx.loc);
  return [...st.filter(x => !setHas(os, x, ctx.loc)), ...os.filter(x => !setHas(st, x, ctx.loc))];
}
/** 集合の中身を items に入れ替える（*_update。別名の変数からも変化が見える） */
function setReplace(st, items, ctx) {
  st.length = 0;
  clearKeys(st);
  for (const x of items) setAdd(st, x, ctx.loc);
}

function escRe(s) { return s.replace(/[\]\\^-]/g, '\\$&'); }

// collections の型のメソッド（ADR-013）
// int・float のメソッドと属性（ADR-025）。bool は int と同じ（結果は int）
const absBig = (v) => { const b = BigInt(isBool(v) ? (v ? 1 : 0) : v); return b < 0n ? -b : b; };
const asInt = (v) => (isBool(v) ? (v ? 1 : 0) : v);

/** float の値をちょうどの分数（分母は 2 の累乗の既約分数）にする。CPython の float.as_integer_ratio と同じ */
function floatRatio(x, loc) {
  if (Number.isNaN(x)) throw new PyError('ValueError', 'NaN は分数にできません', loc);
  if (!Number.isFinite(x)) throw new PyError('OverflowError', '無限大は分数にできません', loc);
  let k = 0;
  // 小数の部分があるのは |x| < 2**52 のときだけなので、2 倍してもちょうど。初めて整数になった値は奇数なので、すでに既約
  while (!Number.isInteger(x)) { x *= 2; k++; }
  return makeTuple([normInt(BigInt(x)), normInt(1n << BigInt(k))]);
}

const INT_METHODS = {
  bit_length: (v) => (absBig(v) === 0n ? 0 : absBig(v).toString(2).length),
  bit_count: (v) => absBig(v).toString(2).replace(/0/g, '').length,
  as_integer_ratio: (v) => makeTuple([asInt(v), 1]),
  is_integer: () => true,
  conjugate: (v) => asInt(v),
};
const INT_PROPS = { real: asInt, imag: () => 0, numerator: asInt, denominator: () => 1 };
const FLOAT_METHODS = {
  is_integer: (f) => Number.isInteger(f.v),
  as_integer_ratio: (f, _a, _k, ctx) => floatRatio(f.v, ctx.loc),
  conjugate: (f) => f,
};
const FLOAT_PROPS = { real: (f) => f, imag: () => makeFloat(0) };

const DEQUE_TABLE = { ...LIST_METHODS, ...DEQUE_METHODS };
const COUNTER_TABLE = { ...DICT_METHODS, ...COUNTER_METHODS, fromkeys: undefined };   // Counter.fromkeys は CPython にもない
/** 型の名前 → メソッドの表（str.upper のように型から取り出すとき） */
const TYPE_METHODS = {
  str: STR_METHODS, list: LIST_METHODS, dict: DICT_METHODS, set: SET_METHODS, frozenset: FROZENSET_METHODS, int: INT_METHODS, float: FLOAT_METHODS,
  tuple: { index: LIST_METHODS.index, count: LIST_METHODS.count },
};
const OBJECT_METHODS = makeObjectMethods({ setRaw: setAttrRaw, delRaw: delAttrRaw, getRaw: getAttrRaw });
// 型の属性として呼ぶもの（self がない）
BUILTINS.dict.pyAttrs = { ...BUILTINS.dict.pyAttrs, fromkeys: sign(def('dict.fromkeys', (args, _k, ctx) => dictFromKeys(args, ctx.loc)), 'dict', 'fromkeys') };
BUILTINS.str.pyAttrs = { ...BUILTINS.str.pyAttrs, maketrans: sign(def('str.maketrans', (args, _k, ctx) => makeTrans(args, ctx.loc)), 'str', 'maketrans') };

/** 関数なら、self を最初の引数として渡すメソッドにする（bound method） */
function bindMethod(v, self) {
  const isFn = (v && v.__type__ === 'JSFunction') || typeof v === 'function' || v?.pyBindable === true;   // lru_cache で包んだメソッドも（ADR-022）
  if (!isFn) return v;
  const owner = isClass(self) ? self.name : self.cls?.name ?? typeName(self);
  const bound = def(`${owner}.${v.wrappedName ?? v.name ?? v.pyName}`, (args, kwargs, ctx) => ctx.call(v, [self, ...args], kwargs));
  // 評価器は、取り出したメソッドを呼ぶとき、入れ子の駆動役を回さずに元の関数を self 付きで呼ぶ（callFunctionG。ADR-015 の追記）
  bound.pyBound = { fn: v, self };
  return bound;
}

/** クラスの属性 v を、インスタンス inst（なければクラス cls から）取り出したときの値（staticmethod・classmethod・メソッド。ADR-012） */
export function fromClass(v, cls, inst) {
  if (hasSpecial(v, '__get__')) return callSpecial(v, '__get__', [inst ?? null, cls]);   // ディスクリプター（ADR-052）
  if (isStaticMethod(v)) return v.fn;
  if (isSingleDispatchMethod(v)) return v.bindTo(inst ?? null);   // self の次の引数の型で選ぶ関数（ADR-033）
  if (isClassMethod(v)) return bindMethod(v.fn, cls);
  return inst ? bindMethod(v, inst) : v;
}

const noAttr = (obj, name, loc) => missingAttr(obj, name, `${typeName(obj)} に ${name} という属性はありません`, loc);

/** obj.name = value。自作のクラスの __setattr__ があれば、それを呼ぶ（ADR-052） */
export function setAttr(obj, name, value, loc) {
  if (hasSpecial(obj, '__setattr__')) { callSpecial(obj, '__setattr__', [name, value]); return; }
  setAttrRaw(obj, name, value, loc);
}

function setAttrRaw(obj, name, value, loc) {
  checkFrozen(obj, name, loc);   // frozen の dataclass（ADR-021）
  if (isClass(obj) && obj.enumNames?.has(name)) throw new PyError('AttributeError', `列挙型のメンバー '${name}' には代入できません`, loc);
  if (isInstance(obj) && obj.cls.enumMembers && (name === 'name' || name === 'value')) {
    throw new PyError('AttributeError', `列挙型のメンバーの ${name} には代入できません`, loc);
  }
  if (isInstance(obj)) {
    const p = classLookup(obj.cls, name);
    if (isProperty(p)) {   // property への代入は setter を呼ぶ（ADR-012）
      if (!p.fset) throw new PyError('AttributeError', `${obj.cls.name} の property '${name}' には代入できません（setter がありません）`, loc);
      invoke(p.fset, [obj, value]);
      return;
    }
    if (hasSpecial(p, '__set__')) { callSpecial(p, '__set__', [obj, value]); return; }
    if (hasSpecial(p, '__delete__')) throw new PyError('AttributeError', '__set__', loc);   // CPython と同じ文面
  }
  if (isTuple(obj) && obj.pyCls) namedTupleSetAttr(obj, name, loc);   // 名前付きタプル（ADR-023）
  if (isInstance(obj) || isClass(obj)) { obj.attrs[name] = value; refreshInstanceDict(obj); noteHeapWrite(); return; }   // 書き換えの後に知らせる（ADR-016）。__dict__ も合わせる（ADR-027）
  if (obj?.__type__ === 'JSFunction') throw new PyError('NotImplemented', '関数に属性を付ける書き方はまだ対応していません', loc);
  if (isModule(obj)) throw new PyError('NotImplemented', 'モジュールの属性への代入はまだ対応していません', loc);
  throw new PyError('AttributeError', `${typeName(obj)} には属性を追加できません`, loc);
}

/**
 * リスト・deque・集合・辞書の複合代入（+=・*=・|=・&=・-=・^=）。その場で書き換える（同じ物を指す別の名前からも変化が見える。ADR-051）。
 * その場で書き換える組み合わせでなければ false（ふつうの演算をして代入し直す）
 */
export function updateInPlace(op, cur, rhs, loc) {
  const ctx = { loc };
  if (isDeque(cur)) {
    if (op !== '+') return false;
    DEQUE_TABLE.extend(cur, [rhs], {}, ctx);
  } else if (isList(cur)) {
    if (op === '+') cur.push(...iterate(rhs, loc));
    else if (op === '*' && (isInt(rhs) || isBool(rhs))) {
      const once = [...cur], k = num(rhs);
      if (k <= 0) cur.length = 0;
      for (let i = 1; i < k; i++) cur.push(...once);
    } else return false;
  } else if (isSet(cur) && !isFrozenSet(cur) && isSet(rhs)) {
    const m = { '|': 'update', '&': 'intersection_update', '-': 'difference_update', '^': 'symmetric_difference_update' }[op];
    if (!m) return false;
    SET_METHODS[m](cur, [rhs], {}, ctx);
  } else if (isDict(cur) && cur.subtype === 'Counter') {
    if (!'+-&|'.includes(op) || rhs?.subtype !== 'Counter') return false;
    const r = dictEntries(counterBinop(op, cur, rhs, loc));
    DICT_METHODS.clear(cur);
    for (const [k, v] of r) dictSet(cur, k, v, loc);
  } else if (isDict(cur) && op === '|') dictUpdateFrom(cur, [rhs], {}, 'dict', loc);
  else return false;
  noteHeapWrite();   // 書き換えの後に知らせる（ADR-016）
  return true;
}

/** del obj.name。自作のクラスの __delattr__ があれば、それを呼ぶ（ADR-052） */
export function delAttr(obj, name, loc) {
  if (hasSpecial(obj, '__delattr__')) { callSpecial(obj, '__delattr__', [name]); return; }
  delAttrRaw(obj, name, loc);
}

function delAttrRaw(obj, name, loc) {
  const d = isInstance(obj) ? classLookup(obj.cls, name) : undefined;
  if (hasSpecial(d, '__delete__')) { callSpecial(d, '__delete__', [obj]); return; }
  if (hasSpecial(d, '__set__')) throw new PyError('AttributeError', '__delete__', loc);   // CPython と同じ文面
  checkFrozen(obj, name, loc, true);   // frozen の dataclass（ADR-021）
  if ((isInstance(obj) || isClass(obj)) && Object.prototype.hasOwnProperty.call(obj.attrs, name)) { delete obj.attrs[name]; refreshInstanceDict(obj); noteHeapWrite(); return; }
  throw noAttr(obj, name, loc);
}

/** obj.name を取り出す。メソッドは、呼び出し可能な JS 関数（self を束縛したもの）を返す */
/** 反復の終わり（next()・send()）。value はジェネレーターの return の値（None なら持たない） */
function stopIteration(value, loc) {
  const has = value !== null && value !== undefined;
  return new PyRaise(makeException(EXCEPTIONS.StopIteration, has ? [value] : []), loc, `StopIteration${has ? `: ${str(value)}` : ''}（${loc?.line}行目）`);
}

export function getAttr(obj, name, loc) {
  try { return getAttrRaw(obj, name, loc); } catch (e) {
    // 属性が見つからないとき（property などの中の AttributeError も）は、自作のクラスの __getattr__ を呼ぶ（ADR-052）
    if (hasSpecial(obj, '__getattr__') && isAttributeError(e)) return callSpecial(obj, '__getattr__', [name]);
    throw e;
  }
}

/** object の特殊メソッド（super().__init__() など）。self に結び付けて返す。なければ undefined */
function objectAttr(name, self) {
  const m = Object.prototype.hasOwnProperty.call(OBJECT_METHODS, name) ? OBJECT_METHODS[name] : undefined;
  if (!m) return undefined;
  const fn = sign(m, 'object', name);
  return self === null || name === '__new__' ? fn : bindMethod(fn, self);
}

function getAttrRaw(obj, name, loc) {
  if (isModule(obj)) {
    if (Object.prototype.hasOwnProperty.call(obj.attrs, name)) return obj.attrs[name];
    throw missingInModule('AttributeError', obj.name, name, loc);
  }
  if (isInstance(obj)) {
    const cv = classLookup(obj.cls, name);
    if (isProperty(cv)) {   // property はインスタンスの属性より先に見る（ADR-012）
      if (!cv.fget) throw new PyError('AttributeError', `${obj.cls.name} の property '${name}' は読み出せません（getter がありません）`, loc);
      return invoke(cv.fget, [obj]);
    }
    // __set__ か __delete__ を持つディスクリプターは、インスタンスの属性より先に見る（ADR-052）
    if (hasSpecial(cv, '__get__') && (hasSpecial(cv, '__set__') || hasSpecial(cv, '__delete__'))) return fromClass(cv, obj.cls, obj);
    if (Object.prototype.hasOwnProperty.call(obj.attrs, name)) return obj.attrs[name];
    if (name === 'args' && obj.args) return obj.args;
    // StopIteration.value：ジェネレーターの return の値（ADR-018）
    if (name === 'value' && obj.args && obj.cls.mro.includes(EXCEPTIONS.StopIteration)) return obj.args[0] ?? null;
    // SystemExit.code：引数がなければ None、1 つならその値、2 つ以上なら args のタプル（CPython と同じ）
    if (name === 'code' && obj.args && obj.cls.mro.includes(EXCEPTIONS.SystemExit)) {
      const a = [...iterate(obj.args, loc)];
      return a.length === 0 ? null : a.length === 1 ? a[0] : obj.args;
    }
    // ExceptionGroup の message・exceptions（ADR-020）
    if (obj.args && obj.cls.mro.includes(EXCEPTIONS.BaseExceptionGroup)) {
      if (name === 'message') return obj.args[0] ?? '';
      if (name === 'exceptions') return makeTuple(Array.isArray(obj.args[1]) ? obj.args[1] : []);
    }
    if (name === '__class__') return obj.cls;
    if (obj.cls.enumMembers && (name === '_name_' || name === '_value_')) return obj.attrs[name.slice(1, -1)];   // 列挙型（ADR-021）
    if (name === '__dict__') return instanceDict(obj, loc);   // 書き換えるとインスタンスに届く辞書（ADR-027）
    if (isCachedProperty(cv)) {   // 初めて引いたときだけメソッドを呼び、結果をインスタンスの属性に入れる（ADR-026）
      const v = invoke(cv.fn, [obj]);
      obj.attrs[name] = v;
      refreshInstanceDict(obj);   // __dict__ も合わせる（ADR-027）
      noteHeapWrite();   // 書き換えの後に知らせる（ADR-016）
      return v;
    }
    if (cv !== undefined) return fromClass(cv, obj.cls, obj);
    if (obj.cls.enumMixin) {   // IntEnum・StrEnum：int・str のメソッドと属性（ADR-024）
      try { return getAttr(obj.attrs.value, name, loc); } catch (err) { if (!isAttributeError(err)) throw err; }
    }
    const om = objectAttr(name, obj);
    if (om) return om;
    throw noAttr(obj, name, loc);
  }
  if (isClass(obj)) {
    if (name === '__name__') return obj.name;
    if (name === '__mro__') return makeTuple(obj.mro);   // Generic・Protocol を基底にしたクラスの確かめなど（ADR-022）
    if (name === '__bases__') return makeTuple(obj.bases);   // 名前付きタプルの (tuple,) など（ADR-023）
    // 列挙型の名前 → メンバーの対応（別名も。CPython は mappingproxy。ADR-021）
    if (name === '__members__' && obj.enumNames) return makeDict([...obj.enumNames]);
    const v = classLookup(obj, name);
    if (v !== undefined) return fromClass(v, obj, null);
    const om = objectAttr(name, name === '__init_subclass__' ? obj : null);
    if (om) return om;
    throw missingAttr(obj, name, `クラス ${obj.name} に ${name} という属性はありません`, loc);   // CPython：type object 'A' has no attribute 'x'
  }
  if (isProperty(obj)) {   // @x.setter
    if (name === 'setter') return def('property.setter', (args) => makeProperty(obj.fget, args[0]));
    if (name === 'getter') return def('property.getter', (args) => makeProperty(args[0], obj.fset));
    if (name === 'fget') return obj.fget;
    if (name === 'fset') return obj.fset;
    throw noAttr(obj, name, loc);
  }
  if (obj && obj.__type__ === 'PySuper') {
    const mro = isInstance(obj.self) ? obj.self.cls.mro : obj.self.mro;
    const v = classLookup(isInstance(obj.self) ? obj.self.cls : obj.self, name, mro.indexOf(obj.cls) + 1);
    const om = v === undefined ? objectAttr(name, obj.self) : undefined;
    if (om) return om;
    if (v === undefined) throw missingAttr(obj, name, `super() の先に ${name} という属性はありません`, loc);
    if (isProperty(v)) return invoke(v.fget, [obj.self]);
    return isInstance(obj.self) ? fromClass(v, obj.self.cls, obj.self) : fromClass(v, obj.self, null);
  }
  // 名前付きタプル：フィールド、クラスの属性（_fields・_asdict・本体に書いたメソッドなど）、tuple のメソッドの順（ADR-023）
  if (isTuple(obj) && obj.pyCls) {
    const f = namedTupleField(obj, name);
    if (f !== undefined) return f;
    const cv = classLookup(obj.pyCls, name);
    if (isProperty(cv)) return invoke(cv.fget, [obj]);
    if (name === '__class__') return obj.pyCls;
    if (cv !== undefined) return fromClass(cv, obj.pyCls, obj);
  }
  // 組み込みの関数の属性（itertools.chain.from_iterable など。ADR-022）
  if (typeof obj === 'function' && obj.pyAttrs && Object.prototype.hasOwnProperty.call(obj.pyAttrs, name)) return obj.pyAttrs[name];
  if (typeof obj === 'function' && name === '__name__') {
    const n = obj.pyName ?? obj.name;
    return obj.isType ? n.slice(n.lastIndexOf('.') + 1) : n;   // 型の __name__ はモジュールの名前を除く（itertools.chain → chain。repr・エラーの文面は付けたまま。ADR-028）
  }
  if (obj?.__type__ === 'JSFunction' && name === '__name__') return obj.wrappedName ?? obj.name;   // 自作の関数の名前（デコレーターでよく使う。ADR-012。functools.wraps で写した名前。ADR-022）
  if (obj?.__type__ === 'JSFunction' && name === '__wrapped__' && obj.wrapped !== undefined) return obj.wrapped;
  // ジェネレーターの send・close（ADR-018）
  if (obj instanceof PyGenerator && (name === 'send' || name === 'close')) {
    return sign(def(`generator.${name}`, (args, _k, ctx) => {
      const r = generatorResume(obj, name, args[0] ?? null, ctx.loc);
      if (name === 'close') return null;
      if (!r.done) return r.value;
      throw stopIteration(r.value, ctx.loc);
    }), 'generator', name);
  }
  if (obj instanceof PyGenerator && name === '__name__') return obj.name;
  // コルーチンの close・__name__（ADR-020）
  if (obj instanceof PyCoroutine && name === 'close') {
    return sign(def('coroutine.close', (_a, _k, ctx) => { generatorResume(obj, 'close', null, ctx.loc); return null; }), 'coroutine', 'close');
  }
  if (obj instanceof PyCoroutine && name === '__name__') return obj.name;
  // asyncio の Task・Future・Queue・Lock・Event・TaskGroup（ADR-020）
  if (typeof obj?.pyGetAttr === 'function') {
    const v = obj.pyGetAttr(name, loc);
    if (v !== undefined) return typeof v?.pyName === 'string' && !v.pySig ? sign(v, typeof v === 'function' ? 'methods' : 'waiting', v.pyName) : v;   // 引数の決まり（ADR-049）
  }
  // slice の start・stop・step・indices()、range の start・stop・step（ADR-038）
  if ((obj instanceof PySlice || obj instanceof PyRange) && (name === 'start' || name === 'stop' || name === 'step')) return obj[name];
  if (obj instanceof PySlice && name === 'indices') {
    return sign(def('slice.indices', (args, _k, ctx) => {
      const n = toInt(args[0], ctx.loc, 'slice.indices()');
      if (n < 0) throw new PyError('ValueError', 'slice.indices() の長さに負の数は使えません', ctx.loc);
      return makeTuple(sliceAdjust(n, obj, ctx.loc));
    }), 'slice', 'indices');
  }
  // int・float の属性 real・imag など（ADR-025）
  const props = isInt(obj) || isBool(obj) ? INT_PROPS : isFloat(obj) ? FLOAT_PROPS : null;
  if (props && Object.prototype.hasOwnProperty.call(props, name)) return props[name](obj);
  const table = isDeque(obj) ? DEQUE_TABLE : isList(obj) ? LIST_METHODS : isStr(obj) ? STR_METHODS
    : isDict(obj) && obj.subtype === 'Counter' ? COUNTER_TABLE : isDict(obj) ? DICT_METHODS : isFrozenSet(obj) ? FROZENSET_METHODS : isSet(obj) ? SET_METHODS
    : isTuple(obj) ? { index: LIST_METHODS.index, count: LIST_METHODS.count }
    : isInt(obj) || isBool(obj) ? INT_METHODS : isFloat(obj) ? FLOAT_METHODS : null;
  const m = table && Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null;
  // 型から取り出したメソッド（str.upper など。map(str.upper, xs)）：最初の引数が self（ADR-052）
  if (typeof obj === 'function' && obj.isType && Object.prototype.hasOwnProperty.call(TYPE_METHODS, obj.pyName) && Object.prototype.hasOwnProperty.call(TYPE_METHODS[obj.pyName], name)) {
    return def(`${obj.pyName}.${name}`, (args, kwargs, ctx) => {
      if (!args.length) throw new PyError('TypeError', `${obj.pyName}.${name}() には、最初の引数に ${obj.pyName} の値を渡します`, ctx.loc);
      if (!TYPE_TESTS[obj.pyName](args[0])) throw new PyError('TypeError', `${obj.pyName}.${name}() の最初の引数は ${obj.pyName} でなければなりません（${typeName(args[0])} が渡されました）`, ctx.loc);
      return ctx.call(getAttr(args[0], name, ctx.loc), args.slice(1), kwargs);
    });
  }
  // 型（str・int など）の属性は、値の種類ではなく型の名前で言う（ADR-051）
  if (!m) throw missingAttr(obj, name, typeof obj === 'function' && obj.isType ? `クラス ${obj.pyName} に ${name} という属性はありません` : `${typeName(obj)} に ${name} という属性はありません`, loc);
  const owner = isBool(obj) ? 'int' : isDeque(obj) ? 'deque' : typeName(obj);
  return sign(def(`${typeName(obj)}.${name}`, (args, kwargs, ctx) => m(obj, args, kwargs, ctx)), owner, name);   // 引数の決まり（ADR-049）
}
