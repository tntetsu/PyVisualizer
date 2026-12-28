/**
 * interpreter.js — Python 評価器
 *
 * JSInterpreter の共通コア（js-interpreter/core：Recorder・制御シグナル・Scope・クローン）を使い、
 * Python の意味論（スコープ・演算・真偽・反復）だけをここで実装する。
 *
 * 評価器の形はジェネレーター＋トランポリン（ADR-015。GoVisualizer の ADR-005 の写し）：子を評価する関数は function* で、
 * 子の評価は `yield evaluate(…)` で駆動役（共通コアの drive）に渡す。Python の再帰が深くなっても JS のスタックは
 * 深くならない。記録は共通コアの Recorder の enter()・exit() で、子の評価をはさむ。
 * 組み込みの側から利用者の関数を呼ぶ所（ctx.call・特殊メソッド）は、同期の callFunction（入れ子の駆動役）を使う。
 */
import {
  Recorder, Scope, createCloner, ReturnSignal, BreakSignal, ContinueSignal, ThrowSignal,
} from 'js-interpreter/core';
import {
  PyError, PyRange, PySlice, sliceInts, sliceAdjust, makeFloat, floatDivmod, floatPow, makeTuple, makeDict, dictSet, dictGet, dictDelete, dictEntries, dictHas, intOp, normInt, big,
  makeSet, setLike, setAdd, setHas, isSet, isSeq, NOT_IMPLEMENTED, ELLIPSIS,
  isFloat, isInt, isBool, isNum, isStr, isTuple, isList, isDict, num, typeName,
  truthy, repr, str, pyEq, pyCmp, richCompare, iterate, contains, pyCloneHook, PyTraceback, mixinValue,
  PyIterator, PyGenerator, PyCoroutine, setGeneratorResume,
} from './values.js';
import { asIndex, hasSpecial, isAttributeError } from './special.js';   // ADR-052
import { missingInModule, knownBuiltin, checkClassSpecials } from './unsupported.js';   // ADR-051
import { BUILTINS, getAttr, setAttr, delAttr, updateInPlace, formatValue, percentFormat, mappingEntries, fromClass } from './builtins.js';
import { applySignature } from './signatures.js';
import {
  PyClass, ObjectClass, isClass, isInstance, isExceptionClass, isException, makeInstance, makeException,
  classLookup, PyRaise, toPyException, setInvoker, EXCEPTIONS, callSpecial, invoke,
} from './objects.js';
import { importModule } from './modules.js';
import { typeSubscript, isTypeLike, typeUnion, TypedDictClass, makeTypedDict } from './lib/typing.js';
import { buildNamedTuple, isNamedTupleClass, namedTupleFromBody, namedTupleFunctional } from './lib/namedtuple.js';
import { missingItem, isCounter, counterBinop, shallowCopy } from './lib/collections.js';
import {
  finishClass, checkBases, checkEnumRedefine, checkAbstract, isEnumClass, enumLookup, enumByName, ABCMeta, builtinTypeBase,
} from './lib/classlib.js';
// 駆動役（ADR-015）と書き込みの追跡（ADR-016）は共通コアのもの（JSInterpreter の ADR-019。台帳 XR-030）
import { drive, Trampoline, PAUSE, TrackedMap, noteHeapWrite } from 'js-interpreter/core';
import { PyRecorder } from './flows.js';
import { setAsyncHooks, isFuture, emitAsyncWarnings } from './asyncio.js';
import { setThreadingHooks, threadSnapshotHook } from './lib/threading.js';

export const MAX_RECURSION = 1000;

/** スナップショット用のクローン（tuple の印を保つ） */
// スレッドのインスタンスは、その時の repr を持たせて写す（ADR-048）
export const cloneValue = createCloner((v, clone, seen) => threadSnapshotHook(v, clone, seen) ?? pyCloneHook(v, clone, seen));

/**
 * Python 用の Recorder：値のクローンに cloneValue を使う。print は recorder.write() で出力の断片として記録する。
 * share：変わっていない写しを前のイベントと共有する（JSInterpreter の ADR-018）。trackWrites：書き込みを数えて、外側のフレームを
 * 写さずに済ませる（ADR-016、共通コアの write-tracking.js）。どちらも既定。false は、あり・なしのトレースを比べるテストに使う
 */
export function createRecorder(maxSteps = 0, { share = true, trackWrites = true, flowStacks = false } = {}) {
  // 実行の流れ（ジェネレーター。ADR-018）を記録する。flowStacks：スレッドを使うプログラムは、止まっているスレッドの変数も写す（ADR-048）
  return new PyRecorder(maxSteps, { clone: cloneValue, share, trackWrites, flowStacks });
}

/** Python のスコープ（関数の呼び出しごと・モジュール）。pyScope に静的に集めたローカル・global・nonlocal を持つ */
export class PyScope extends Scope {
  constructor(parent = null, kind = 'function', pyScope = null) {
    super(parent, kind);
    this.bindings = new TrackedMap(this);   // 書き込みを数える（共通コアの TrackedMap。ADR-016）
    this.pyScope = pyScope;
  }
}

// ── スコープ ──────────────────────────────────────────────────────────────────

/** 関数本体で代入される名前（ローカル）と global/nonlocal 宣言を静的に集める */
function analyzeScope(fnNode) {
  const locals = new Set(), globals = new Set(), nonlocals = new Set();
  let isGenerator = false;
  const addTarget = (t) => {
    if (!t) return;
    if (t.type === 'Identifier') locals.add(t.name);
    else if (t.type === 'SpreadElement') addTarget(t.argument);
    else if (t.type === 'TupleExpression' || t.type === 'ArrayExpression') t.elements.forEach(addTarget);
  };
  // 内包表記の中の n := … は、内包表記を含む関数のローカル（PEP 572）
  const walrusIn = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walrusIn); return; }
    if (n.type === 'NamedExpression') locals.add(n.target.name);
    if (n.type === 'FunctionDeclaration' || n.type === 'ArrowFunctionExpression') return;
    for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'end' && k !== 'range' && k !== 'pyScope') walrusIn(n[k]);
  };
  for (const p of fnNode.params) { const name = paramName(p); if (name) locals.add(name); }
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    switch (n.type) {
      case 'FunctionDeclaration': locals.add(n.id.name); n.params.forEach(p => p.type === 'AssignmentPattern' && walk(p.right)); return;
      case 'ArrowFunctionExpression': n.params.forEach(p => p.type === 'AssignmentPattern' && walk(p.right)); return;
      case 'GlobalStatement': {
        const set = n.kind === 'global' ? globals : nonlocals;
        n.names.forEach(x => set.add(x));
        return;
      }
      case 'AssignmentExpression':
        for (const t of [n.left, ...(n.extraTargets ?? [])]) { addTarget(t); if (t.type !== 'Identifier') walk(t); }
        walk(n.right);
        return;
      case 'ForOfStatement': addTarget(n.left); walk(n.right); walk(n.body); walk(n.orelse); return;
      case 'NamedExpression': locals.add(n.target.name); walk(n.value); return;
      case 'YieldExpression': isGenerator = true; walk(n.argument); return;   // yield があればジェネレーター関数（ADR-018）
      case 'WithStatement': for (const it of n.items) { walk(it.context); addTarget(it.target); } walk(n.body); return;
      case 'MatchCase': patternNames(n.pattern).forEach(x => locals.add(x)); walk(n.guard); walk(n.body); return;
      case 'EmptyStatement': if (n.annotated) locals.add(n.annotated); return;   // 関数の中の「x: int」（ADR-011）
      case 'DeleteStatement': n.targets.forEach(t => (t.type === 'Identifier' ? locals.add(t.name) : walk(t))); return;
      case 'ExceptHandler': if (n.name) locals.add(n.name); walk(n.exType); walk(n.body); return;
      case 'ImportStatement': n.names.forEach(x => locals.add(x.alias ?? x.name.split('.')[0])); return;
      case 'ImportFromStatement': n.names.forEach(x => locals.add(x.alias ?? x.name)); return;
      // クラスの名前はローカル。クラスの本体は別のスコープなので、基底クラスの式だけを見る
      case 'ClassDeclaration': locals.add(n.id.name); walk(n.bases); return;
      // 内包表記は自分のスコープを持つ。外側のスコープで評価されるのは最初の iter だけ
      case 'ListComprehension': case 'SetComprehension': case 'DictComprehension': case 'GeneratorExpression':
        walk(n.generators[0].iter); walrusIn(n); return;
    }
    for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'end' && k !== 'range') walk(n[k]);
  };
  walk(fnNode.expression ? fnNode.body : fnNode.body.body);
  for (const g of [...globals, ...nonlocals]) locals.delete(g);
  return { locals, globals, nonlocals, isGenerator };
}

const rootOf = (env) => { let e = env; while (e.parent) e = e.parent; return e; };

function lookupGlobal(name, env, loc) {
  const root = rootOf(env);
  if (root.bindings.has(name)) return root.bindings.get(name);
  if (Object.prototype.hasOwnProperty.call(BUILTINS, name)) return BUILTINS[name];
  if (name === '__name__') return '__main__';   // 実行するプログラムはいつも __main__（if __name__ == "__main__":。ADR-032）
  throw knownBuiltin(name, loc) ?? new PyError('NameError', `'${name}' という名前は定義されていません`, loc);
}

function lookup(name, env, loc) {
  const scope = env.pyScope;
  if (!scope) return lookupGlobal(name, env, loc);
  if (scope.globals.has(name)) return lookupGlobal(name, env, loc);
  if (scope.locals.has(name)) {
    if (env.bindings.has(name)) return env.bindings.get(name);
    // クラスの本体では、まだ代入していない名前は外側（グローバル・組み込み）を探す
    if (env.kind !== 'class') throw new PyError('UnboundLocalError', `ローカル変数 '${name}' に値を入れる前に使っています`, loc);
  }
  for (let e = env.parent; e && e.pyScope; e = e.parent) {
    if (e.bindings.has(name)) return e.bindings.get(name);
  }
  return lookupGlobal(name, env, loc);
}

/**
 * 関数の最初の引数（index 番目。singledispatchmethod は self の次）の型注釈を、関数を定義した所の名前で引く
 * （functools.singledispatch の register。ADR-030・ADR-033）。名前（int・Point）と、ドットでつないだ名前（shapes.Circle）だけを扱う。注釈がなければ undefined
 */
export function resolveFirstAnnotation(fn, loc, index = 0) {
  const text = fn?.paramSpec?.[index]?.annotation;
  if (text === undefined) return undefined;
  if (!/^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/.test(text)) throw new PyError('NotImplemented', `register() で、型注釈「${text}」から型を決める形 はまだ対応していません`, loc);
  const [head, ...rest] = text.split('.');
  let v = lookup(head, fn.closure, loc);
  for (const name of rest) v = getAttr(v, name, loc);
  return v;
}

function assignName(name, value, env, loc) {
  const scope = env.pyScope;
  if (scope?.globals.has(name)) { rootOf(env).bindings.set(name, value); return; }
  if (scope?.nonlocals.has(name)) {
    for (let e = env.parent; e && e.pyScope; e = e.parent) {
      if (e.bindings.has(name)) { e.bindings.set(name, value); return; }
    }
    throw new PyError('SyntaxError', `nonlocal '${name}' に対応する外側の変数がありません`, loc);
  }
  if (env.enumBody) checkEnumRedefine(env, name, value, loc);   // 列挙型の本体で同じメンバーを 2 回（ADR-021）
  env.bindings.set(name, value);
}

// ── 演算 ──────────────────────────────────────────────────────────────────────

/**
 * 0 で割ったときの例外。英語の文面は CPython と同じく、演算と型で変わる（messages-en.js。int の / は division by zero、
 * int の // は integer division or modulo by zero、float の % は float modulo など）ので、日本語の文面にも演算と型を書き分ける
 * @param {'/'|'//'|'%'|'**'} op（divmod() の小数は builtins.js）
 * @param {boolean} float どちらかが float か
 */
const ZERO_DIV_MESSAGES = {
  '/':      ['0 で割ることはできません', '0 で割ることはできません（小数の割り算）'],
  '//':     ['0 で割ることはできません（整数の切り捨て除算）', '0 で割ることはできません（小数の切り捨て除算）'],
  '%':      ['0 で割った余りは求められません（整数）', '0 で割った余りは求められません（小数）'],
  '**':     ['0 を負の数で累乗することはできません', '0 を負の数で累乗することはできません'],
};
const zeroDiv = (loc, op, float) => new PyError('ZeroDivisionError', ZERO_DIV_MESSAGES[op][float ? 1 : 0], loc);

/** float を含む演算：JS の number で計算して float にする */
const fl = (a, b, loc, f) => makeFloat(f(toFloat(a, loc), toFloat(b, loc)));
/** 小数の計算に使う値。小数にできないほど大きな整数は、CPython と同じく OverflowError（inf にしない） */
const toFloat = (v, loc) => {
  const x = num(v);
  if (typeof v === 'bigint' && !Number.isFinite(x)) throw new PyError('OverflowError', '整数が大きすぎて小数にできません', loc);
  return x;
};
/** int（bool を含む）どうしか */
const bothInt = (a, b) => (isInt(a) || isBool(a)) && (isInt(b) || isBool(b));
const isZero = (v) => num(v) === 0;

const OP_METHODS = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'truediv', '//': 'floordiv', '%': 'mod', '**': 'pow', '&': 'and', '|': 'or', '^': 'xor', '<<': 'lshift', '>>': 'rshift' };
/** shown：エラーの文に書く演算子（複合代入なら +=） */
export function binop(op, a, b, loc, shown = op) {
  a = mixinValue(a);   // IntEnum・StrEnum のメンバーは値で計算する（結果はふつうの int・str。ADR-024）
  b = mixinValue(b);
  if ((isInstance(a) || isInstance(b)) && OP_METHODS[op]) {
    const name = `__${OP_METHODS[op]}__`, rname = `__r${OP_METHODS[op]}__`;
    const tries = [[a, name, b]];
    if (!isInstance(a) || !isInstance(b) || a.cls !== b.cls) {   // 同じクラスどうしなら __r…__ は呼ばない（CPython と同じ）
      // 右が左の派生クラスで、__r…__ を書き直していれば、右を先に呼ぶ（CPython と同じ。ADR-052）
      const first = isInstance(a) && isInstance(b) && b.cls.mro.includes(a.cls) && classLookup(b.cls, rname) !== classLookup(a.cls, rname);
      tries[first ? 'unshift' : 'push']([b, rname, a]);
    }
    for (const [v, m, o] of tries) {
      const r = callSpecial(v, m, [o]);
      if (r !== undefined && r !== NOT_IMPLEMENTED) return r;
    }
  }
  if ('+-&|'.includes(op) && isCounter(a) && isCounter(b)) return counterBinop(op, a, b, loc);   // ADR-013
  const nums = isNum(a) && isNum(b);
  const ints = bothInt(a, b);
  switch (op) {
    case '+':
      if (ints) return intOp('+', a, b);
      if (nums) return fl(a, b, loc, (x, y) => x + y);
      if (isStr(a) && isStr(b)) return a + b;
      if (isList(a) && isList(b)) return [...a, ...b];
      if (isTuple(a) && isTuple(b)) return makeTuple([...a, ...b]);
      break;
    case '-':
      if (isSet(a) && isSet(b)) return setLike(a, a.filter(x => !setHas(b, x)));
      if (ints) return intOp('-', a, b);
      if (nums) return fl(a, b, loc, (x, y) => x - y);
      break;
    case '*':
      if (ints) return intOp('*', a, b);
      if (nums) return fl(a, b, loc, (x, y) => x * y);
      for (const [s, n] of [[a, b], [b, a]]) {
        if ((isInt(n) || isBool(n)) && (isStr(s) || isSeq(s))) {
          const k = Math.max(0, num(n));
          if (isStr(s)) return s.repeat(k);
          const out = [];
          for (let i = 0; i < k; i++) out.push(...s);
          return isTuple(s) ? makeTuple(out) : out;
        }
      }
      break;
    case '/':
      if (nums) {
        if (isZero(b)) throw zeroDiv(loc, '/', !ints);
        // int どうしの割り算は、大きな整数でも正確な商に近い値になるよう BigInt で割ってから小数部を足す
        if (ints && (typeof a === 'bigint' || typeof b === 'bigint')) {
          const A = big(a), B = big(b), q = A / B;
          return makeFloat(Number(q) + Number(A - q * B) / Number(B));
        }
        return fl(a, b, loc, (x, y) => x / y);
      }
      break;
    case '//':
      if (nums) {
        if (isZero(b)) throw zeroDiv(loc, '//', !ints);
        return ints ? intOp('//', a, b) : fl(a, b, loc, (x, y) => floatDivmod(x, y)[0]);
      }
      break;
    case '%':
      if (isStr(a)) return percentFormat(a, b, loc, getItem);
      if (nums) {
        if (isZero(b)) throw zeroDiv(loc, '%', !ints);
        return ints ? intOp('%', a, b) : fl(a, b, loc, (x, y) => floatDivmod(x, y)[1]);
      }
      break;
    case '**':
      if (nums) {
        if (isZero(a) && num(b) < 0) throw zeroDiv(loc, '**', true);
        if (ints && num(b) >= 0) return intOp('**', a, b);
        const [x, y] = [num(a), num(b)], r = floatPow(x, y);
        // 有限の数どうしの累乗があふれたら OverflowError（CPython と同じ。10.0 ** 400）
        if (!Number.isFinite(r) && !Number.isNaN(r) && Number.isFinite(x) && Number.isFinite(y)) {
          throw new PyError('OverflowError', '小数の累乗の結果が大きすぎます（Numerical result out of range）', loc);
        }
        return makeFloat(r);
      }
      break;
    case '&': case '|': case '^': case '<<': case '>>':
      if (isSet(a) && isSet(b) && op !== '<<' && op !== '>>') {
        // 結果は左の値と同じ種類（frozenset | set は frozenset。ADR-039）
        if (op === '|') return setLike(a, [...a, ...b]);
        if (op === '&') return setLike(a, a.filter(x => setHas(b, x)));
        return setLike(a, [...a.filter(x => !setHas(b, x)), ...b.filter(x => !setHas(a, x))]);
      }
      if (ints) {
        if ((op === '<<' || op === '>>') && num(b) < 0) throw new PyError('ValueError', 'シフトする量に負の数は使えません', loc);
        return intOp(op, a, b);
      }
      if (op === '|' && isDict(a) && isDict(b)) {   // 辞書を合わせた新しい辞書（ADR-051）
        const d = shallowCopy(a);
        for (const [k, v] of dictEntries(b)) dictSet(d, k, v, loc);
        return d;
      }
      if (op === '|' && isTypeLike(a) && isTypeLike(b) && (a !== null || b !== null)) return typeUnion(a, b);   // int | None（ADR-022）
      break;
  }
  throw new PyError('TypeError', `「${shown}」は ${typeName(a)} と ${typeName(b)} の組み合わせには使えません`, loc);
}

/** 複合代入（a += b）。リスト・集合・辞書はその場で書き換え、ほかは a + b を代入し直す（ADR-051）。自作のクラスは __iadd__ などを先に呼ぶ（ADR-052） */
function augmentedOp(op, cur, rhs, loc) {
  const r = callSpecial(cur, `__i${OP_METHODS[op]}__`, [rhs]);
  if (r !== undefined && r !== NOT_IMPLEMENTED) return r;
  return updateInPlace(op, cur, rhs, loc) ? cur : binop(op, cur, rhs, loc, `${op}=`);
}

export function compare(op, a, b, loc) {
  switch (op) {
    case '==': return pyEq(a, b);
    case '!=': return !pyEq(a, b);
    case '<': case '>': case '<=': case '>=':
      if (isSet(a) && isSet(b)) {
        const sub = (x, y) => x.every(e => setHas(y, e));
        return { '<': sub(a, b) && a.length < b.length, '<=': sub(a, b), '>': sub(b, a) && b.length < a.length, '>=': sub(b, a) }[op];
      }
      break;
  }
  switch (op) {
    case '<': case '>': case '<=': case '>=': return richCompare(a, b, op, loc);
    case 'in':     return contains(b, a, loc);
    case 'not in': return !contains(b, a, loc);
    case 'is':     return a === b || (a == null && b == null);
    case 'is not': return !(a === b || (a == null && b == null));
  }
  throw new PyError('SyntaxError', `未知の比較演算子 ${op}`, loc);
}

/** 単項演算（not・-・+・~）。operator モジュールの neg・pos・invert・not_ も使う（ADR-045） */
export function unaryOp(op, v0, loc) {
  const v = op === 'not' ? v0 : mixinValue(v0);   // IntEnum のメンバーは値で（-P.HIGH。ADR-024）
  // インスタンスの -x・+x・~x は __neg__・__pos__・__invert__ を呼ぶ（timedelta など。ADR-013・052）
  if (isInstance(v) && op !== 'not') {
    const r = callSpecial(v, { '-': '__neg__', '+': '__pos__', '~': '__invert__' }[op]);
    if (r !== undefined && r !== NOT_IMPLEMENTED) return r;
  }
  switch (op) {
    case 'not': return !truthy(v);
    case '-': if (isNum(v)) return isFloat(v) ? makeFloat(-v.v) : intOp('-', 0, v); break;
    case '+': if (isNum(v)) return isFloat(v) ? v : intOp('+', 0, v); break;
    case '~': if (isInt(v) || isBool(v)) return normInt(~big(v)); break;
  }
  throw new PyError('TypeError', `単項の「${op}」は ${typeName(v)} には使えません`, loc);
}

// ── 添字・スライス ────────────────────────────────────────────────────────────

/** @param {boolean} [assign] 代入・削除の添字か（範囲外のメッセージを CPython の list assignment index out of range に対応させる） */
function normIndex(seq, key0, loc, assign = false) {
  const key = asIndex(key0, loc);
  if (!(isInt(key) || isBool(key))) {
    throw new PyError('TypeError', `${typeName(seq)} の添字は整数でなければなりません（${typeName(key)} が指定されました）`, loc);
  }
  const n = seq instanceof PyRange ? seq.exactLength : seq.length;
  const i = key < 0 ? intOp('+', key, n) : isBool(key) ? num(key) : key;   // 大きな range（個数が 2**53 を超える）でも正確に
  if (i < 0 || i >= n) {
    throw new PyError('IndexError', assign
      ? `${typeName(seq)} の範囲外の位置 ${num(key)} は変更・削除できません（長さ ${n}）`
      : `${typeName(seq)} の範囲外の位置 ${num(key)} を指定しています（長さ ${n}）`, loc);
  }
  return i;
}

export function getItem(obj, key, loc) {
  key = mixinValue(key);   // ADR-024
  if (!isEnumClass(obj)) obj = mixinValue(obj);
  if (isDict(obj)) {
    // Counter はない要素を 0、defaultdict は factory() の値を入れて返す（ADR-013）
    if (obj.subtype && !dictHas(obj, key, loc)) {
      const v = missingItem(obj, key, loc);
      noteHeapWrite();   // defaultdict は読み出しで入れる（書き込みの後に知らせる。ADR-016）
      if (v !== undefined) return v;
    }
    return dictGet(obj, key, loc);
  }
  // 自作のクラスの __getitem__（a[1:3] は slice(1, 3, None) を渡す。ADR-038）
  if (isInstance(obj) && classLookup(obj.cls, '__getitem__') !== undefined) return callSpecial(obj, '__getitem__', [key]);
  if (key instanceof PySlice) return getSlice(obj, key, loc);
  if (obj instanceof PyRange) return obj.at(normIndex(obj, key, loc));
  if (isStr(obj) || isSeq(obj)) return obj[normIndex(obj, key, loc)];
  if (isEnumClass(obj)) return enumByName(obj, key, loc);   // Color['RED']（ADR-021）
  if (isClass(obj) && classLookup(obj, '__class_getitem__') !== undefined) return invoke(fromClass(classLookup(obj, '__class_getitem__'), obj, null), [key]);   // ADR-052
  // 型の添字：typing の List[int]、組み込みの list[int]、Generic のクラスの Stack[int]（ADR-022）
  if (typeof obj?.pyGetItem === 'function') return obj.pyGetItem(key, loc);
  const t = typeSubscript(obj, key, loc);
  if (t !== undefined) return t;
  if (isClass(obj)) throw new PyError('TypeError', `クラス ${obj.name} には [ ] で添字を付けられません`, loc);
  throw new PyError('TypeError', `${typeName(obj)} には [ ] で添字を付けられません`, loc);
}

function setItem(obj, key, value, loc) {
  key = mixinValue(key);   // ADR-024
  // 書き換えの後に知らせる（dictSet は __eq__ を呼びうるので、前に知らせると、その記録で使われてしまう。ADR-016）
  if (isDict(obj)) { dictSet(obj, key, value, loc); noteHeapWrite(); return; }
  if (isInstance(obj) && classLookup(obj.cls, '__setitem__') !== undefined) { callSpecial(obj, '__setitem__', [key, value]); return; }   // ADR-038
  if (key instanceof PySlice && isList(obj)) { setSlice(obj, key, value, loc); return; }
  if (isList(obj)) { obj[normIndex(obj, key, loc, true)] = value; noteHeapWrite(); return; }
  throw new PyError('TypeError', `${typeName(obj)} の要素は変更できません`, loc);
}

/**
 * del obj[key]（ADR-038 で setItem と同じ形にした）。辞書・自作のクラスの __delitem__・リスト（スライスも）。
 * 組み込みの辞書・リストを書き換えたら true（呼んだ側が書き換えの後に知らせる。ADR-016）
 */
function delItem(obj, key, loc) {
  key = mixinValue(key);
  if (isDict(obj)) { dictDelete(obj, key, loc); return true; }
  if (isInstance(obj) && classLookup(obj.cls, '__delitem__') !== undefined) { callSpecial(obj, '__delitem__', [key]); return false; }
  if (key instanceof PySlice && isList(obj)) {
    const idx = new Set(sliceIndices(obj.length, ...sliceInts(key, loc), loc));
    const keep = obj.filter((_, i) => !idx.has(i));
    obj.splice(0, obj.length, ...keep);
    return true;
  }
  if (isList(obj)) { obj.splice(normIndex(obj, key, loc, true), 1); return true; }
  throw new PyError('TypeError', `${typeName(obj)} の要素は消せません`, loc);
}

function sliceIndices(len, lo, hi, st, loc) {
  const step = st ?? 1;
  if (step === 0) throw new PyError('ValueError', 'スライスの step に 0 は使えません', loc);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const adj = (v) => (v < 0 ? v + len : v);
  let start, stop;
  if (step > 0) {
    start = lo == null ? 0 : clamp(adj(lo), 0, len);
    stop = hi == null ? len : clamp(adj(hi), 0, len);
  } else {
    start = lo == null ? len - 1 : clamp(adj(lo), -1, len - 1);
    stop = hi == null ? -1 : clamp(adj(hi), -1, len - 1);
  }
  const out = [];
  for (let i = start; step > 0 ? i < stop : i > stop; i += step) out.push(i);
  return out;
}

function getSlice(obj, sl, loc) {
  const ints = sliceInts(sl, loc);
  if (obj instanceof PyRange) {   // range(10)[2:8:2] は range(2, 8, 2)（CPython と同じ）
    const [a, b, k] = sliceAdjust(obj.length, sl, loc);
    return new PyRange(obj.at(a), obj.at(b), intOp('*', obj.step, k));
  }
  if (isStr(obj)) return sliceIndices(obj.length, ...ints, loc).map(i => obj[i]).join('');
  if (isSeq(obj)) {
    const out = sliceIndices(obj.length, ...ints, loc).map(i => obj[i]);
    return isTuple(obj) ? makeTuple(out) : out;
  }
  throw new PyError('TypeError', `${typeName(obj)} はスライスできません`, loc);
}

// ── 関数 ──────────────────────────────────────────────────────────────────────

/** 引数の名前（KwOnlyMarker は null） */
function paramName(p) {
  switch (p.type) {
    case 'Identifier': return p.name;
    case 'AssignmentPattern': return p.left.name;
    case 'RestElement': case 'KeywordRestElement': return p.argument.name;
  }
  return null;
}

function* makeFunction(node, env, rt, depth, callDepth) {
  if (!node.pyScope) node.pyScope = analyzeScope(node);
  // 引数の仕様：pos（位置・キーワードどちらでも）・rest（*args）・kwonly（* の後ろ）・kwrest（**kwargs）。
  // デフォルト引数は def の時点で 1 回だけ評価する（Python の意味論）
  const spec = [];
  let afterStar = false;
  for (const p of node.params) {
    if (p.type === 'KwOnlyMarker') { afterStar = true; continue; }
    if (p.type === 'RestElement') { spec.push({ name: p.argument.name, kind: 'rest' }); afterStar = true; continue; }
    if (p.type === 'KeywordRestElement') { spec.push({ name: p.argument.name, kind: 'kwrest' }); continue; }
    spec.push({
      name: paramName(p), kind: afterStar ? 'kwonly' : 'pos',
      default: p.type === 'AssignmentPattern' ? yield evaluate(p.right, env, rt, depth, callDepth) : undefined,
      annotation: (p.left ?? p).annotationText,   // 型注釈の文字列（評価しない。singledispatch の register が引く。ADR-030）
    });
  }
  return {
    __type__: 'JSFunction',
    name: node.id ? node.id.name : '<lambda>',
    params: node.params,
    paramSpec: spec,
    body: node.body,
    expression: !!node.expression,
    isLambda: !!node.isLambda,
    isAsync: !!node.async,   // async def（ADR-020）
    closure: env.kind === 'class' ? env.parent : env,
    classEnv: env.kind === 'class' ? env : null,   // クラスができたら ownerClass を決める（super() のため）
    scope: node.pyScope,
  };
}

/**
 * 引数を束縛する。戻り値は引数の宣言順の値（コールスタックの表示用）。
 * 位置引数 → pos、余りは rest（なければ TypeError）。キーワード引数 → pos・kwonly、余りは kwrest（なければ TypeError）。
 */
export function bindArgs(fn, args, kwargs, env, loc) {
  const spec = fn.paramSpec;
  const fname = fn.qualName ?? fn.name;   // メッセージに使う名前（メソッドは A.f）
  const vals = new Map();
  const pos = spec.filter(p => p.kind === 'pos');
  const rest = spec.find(p => p.kind === 'rest');
  const kwrest = spec.find(p => p.kind === 'kwrest');
  args.slice(0, pos.length).forEach((a, i) => vals.set(pos[i].name, a));
  if (args.length > pos.length && !rest) {
    // 既定値のある引数があれば「2〜4 個」（CPython：takes from 2 to 4 positional arguments）
    const min = pos.filter(p => p.default === undefined).length;
    throw new PyError('TypeError', min < pos.length
      ? `${fname}() の位置引数は ${min}〜${pos.length} 個ですが、${args.length} 個渡されました`
      : `${fname}() の位置引数は ${pos.length} 個までですが、${args.length} 個渡されました`, loc);
  }
  if (rest) vals.set(rest.name, makeTuple(args.slice(pos.length)));
  const extra = makeDict();
  for (const [k, v] of Object.entries(kwargs)) {
    const p = spec.find(q => q.name === k && (q.kind === 'pos' || q.kind === 'kwonly'));
    if (!p) {
      if (!kwrest) throw new PyError('TypeError', `${fname}() に ${k} という名前の引数はありません`, loc);
      dictSet(extra, k, v, loc);
      continue;
    }
    if (vals.has(p.name)) throw new PyError('TypeError', `${fname}() の引数 ${k} が 2 回指定されています`, loc);
    vals.set(p.name, v);
  }
  if (kwrest) vals.set(kwrest.name, extra);
  // 変数は CPython と同じ順（位置引数 → キーワード専用引数 → *args → **kwargs）で作る（変数のビューの列の順になる）
  const order = { pos: 0, kwonly: 1, rest: 2, kwrest: 3 };
  for (const p of [...spec].sort((x, y) => order[x.kind] - order[y.kind])) {
    if (!vals.has(p.name)) {
      if (p.default === undefined) {
        throw new PyError('TypeError', `${fname}() の${p.kind === 'kwonly' ? 'キーワード専用' : ''}引数 '${p.name}' が渡されていません`, loc);
      }
      vals.set(p.name, p.default);
    }
    env.bindings.set(p.name, vals.get(p.name));
  }
  return spec.map(p => vals.get(p.name));
}

/** 関数を呼ぶ（同期。組み込みの側から利用者の関数を呼び戻す所で使う。その場で入れ子の駆動役を回す） */
export function callFunction(callee, args, kwargs, rt, depth, callDepth, loc, env = null) {
  return drive(callFunctionG(callee, args, kwargs, rt, depth, callDepth, loc, env));
}

/** 関数を呼ぶ（評価器の中から。`yield callFunctionG(…)`） */
function* callFunctionG(callee, args, kwargs, rt, depth, callDepth, loc, env = null) {
  // 取り出したメソッド（obj.m）：元の関数を self 付きで、この駆動役の上で呼ぶ（入れ子の駆動役を回すと、メソッドの再帰が JS のスタックを
  // 使って浅い所で止まり、メソッドの中でスレッドが待てない。ADR-015 の追記）
  if (typeof callee === 'function' && callee.pyBound) {
    return yield* callFunctionG(callee.pyBound.fn, [callee.pyBound.self, ...args], kwargs, rt, depth, callDepth, loc, env);
  }
  // 組み込みの引数の決まり（signatures.js。ADR-049）：知らない引数・多い引数を黙って捨てない。名前で渡した引数は位置に直す
  if (callee?.pySig) [args, kwargs] = applySignature(callee, args, kwargs, loc);
  if (typeof callee === 'function') {
    // 組み込みの関数・メソッドは、引数や self の中身を書き換えうる（list.append・random.shuffle・next など）。控えめに、いつも
    // 終わった後に知らせる（例外で終わっても）。中から利用者の関数を呼び戻すときは、その前にも知らせる（書き換えの後に呼び戻すと、
    // 呼び戻した先の記録が古い外側のフレームを使わないように）。ADR-016
    const rec = rt.recorder;
    try {
      return callee(args, kwargs, {
        rt, loc, env, callDepth,
        // 守り：今の組み込みは、書き換えてから ctx.call で呼び戻すことはない（sort の key も先に全部呼ぶ）。足したときのために知らせる。
        // map・filter は値を取り出す時に呼ぶ（ADR-018）。取り出す所のコールスタックが作った時と違えば、深さを取り出す所に合わせる
        call: (fn, a, kw = {}) => {
          noteHeapWrite();
          // 深さは評価器の側の値（記録器のずらし rec.shift を引いた値）で渡す
          const delta = rec ? rec.callStack.length - (rec.shift?.cd ?? 0) - callDepth : 0;
          if (delta === 0) return callFunction(fn, a, kw, rt, depth, callDepth, loc, env);
          return callFunction(fn, a, kw, rt, lastDepth(rec) + 1 - (rec.shift?.d ?? 0), callDepth + delta, loc, env);
        },
        binop: (op, a, b) => binop(op, a, b, loc),   // divmod・pow が演算子と同じ規則で計算するため
      });
    } finally {
      noteHeapWrite();
    }
  }
  if (isClass(callee)) return yield instantiate(callee, args, kwargs, rt, depth, callDepth, loc, env);
  // 呼べる物（functools の lru_cache・partial、typing の型など。ADR-022）：呼び出しを任せる。中の関数は駆動役の上で呼ぶ（`yield h.call(…)`）
  if (callee && typeof callee.pyCallG === 'function') {
    return yield* callee.pyCallG(args, kwargs, {
      call: (fn, a, kw = {}) => callFunctionG(fn, a, kw, rt, depth, callDepth, loc, env),
      isThrow: (r) => r instanceof ThrowSignal,
      loc, rt,
    });
  }
  // __call__ を持つクラスのインスタンス（ADR-050）：クラスから __call__ を取り出し、この駆動役の上で呼ぶ（インスタンスの属性は見ない。CPython と同じ）
  if (isInstance(callee)) {
    const m = classLookup(callee.cls, '__call__');
    if (m !== undefined) return yield* callFunctionG(fromClass(m, callee.cls, callee), args, kwargs, rt, depth, callDepth, loc, env);
  }
  if (!callee || callee.__type__ !== 'JSFunction') {
    throw new PyError('TypeError', `${typeName(callee)} は関数ではないので呼び出せません`, loc);
  }
  // モジュールのフレームも 1 段と数える（CPython と同じ。sum(998) までは動き、sum(999) で RecursionError。ADR-015）
  // 上限は sys.setrecursionlimit() で変えられる（ADR-044）
  const limit = rt.recursionLimit ?? MAX_RECURSION;
  if (callDepth + 2 > limit) {
    throw new PyError('RecursionError', `関数の呼び出しが ${limit} 段を超えました（再帰が止まっていない可能性があります）`, loc);
  }
  const fenv = new PyScope(callee.closure, 'function', callee.scope);
  fenv.fn = callee;   // super() が、実行中の関数（定義したクラス）と self を知るため
  const vals = bindArgs(callee, args, kwargs, fenv, loc);
  // ジェネレーター関数は、本体を動かさずにジェネレーターを返す（最初の next() で動き始める。ADR-018）
  if (callee.scope?.isGenerator) return makeGenerator(callee, fenv, vals, rt, depth, callDepth, loc);
  // async def の関数は、本体を動かさずにコルーチンを返す（await されるか、タスクにされると動く。ADR-020）
  if (callee.isAsync) return makeCoroutine(callee, fenv, vals, rt, depth, callDepth, loc);
  const recorder = rt.recorder;
  if (recorder) {
    // callId：呼び出しごとの番号。組み込み関数から同じ深さで続けて呼ばれる場合（sorted の key など）も区別できる
    rt.callCount = (rt.callCount ?? 0) + 1;
    recorder.pushFrame({
      name: callee.name, loc: loc || { line: 0, column: 0 }, args: vals.map(a => cloneValue(a)), callId: rt.callCount,
    }, fenv);
  }
  let result;
  try {
    result = yield evaluate(callee.body, fenv, rt, depth, callDepth + 1);
  } finally {
    if (recorder) recorder.popFrame();
  }
  if (callee.expression) return result;
  if (result instanceof ReturnSignal) return result.value;
  if (result instanceof ThrowSignal) return result;
  return null;
}

/**
 * 特殊メソッド（__str__・__eq__ など）を values.js から呼べるようにする（実行の開始時に呼ぶ）。
 * 呼び出しの深さは、記録中のコールスタックの長さ（ユーザー定義の関数の呼び出しの数）から求める。
 */
export function installInvoker(rt) {
  setInvoker((fn, args) => {
    noteHeapWrite();   // 守り：組み込みの側が書き換えた後に特殊メソッドを呼び戻す形は、今はない（ADR-016。ctx.call と同じ）
    const rec = rt.recorder;
    const callDepth = rec ? rec.callStack.length : 0;
    const last = rec?.trace[rec.trace.length - 1];
    const depth = last ? last.depth + 1 : 0;
    const r = callFunction(fn, args, {}, rt, depth, callDepth, last?.loc);
    if (r instanceof ThrowSignal) throw r.value;
    return r;
  });
}

/** クラスを呼んでインスタンスを作る（__init__ があれば呼ぶ） */
function* instantiate(cls, args, kwargs, rt, depth, callDepth, loc, env) {
  if (isEnumClass(cls) || cls.isEnumBase) return enumLookup(cls, args, kwargs, loc);   // Color(1) は値からメンバーを引く（ADR-021）
  if (cls.mro.includes(TypedDictClass)) return makeTypedDict(args, kwargs, loc);   // TypedDict のクラスはただの dict を作る（ADR-022）
  if (cls.namedTupleBase) return namedTupleFunctional(args, kwargs, loc);   // typing.NamedTuple('P', [...])（ADR-023）
  if (isNamedTupleClass(cls)) return buildNamedTuple(cls, args, kwargs, loc);   // 名前付きタプル（ADR-023）
  checkAbstract(cls, loc);   // 抽象メソッドが残っているクラス（ADR-021）
  // 自作の __new__（ADR-052）：返した物がこのクラスのインスタンスのときだけ、続けて __init__ を呼ぶ（CPython と同じ）
  const own = classLookup(cls, '__new__');
  const inst = own !== undefined ? yield callFunctionG(fromClass(own, cls, null), [cls, ...args], kwargs, rt, depth, callDepth, loc, env)
    : isExceptionClass(cls) ? makeException(cls, args) : makeInstance(cls);
  if (own !== undefined && !(isInstance(inst) && inst.cls.mro.includes(cls))) return inst;
  const init = classLookup(own !== undefined ? inst.cls : cls, '__init__');
  if (init !== undefined) {
    const r = yield callFunctionG(init, [inst, ...args], kwargs, rt, depth, callDepth, loc, env);
    if (r !== null && r !== undefined) throw new PyError('TypeError', '__init__() は None を返さなければなりません', loc);
  } else if (own === undefined && (args.length || Object.keys(kwargs).length)) {
    throw new PyError('TypeError', `${cls.name}() は引数を受け取りません`, loc);
  }
  return inst;
}

/** 例外を送出する（JS の例外 PyRaise として投げる） */
function raise(exc, loc) {
  const text = str(exc);
  throw new PyRaise(exc, loc, `${exc.cls.name}${text ? `: ${text}` : ''}${loc ? `（${loc.line}行目）` : ''}`);
}

/**
 * try の本体で例外が起きたあと、トレースを整える（JSInterpreter の _trimFailedTryBlock と同じ方式）。
 * 例外で中断した評価は exit を持たない enter（matchIdx === -1）を残すので、
 * ① 末尾の、完了した子を持たない enter を除き、② 残った enter の matchIdx を except の先頭（trace.length）にする。
 */
function trimFailedTry(trace, start) {
  if (trace.length <= start) return;
  let tail = trace.length - 1;
  while (tail >= start && trace[tail].matchIdx === -1) tail--;
  trace.length = tail + 1;
  for (let j = start; j < trace.length; j++) if (trace[j].matchIdx === -1) trace[j].matchIdx = trace.length;
}

/** except 節の型に例外が当てはまるか（型は例外のクラスか、そのタプル） */
function exceptMatches(t, exc, loc) {
  if (isTuple(t)) return t.some(x => exceptMatches(x, exc, loc));
  if (!isExceptionClass(t)) throw new PyError('TypeError', 'except の後ろには例外のクラスを書きます', loc);
  return exc.cls.mro.includes(t);
}

// ── with・match（ADR-012） ─────────────────────────────────────────────────────

/** 特殊メソッドを取り出して呼ぶ（自作のクラスのインスタンスも、asyncio の Lock・TaskGroup なども）。なければ undefined */
function* callMethodG(obj, name, args, rt, d, callDepth, loc) {
  if (!hasMethod(obj, name)) return undefined;
  const m = isInstance(obj) ? getAttr(obj, name, loc) : obj.pyGetAttr(name, loc);
  const r = yield callFunctionG(m, args, {}, rt, d, callDepth, loc);
  if (r instanceof ThrowSignal) throw r.value;
  return r;
}
const hasMethod = (obj, name) => (isInstance(obj) ? classLookup(obj.cls, name) !== undefined
  : typeof obj?.pyGetAttr === 'function' && obj.pyGetAttr(name, null) !== undefined);

/** async with の items[i] 以降を実行する（ADR-020）。__aenter__・__aexit__ の結果を await する */
function* runAsyncWith(node, i, env, rt, d, callDepth) {
  if (i === node.items.length) return yield evaluate(node.body, env, rt, d, callDepth);
  const item = node.items[i];
  const mgr = yield evaluate(item.context, env, rt, d, callDepth);
  if (!hasMethod(mgr, '__aenter__') || !hasMethod(mgr, '__aexit__')) {
    throw new PyError('TypeError', `${typeName(mgr)} は async with で使えません（__aenter__ と __aexit__ がありません）`, item.loc);
  }
  const value = yield awaitValue(yield callMethodG(mgr, '__aenter__', [], rt, d, callDepth, item.loc), item.loc);
  if (item.target) {
    const binding = { type: 'WithBinding', loc: item.loc, end: item.end };
    yield recorded(rt, binding, env, d, callDepth, bindTarget(item.target, value, env, rt, d, callDepth));
  }
  let r;
  try {
    r = yield runAsyncWith(node, i + 1, env, rt, d, callDepth);
  } catch (err) {
    const exc = toPyException(err);
    if (!exc) throw err;
    const ex = yield callMethodG(mgr, '__aexit__', [exc.cls, exc, new PyTraceback()], rt, d, callDepth, item.loc);
    if (truthy(yield awaitValue(ex, item.loc))) return undefined;
    throw err;
  }
  yield awaitValue(yield callMethodG(mgr, '__aexit__', [null, null, null], rt, d, callDepth, item.loc), item.loc);
  return r;
}

/** async for（ADR-020）：__aiter__ で取り出し役を作り、__anext__ の結果を await する。StopAsyncIteration で終わる */
function* runAsyncFor(node, env, rt, d, callDepth) {
  const src = yield evaluate(node.right, env, rt, d, callDepth);
  if (!hasMethod(src, '__aiter__')) {
    throw new PyError('TypeError', `${typeName(src)} は async for で使えません（__aiter__ がありません）`, node.right.loc);
  }
  const it = yield callMethodG(src, '__aiter__', [], rt, d, callDepth, node.right.loc);
  if (!hasMethod(it, '__anext__')) {
    throw new PyError('TypeError', `async for の __aiter__ が返した ${typeName(it)} には __anext__ がありません`, node.right.loc);
  }
  const binding = { type: 'LoopBinding', loc: node.left.loc, end: node.left.end };
  let broke = false;
  for (;;) {
    let item;
    try {
      item = yield awaitValue(yield callMethodG(it, '__anext__', [], rt, d, callDepth, node.right.loc), node.right.loc);
    } catch (err) {
      const exc = toPyException(err);
      if (exc && exc.cls.mro.includes(EXCEPTIONS.StopAsyncIteration)) break;
      throw err;
    }
    yield recorded(rt, binding, env, d, callDepth, bindTarget(node.left, item, env, rt, d + 1, callDepth));
    const r = yield evaluate(node.body, env, rt, d, callDepth);
    if (r instanceof BreakSignal) { broke = true; break; }
    if (r instanceof ContinueSignal) continue;
    if (isSignal(r)) return r;
  }
  if (!broke && node.orelse) { const r = yield evaluate(node.orelse, env, rt, d, callDepth); if (isSignal(r)) return r; }
  return undefined;
}

/** with の items[i] 以降を実行する（複数の項目は入れ子の with と同じ） */
function* runWith(node, i, env, rt, d, callDepth) {
  if (i === node.items.length) return yield evaluate(node.body, env, rt, d, callDepth);
  const item = node.items[i];
  const mgr = yield evaluate(item.context, env, rt, d, callDepth);
  // threading の Lock・RLock（ADR-048）：取れるまで、このスレッドの駆動役の上で止まる
  if (typeof mgr?.pyEnterG === 'function') {
    const value = yield* mgr.pyEnterG(item.loc);
    if (item.target) {
      const binding = { type: 'WithBinding', loc: item.loc, end: item.end };
      yield recorded(rt, binding, env, d, callDepth, bindTarget(item.target, value, env, rt, d, callDepth));
    }
    // 終わりで待つ物（ThreadPoolExecutor：shutdown(wait=True)。ADR-048 の段階 2）は pyExitG を駆動役の上で
    // （本体が例外で終わっても、Python の例外なら待ってから投げ直す。CPython の __exit__ と同じ）
    if (typeof mgr.pyExitG === 'function') {
      let r;
      try {
        r = yield runWith(node, i + 1, env, rt, d, callDepth);
      } catch (e) {
        if (toPyException(e)) yield* mgr.pyExitG(item.loc);
        throw e;
      }
      yield* mgr.pyExitG(item.loc);
      return r;
    }
    try {
      return yield runWith(node, i + 1, env, rt, d, callDepth);
    } finally {
      mgr.pyExit(item.loc);
    }
  }
  if (!isInstance(mgr) || classLookup(mgr.cls, '__enter__') === undefined || classLookup(mgr.cls, '__exit__') === undefined) {
    throw new PyError('TypeError', `${typeName(mgr)} は with で使えません（__enter__ と __exit__ がありません）`, item.loc);
  }
  // __enter__・__exit__ は、この駆動役の上で呼ぶ（中でスレッドが待てるように。ADR-048）
  // 深さと位置は、前の呼び方（installInvoker）と同じく、最後のイベントから取る（トレースを前と同じに保つ）
  const special = function* (name, args) {
    noteHeapWrite();
    const last = rt.recorder?.trace[rt.recorder.trace.length - 1];
    const r = yield callFunctionG(getAttr(mgr, name, item.loc), args, {}, rt, last ? last.depth + 1 : d + 1, callDepth, last?.loc ?? item.loc, env);
    if (r instanceof ThrowSignal) throw r.value;
    return r;
  };
  const value = yield* special('__enter__', []);
  if (item.target) {
    // as の代入を WithBinding として記録する（「人」のステップが止まる）
    const binding = { type: 'WithBinding', loc: item.loc, end: item.end };
    yield recorded(rt, binding, env, d, callDepth, bindTarget(item.target, value, env, rt, d, callDepth));
  }
  let r;
  try {
    r = yield runWith(node, i + 1, env, rt, d, callDepth);
  } catch (err) {
    const exc = toPyException(err);
    if (!exc) throw err;
    // __exit__ が真を返したら、例外をここで止める
    if (truthy(yield* special('__exit__', [exc.cls, exc, new PyTraceback()]))) return undefined;
    throw err;
  }
  yield* special('__exit__', [null, null, null]);
  return r;
}

/** パターンが取り込む名前 */
function patternNames(p) {
  switch (p?.type) {
    case 'CapturePattern': return [p.name];
    case 'StarPattern': return p.name ? [p.name] : [];
    case 'AsPattern': return [...patternNames(p.pattern), p.name];
    case 'OrPattern': return p.patterns.flatMap(patternNames);
    case 'SequencePattern': return p.elements.flatMap(patternNames);
    case 'MappingPattern': return [...p.values.flatMap(patternNames), ...(p.rest ? [p.rest] : [])];
    case 'ClassPattern': return [...p.args.flatMap(patternNames), ...p.keywords.flatMap(k => patternNames(k.pattern))];
    default: return [];
  }
}

/** 組み込みの型で、クラスのパターンの位置引数 1 つが値そのものに当てはまるもの（str(x)・int(n) など） */
const SELF_MATCH_TYPES = new Set(['bool', 'int', 'float', 'str', 'list', 'tuple', 'dict', 'set']);

/** subject がパターン p に当てはまるか。当てはまれば、取り込んだ名前と値を binds に入れる */
function* matchPattern(p, v, binds, env, rt, d, callDepth) {
  const ev = (n) => evaluate(n, env, rt, d, callDepth);
  switch (p.type) {
    case 'WildcardPattern': return true;
    case 'CapturePattern': binds.set(p.name, v); return true;
    case 'LiteralPattern': {
      const lit = yield ev(p.value);
      // None・True・False は is で比べる（1 は case True: に当てはまらない）
      return lit === null || typeof lit === 'boolean' ? v === lit : pyEq(v, lit);
    }
    case 'ValuePattern': return pyEq(v, yield ev(p.value));
    case 'AsPattern': {
      if (!(yield matchPattern(p.pattern, v, binds, env, rt, d, callDepth))) return false;
      binds.set(p.name, v);
      return true;
    }
    case 'OrPattern':
      for (const alt of p.patterns) {
        const b = new Map(binds);
        if (yield matchPattern(alt, v, b, env, rt, d, callDepth)) { for (const [k, x] of b) binds.set(k, x); return true; }
      }
      return false;
    case 'SequencePattern': {
      // 文字列・辞書・集合は並びのパターンに当てはまらない（CPython と同じ）
      if (!(isList(v) || isTuple(v) || v instanceof PyRange)) return false;
      const items = [...iterate(v, p.loc)];
      const star = p.elements.findIndex(e => e.type === 'StarPattern');
      if (star < 0 ? items.length !== p.elements.length : items.length < p.elements.length - 1) return false;
      const after = p.elements.length - star - 1;
      for (let i = 0; i < p.elements.length; i++) {
        const e = p.elements[i];
        if (e.type === 'StarPattern') { if (e.name) binds.set(e.name, items.slice(star, items.length - after)); continue; }
        const x = star < 0 || i < star ? items[i] : items[items.length - (p.elements.length - i)];
        if (!(yield matchPattern(e, x, binds, env, rt, d, callDepth))) return false;
      }
      return true;
    }
    case 'MappingPattern': {
      if (!isDict(v)) return false;
      const used = [];
      for (let i = 0; i < p.keys.length; i++) {
        const k = yield ev(p.keys[i].value);
        if (!dictHas(v, k, p.loc)) return false;
        used.push(k);
        if (!(yield matchPattern(p.values[i], dictGet(v, k, p.loc), binds, env, rt, d, callDepth))) return false;
      }
      if (p.rest) binds.set(p.rest, makeDict(dictEntries(v).filter(([k]) => !used.some(u => pyEq(u, k)))));
      return true;
    }
    case 'ClassPattern': {
      const cls = yield ev(p.cls);
      if (!truthy(BUILTINS.isinstance([v, cls], {}, { loc: p.loc }))) return false;
      if (p.args.length) {
        if (typeof cls === 'function' && SELF_MATCH_TYPES.has(cls.pyName)) {
          if (p.args.length > 1) throw new PyError('TypeError', `${cls.pyName}() のパターンの位置引数は 1 つまでです`, p.loc);
          if (!(yield matchPattern(p.args[0], v, binds, env, rt, d, callDepth))) return false;
        } else {
          const names = isClass(cls) ? classLookup(cls, '__match_args__') : undefined;
          if (!isTuple(names) || names.length < p.args.length) {
            throw new PyError('TypeError', `${isClass(cls) ? cls.name : typeName(cls)}() のパターンに位置引数を使うには __match_args__ が必要です`, p.loc);
          }
          for (let i = 0; i < p.args.length; i++) {
            if (!(yield matchAttr(v, names[i], p.args[i], binds, env, rt, d, callDepth))) return false;
          }
        }
      }
      for (const k of p.keywords) {
        if (!(yield matchAttr(v, k.name, k.pattern, binds, env, rt, d, callDepth))) return false;
      }
      return true;
    }
  }
  throw new PyError('NotImplemented', `${p.type} はまだ評価できません`, p.loc);
}

/** クラスのパターンの属性 name が pattern に当てはまるか（属性がなければ当てはまらない） */
function* matchAttr(v, name, pattern, binds, env, rt, d, callDepth) {
  let x;
  try { x = getAttr(v, name, pattern.loc); } catch (err) { if (isAttributeError(err)) return false; throw err; }
  return yield matchPattern(pattern, x, binds, env, rt, d, callDepth);
}

/** 並びの要素を評価する。*xs は中身を展開する（[*a, 1]。ADR-011） */
function* spreadElements(elements, env, rt, d, callDepth) {
  const out = [];
  for (const e of elements) {
    if (e.type === 'SpreadElement') out.push(...iterate(yield evaluate(e.argument, env, rt, d, callDepth), e.loc));
    else out.push(yield evaluate(e, env, rt, d, callDepth));
  }
  return out;
}

/** 記録の enter と exit で、子のジェネレーター body の評価をはさむ（共通コアの Recorder の record() のジェネレーター版） */
function* recorded(rt, node, env, depth, callDepth, body) {
  const rec = rt.recorder;
  if (!rec) return yield body;
  const tok = rec.enter(node, env, depth, callDepth);
  const v = yield body;
  rec.exit(tok, v);
  return v;
}

/** 代入先に item を代入して、item を返す（LoopBinding・WithBinding の記録の中身） */
function* bindTarget(target, item, env, rt, d, callDepth) {
  yield assignTarget(target, item, env, rt, d, callDepth);
  return item;
}

// ── 代入 ──────────────────────────────────────────────────────────────────────

function unpack(value, n, loc) {
  const items = [...iterate(value, loc)];
  if (items.length !== n) {
    throw new PyError('ValueError', items.length > n
      ? `値が多すぎて ${n} 個の変数に分けられません（${items.length} 個）`
      : `値が足りず ${n} 個の変数に分けられません（${items.length} 個）`, loc);
  }
  return items;
}

/** a, *b, c = value：* の付いた代入先が残りをリストで受け取る（ADR-011） */
function unpackStar(value, elements, star, loc) {
  const items = [...iterate(value, loc)];
  const fixed = elements.length - 1;
  if (items.length < fixed) {
    throw new PyError('ValueError', `値が足りず 少なくとも ${fixed} 個の変数に分けられません（${items.length} 個）`, loc);
  }
  const after = elements.length - star - 1;
  return [...items.slice(0, star), items.slice(star, items.length - after), ...items.slice(items.length - after)];
}

function* assignTarget(target, value, env, rt, d, callDepth) {
  const ev = (n) => evaluate(n, env, rt, d, callDepth);
  switch (target.type) {
    case 'Identifier': raceName(rt, target.name, env, true, target.loc); assignName(target.name, value, env, target.loc); return;
    case 'TupleExpression':
    case 'ArrayExpression': {
      const star = target.elements.findIndex(t => t.type === 'SpreadElement');
      const items = star < 0 ? unpack(value, target.elements.length, target.loc) : unpackStar(value, target.elements, star, target.loc);
      for (let i = 0; i < target.elements.length; i++) {
        const t = target.elements[i];
        yield assignTarget(t.type === 'SpreadElement' ? t.argument : t, items[i], env, rt, d, callDepth);
      }
      return;
    }
    case 'MemberExpression': {
      if (!target.computed) {
        const o = yield ev(target.object);
        raceAttr(rt, o, target.property.name, target.object, true, target.loc);
        setAttr(o, target.property.name, value, target.loc);
        return;
      }
      const obj = yield ev(target.object);
      const key = yield* subscriptKey(target.property, ev);
      raceItem(rt, obj, key, target.object, true, target.loc);
      setItem(obj, key, value, target.loc);
      return;
    }
  }
  throw new PyError('SyntaxError', 'ここには代入できません', target.loc);
}

/** 添字の式を評価する。a[1:3] の添字は lower・upper・step をこの順に評価した slice（書いていないものは None。ADR-038） */
function* subscriptKey(p, ev) {
  if (p.type === 'TupleExpression' && p.elements.some(e => e.type === 'SliceExpression')) {   // a[1:2, 3]
    const items = [];
    for (const e of p.elements) items.push(yield* subscriptKey(e, ev));
    return makeTuple(items);
  }
  if (p.type !== 'SliceExpression') return yield ev(p);
  const out = [];
  for (const x of [p.lower, p.upper, p.step]) out.push(x ? yield ev(x) : null);
  return new PySlice(...out);
}

/** obj[lo:hi:st] = value（list だけ）。step が 1 なら長さが変わってよい。拡張スライスは同じ長さのときだけ */
function setSlice(obj, sl, value, loc) {
  const [lo, hi, st] = sliceInts(sl, loc);
  const items = [...iterate(value, loc)];
  const idx = sliceIndices(obj.length, lo, hi, st, loc);
  if ((st ?? 1) === 1) {
    const start = idx.length ? idx[0] : Math.max(0, Math.min(obj.length, lo == null ? 0 : (lo < 0 ? lo + obj.length : lo)));
    obj.splice(start, idx.length, ...items);
    noteHeapWrite();
    return;
  }
  if (idx.length !== items.length) {
    throw new PyError('ValueError', `長さ ${idx.length} の拡張スライスに、長さ ${items.length} の並びは代入できません`, loc);
  }
  idx.forEach((i, k) => { obj[i] = items[k]; });
  noteHeapWrite();
}

/** del の対象を消す */
function* deleteTarget(t, env, rt, d, callDepth) {
  if (t.type === 'Identifier') {
    const scope = env.pyScope;
    const home = scope?.globals.has(t.name) ? rootOf(env) : env;
    if (!home.bindings.has(t.name)) throw new PyError('NameError', `'${t.name}' という名前は定義されていません`, t.loc);
    home.bindings.delete(t.name);
    return;
  }
  const ev = (n) => evaluate(n, env, rt, d, callDepth);
  const obj = yield ev(t.object);
  if (!t.computed) { delAttr(obj, t.property.name, t.loc); return; }   // delAttr が知らせる
  const key = yield* subscriptKey(t.property, ev);
  if (delItem(obj, key, t.loc)) noteHeapWrite();   // 書き換えの後に知らせる（ADR-016）
}

/**
 * 内包表記を評価する。内包表記ごとのスコープ（ループ変数が外に漏れない）を作り、
 * 最初の iter だけを外側のスコープで評価する。各回のループ変数への代入は LoopBinding として記録する。
 * emit(cenv) は、すべての for と if を通った組み合わせごとに呼ばれるジェネレーター関数。
 */
function* comprehend(node, env, rt, d, callDepth, emit, first = undefined) {
  if (!node.pyScope) {
    const locals = new Set();
    const add = (t) => {
      if (t.type === 'Identifier') locals.add(t.name);
      else if (t.type === 'SpreadElement') add(t.argument);
      else if (t.type === 'TupleExpression' || t.type === 'ArrayExpression') t.elements.forEach(add);
    };
    node.generators.forEach(g => add(g.target));
    node.pyScope = { locals, globals: new Set(), nonlocals: new Set() };
  }
  const cenv = new PyScope(env, 'comprehension', node.pyScope);
  function* loop(gi) {
    if (gi === node.generators.length) { yield emit(cenv); return; }
    const g = node.generators[gi];
    // ジェネレーター式は、最初の反復できる物を作った時に評価してある（first。ADR-018）
    const iterable = gi === 0 && first !== undefined ? first : yield evaluate(g.iter, gi === 0 ? env : cenv, rt, d, callDepth);
    const binding = { type: 'LoopBinding', loc: g.target.loc, end: g.target.end };
    for (const item of iterate(iterable, g.iter.loc)) {
      yield recorded(rt, binding, cenv, d, callDepth, bindTarget(g.target, item, cenv, rt, d + 1, callDepth));
      let ok = true;
      for (const c of g.ifs) if (!truthy(yield evaluate(c, cenv, rt, d, callDepth))) { ok = false; break; }
      if (ok) yield loop(gi + 1);
    }
  }
  yield loop(0);
}

// ── ジェネレーター（ADR-018。GoVisualizer の ADR-008 の 2） ───────────────────────

/**
 * yield で止まる合図（評価器のジェネレーターが駆動役へ渡す。ジェネレーターの駆動役が受け取って止まる）。
 * loc：yield from で内側に任せて止まるときの yield from の場所（止まった流れの行にする。台帳 XR-040）
 */
class YieldSignal {
  constructor(value, loc = null) { this.value = value; this.loc = loc; }
}
const genSignal = (v) => (v instanceof YieldSignal ? PAUSE : undefined);

/** 反復できる物か（ジェネレーター式は、最初の反復できる物を作った時に確かめる。CPython の iter() と同じ） */
function checkIterable(v, loc) {
  if (Array.isArray(v) || isStr(v) || v instanceof PyRange || isDict(v) || v instanceof PyIterator || v instanceof PyGenerator) return;
  throw new PyError('TypeError', `${typeName(v)} は繰り返し（for など）に使えません`, loc);
}

/** 流れの名前に添える引数（長ければ切る） */
function argsText(vals) {
  const t = vals.map(v => repr(v)).join(', ');
  return t.length > 30 ? `${t.slice(0, 29)}…` : t;
}

/**
 * ジェネレーター関数を呼んで、ジェネレーターを作る。本体はまだ動かさない（最初の next() で、フレームを積んで動き始める）。
 * ジェネレーターは実行の流れ（種類 generator）として記録する。最初のジェネレーターを作った時に、それまでの実行を main の流れにする
 */
function makeGenerator(callee, fenv, vals, rt, depth, callDepth, loc) {
  const recorder = rt.recorder;
  let flow = null;
  if (recorder?.addFlow) {
    ensureMainFlow(rt);
    flow = { id: ++rt.flowCount, name: `gen: ${callee.name}(${argsText(vals)})`, kind: 'generator', state: 'waiting', wait: 'next', createdAt: loc ?? null };
    recorder.addFlow(flow);
  }
  return new PyGenerator(callee.name, 'generator', { state: 'created', t: new Trampoline(fnBody(callee, fenv, vals, rt, depth, callDepth, loc)), flow, rt, d: depth, stackAt: callDepth });
}

/** 最初の流れを作るときに、それまでの実行を main の流れにする（ジェネレーター・タスク・スレッド） */
export function ensureMainFlow(rt) {
  if (rt.mainFlow) return rt.mainFlow;
  rt.mainFlow = { id: 1, name: 'main', kind: 'main', state: 'running', wait: null };
  rt.flowCount = 1;
  rt.curFlow = rt.mainFlow;
  rt.recorder.addFlow(rt.mainFlow);
  rt.recorder.switchFlow(rt.mainFlow, null);
  return rt.mainFlow;
}

/** ジェネレーター関数・async 関数の本体（フレームを積んで動かし、return の値を返す） */
function* fnBody(callee, fenv, vals, rt, depth, callDepth, loc) {
  const recorder = rt.recorder;
  if (recorder) {
    rt.callCount = (rt.callCount ?? 0) + 1;
    recorder.pushFrame({ name: callee.name, loc: loc || { line: 0, column: 0 }, args: vals.map(a => cloneValue(a)), callId: rt.callCount }, fenv);
  }
  let result;
  try {
    result = yield evaluate(callee.body, fenv, rt, depth, callDepth + 1);
  } finally {
    if (recorder) recorder.popFrame();
  }
  if (result instanceof ReturnSignal) return result.value ?? null;
  if (result instanceof ThrowSignal) throw result.value;
  return null;
}

// ── async／await（ADR-020） ───────────────────────────────────────────────────

/**
 * async def の関数を呼んで、コルーチンを作る。本体はまだ動かさない（await されるか、タスクにされると動き始める）。
 * コルーチンそのものは流れにしない。タスクにしたときに、タスクの流れになる（asyncio.js）
 */
function makeCoroutine(callee, fenv, vals, rt, depth, callDepth, loc) {
  const c = new PyCoroutine(callee.name, {
    state: 'created', t: new Trampoline(fnBody(callee, fenv, vals, rt, depth, callDepth, loc)), flow: null, rt, d: depth, stackAt: callDepth,
    kind: 'coroutine', label: `${callee.name}(${argsText(vals)})`, loc,
  });
  (rt.coroutines ??= []).push(c);   // プログラムの終わりに、await しなかったコルーチンを知らせる
  return c;
}

/** asyncio の組み込みのコルーチン（asyncio.sleep など）を作る。body は評価器の駆動役で動くジェネレーター */
function makeNativeCoroutine(rt, name, label, body) {
  const rec = rt.recorder;
  const c = new PyCoroutine(name, {
    state: 'created', t: new Trampoline(body), flow: null, rt,
    d: rec ? lastDepth(rec) + 1 - (rec.shift?.d ?? 0) : 0, stackAt: rec ? rec.callStack.length - (rec.shift?.cd ?? 0) : 0,
    kind: 'coroutine', label, loc: null,
  });
  (rt.coroutines ??= []).push(c);
  return c;
}

/**
 * await v（評価器のジェネレーター）：コルーチンなら、その場で中に入って動かし（待ち行列を通らない。yield from と同じ）、
 * 中が Future を待って止まったら、その合図をそのまま外へ渡す。Future（タスク）なら、決まるまで止まって、結果を返す
 */
function* awaitValue(v, loc) {
  if (v instanceof PyCoroutine) {
    if (v.impl.awaited) throw new PyError('RuntimeError', 'このコルーチンはもう await しました（コルーチンは 1 回だけ await できます）', loc);
    v.impl.awaited = true;
    let r = resumeGenerator(v, 'next', null, loc);
    while (!r.done) {
      let sent = null, thrown = null;
      try {
        sent = yield new YieldSignal(r.value);
      } catch (e) {
        thrown = e;
      }
      r = thrown ? resumeGenerator(v, 'throw', thrown, loc) : resumeGenerator(v, 'send', sent, loc);
    }
    return r.value;
  }
  if (isFuture(v)) {
    if (!v.done()) {
      yield new YieldSignal(v);   // タスクの駆動役（asyncio.js）が、v が決まったら続ける（例外は、ここへ投げ入れる）
    }
    return v.resultOrThrow(loc);
  }
  if (isInstance(v) && classLookup(v.cls, '__await__') !== undefined) {
    throw new PyError('TypeError', `${typeName(v)} は await できません（__await__ を持つ自作のクラスの await は、まだ対応していません）`, loc);
  }
  throw new PyError('TypeError', `${typeName(v)} は await できません（await できるのはコルーチン・タスク・Future です）`, loc);
}

/**
 * ジェネレーターを進める（next()・send()・close()、for・list() などの反復）。{ done, value } を返す（done のとき value は return の値）。
 * ジェネレーター関数のものは、動いている間、next() を呼んだ流れのスタックの上につなげて記録する（流れの切り替え）。
 * ジェネレーター式のものは流れにせず、反復している所の続きとして記録する
 */
function resumeGenerator(g, how, val, loc) {
  const im = g.impl;
  const coro = im.kind === 'coroutine';
  if (im.state === 'running') {
    if (coro) throw new PyError('ValueError', 'コルーチンは実行中です（自分自身を await しようとしました）', loc);
    throw new PyError('ValueError', 'ジェネレーターは実行中です（自分自身を next() で進めようとしました）', loc);
  }
  if (im.state === 'done') {
    if (coro && how !== 'close') throw new PyError('RuntimeError', 'このコルーチンはもう終わっています（コルーチンは 1 回だけ await できます）', loc);
    return { done: true, value: null };
  }
  if (how === 'throw') {
    // 止まっている await の所へ例外を投げ入れる（タスクの取り消しの CancelledError など。ADR-020）。動き始める前なら、動かさずに終わる
    if (im.state === 'created') { finish(im); throw val; }
    im.t.hasErr = true;
    im.t.err = val;
  } else if (how === 'close') {
    if (im.state === 'created') { finish(im); return { done: true, value: null }; }
    // 止まっている yield の所で GeneratorExit を起こす
    im.t.hasErr = true;
    im.t.err = new PyRaise(makeException(EXCEPTIONS.GeneratorExit, []), loc, 'GeneratorExit');
  } else if (im.state === 'created') {
    if (how === 'send' && val !== null && val !== undefined) {
      throw new PyError('TypeError', '動き始める前のジェネレーターに send() で送れるのは None だけです（最初は next() か send(None) で動かします）', loc);
    }
  } else {
    im.t.resume(how === 'send' ? val : null);
  }
  const rt = im.rt, rec = rt?.recorder, flow = im.flow;
  const caller = flow ? rt.curFlow : null;
  // 作った所と違う深さの呼び出しの中で進めるときは、記録の深さを進めている所に合わせる（ジェネレーターのフレームは、next() を
  // 呼んだ所のスタックの上につながる。ジェネレーター式は進めている所のフレームの中）。im.stackAt・im.d は作った時の評価器の側の深さ
  const shiftSaved = rec?.shift ?? null;
  let shift = rec ? { cd: rec.callStack.length - im.stackAt, d: lastDepth(rec) + 1 - im.d } : null;
  // タスクの中で await したコルーチン（流れを持たない）は、止まっている間も自分のフレームがタスクのスタックに残る。再開した時の
  // スタックには自分のフレームが含まれるので数え直さず、最初に動いた時のずらしを使う（ADR-020）
  if (coro && !flow && rec) {
    if (im.state === 'suspended' && im.shift !== undefined) shift = im.shift;
    else im.shift = shift;
  }
  if (flow) {
    caller.state = 'waiting'; caller.wait = im.callerWait ?? 'next';
    flow.state = 'running'; flow.wait = null;
    rt.curFlow = flow;
    rec.switchFlow(flow, caller, 'next');
  }
  im.state = 'running';
  if (rec) rec.shift = shift.cd === 0 ? null : shift;
  let out, err = null;
  try {
    out = im.t.run(genSignal);
  } catch (e) {
    err = e;
  } finally {
    if (rec) rec.shift = shiftSaved;
  }
  im.state = err || out.done ? 'done' : 'suspended';
  if (flow) {
    flow.state = im.state === 'done' ? 'done' : 'waiting';
    flow.wait = im.state === 'done' ? null : (im.waitWord ?? 'next');
    caller.state = 'running'; caller.wait = null;
    rt.curFlow = caller;
    rec.updateFlow();
    flow.pausedAt = !err && !out.done ? out.op.loc : null;
    rec.switchFlow(caller, flow, 'yield');
  }
  if (how === 'close') {
    if (err) {
      const exc = toPyException(err);
      if (exc && (exc.cls === EXCEPTIONS.GeneratorExit || exc.cls === EXCEPTIONS.StopIteration)) return { done: true, value: null };
      throw err;
    }
    if (!out.done) throw new PyError('RuntimeError', 'ジェネレーターが GeneratorExit を無視しました（close() のあとに yield しています）', loc);
    return { done: true, value: null };
  }
  if (err) {
    // ジェネレーターの中から出た StopIteration は RuntimeError にする（PEP 479。CPython 3.7〜）
    const exc = toPyException(err);
    if (exc && exc.cls === EXCEPTIONS.StopIteration) {
      throw new PyError('RuntimeError', coro ? 'コルーチンの中で StopIteration が起きました' : 'ジェネレーターの中で StopIteration が起きました', loc);
    }
    throw err;
  }
  if (out.done) return { done: true, value: out.value ?? null };
  return { done: false, value: out.op.value };
}

/** 最後のイベントの深さ（記録がなければ 0） */
const lastDepth = (rec) => rec.trace[rec.trace.length - 1]?.depth ?? 0;

function finish(im) {
  im.state = 'done';
  if (im.flow) { im.flow.state = 'done'; im.flow.wait = null; im.rt.recorder?.updateFlow(); }
}

/**
 * yield from：反復できる物の要素を 1 つずつ yield する。ジェネレーターなら send() の値を渡し、return の値を式の値にする。
 * loc：反復できる物の場所（エラーの場所）。at：yield from の場所（止まった流れの行）
 */
function* yieldFrom(src, loc, at) {
  if (src instanceof PyGenerator) {
    let r = resumeGenerator(src, 'next', null, loc);
    while (!r.done) {
      const sent = yield new YieldSignal(r.value, at);
      r = resumeGenerator(src, sent === null || sent === undefined ? 'next' : 'send', sent ?? null, loc);
    }
    return r.value;
  }
  for (const item of iterate(src, loc)) yield new YieldSignal(item, at);
  return null;
}

setGeneratorResume(resumeGenerator);

setThreadingHooks({
  /** スレッドの本体（run）を、そのスレッドの駆動役の上で呼ぶ（深さはスレッドの始まりから数える） */
  callG: (fn, args, kwargs, rt, loc) => callFunctionG(fn, args, kwargs, rt, 0, 0, loc, null),
  getAttr,
  isThrow: (r) => r instanceof ThrowSignal,
});

// ── データ競合の候補（ADR-048 ★3 案 a）：共有する変数・インスタンスの属性・リストや辞書の要素の読み書きを知らせる ──

/** 名前が束縛されているスコープ（組み込みの名前・まだない名前は null） */
function bindingScope(name, env) {
  const scope = env.pyScope;
  const root = rootOf(env);
  if (!scope || scope.globals.has(name)) return root.bindings.has(name) ? root : null;
  if (scope.locals.has(name) && !scope.nonlocals.has(name)) return env.bindings.has(name) || env.kind !== 'class' ? env : (root.bindings.has(name) ? root : null);
  for (let e = env.parent; e && e.pyScope; e = e.parent) if (e.bindings.has(name)) return e;
  return root.bindings.has(name) ? root : null;
}

/** 変数の読み書き（スレッドが 2 つ以上のときだけ） */
function raceName(rt, name, env, write, loc) {
  const T = rt.threads;
  if (!T?.race.on) return;
  const holder = bindingScope(name, env);
  if (holder) T.access(holder, name, write, loc, name);
}

/** 式の短い名前（c・self.c・d['k']。競合の候補の表示に使う） */
function exprName(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'MemberExpression' && !node.computed) {
    const o = exprName(node.object);
    return o ? `${o}.${node.property.name}` : null;
  }
  return null;
}

/** インスタンスの属性の読み書き（インスタンスの __dict__ にある物だけ。メソッドを引くのは数えない） */
function raceAttr(rt, obj, attr, objNode, write, loc) {
  const T = rt.threads;
  if (!T?.race.on || !isInstance(obj)) return;
  if (!write && !Object.prototype.hasOwnProperty.call(obj.attrs, attr)) return;
  T.access(obj, `.${attr}`, write, loc, `${exprName(objNode) ?? obj.cls.name}.${attr}`);
}

/** リスト・辞書の要素の読み書き（a[i]・d[k]。スライスは数えない） */
function raceItem(rt, obj, key, objNode, write, loc) {
  const T = rt.threads;
  if (!T?.race.on || !(isList(obj) || isDict(obj)) || key instanceof PySlice) return;
  const k = typeof key === 'string' || typeof key === 'number' || typeof key === 'boolean' ? key : repr(key);
  T.access(obj, typeof k === 'string' ? `k:${k}` : k, write, loc, `${exprName(objNode) ?? typeName(obj)}[${repr(key)}]`);
}

setAsyncHooks({
  resume: resumeGenerator,
  awaitValue,
  pause: (v) => new YieldSignal(v),
  makeNative: makeNativeCoroutine,
  /** タスクの流れを足す（種類 async。名前は task: 関数名(引数)）。記録しないときは何もしない */
  addTaskFlow(rt, coro, loc) {
    if (!rt.recorder?.addFlow) return null;
    ensureMainFlow(rt);
    const flow = { id: ++rt.flowCount, name: `task: ${coro.impl.label}`, kind: 'async', state: 'waiting', wait: 'start', createdAt: loc ?? null };
    rt.recorder.addFlow(flow);
    coro.impl.flow = flow;
    return flow;
  },
});

// ── 評価 ──────────────────────────────────────────────────────────────────────

const isSignal = (r) => r instanceof ReturnSignal || r instanceof BreakSignal || r instanceof ContinueSignal || r instanceof ThrowSignal;

/**
 * ノードを評価するジェネレーター（`yield evaluate(…)` で駆動役に渡す。最上位は drive(evaluate(…))）
 * @param {object} node
 * @param {PyScope} env
 * @param {{recorder: Recorder|null}} rt
 */
export function* evaluate(node, env, rt, depth = 0, callDepth = 0) {
  if (!node) return undefined;
  const rec = rt.recorder;
  if (!rec) return yield* _eval(node, env, rt, depth, callDepth);
  const tok = rec.enter(node, env, depth, callDepth);
  const v = yield* _eval(node, env, rt, depth, callDepth);
  rec.exit(tok, v);
  return v;
}

function* _eval(node, env, rt, depth, callDepth) {
  const d = depth + 1;
  const ev = (n, e = env) => evaluate(n, e, rt, d, callDepth);

  switch (node.type) {
    case 'Program': {
      // プログラムの終わりに、await しなかったコルーチン・結果を取り出さなかったタスクの例外を知らせる（CPython の標準エラーと同じ文。ADR-020）
      try {
        let result;
        for (const s of node.body) {
          result = yield ev(s);
          if (isSignal(result)) return result;
        }
        return result;
      } finally {
        emitAsyncWarnings(rt);
      }
    }
    case 'BlockStatement': {
      for (const s of node.body) {
        const result = yield ev(s);
        if (isSignal(result)) return result;
      }
      return undefined;
    }
    case 'ExpressionStatement': return yield ev(node.expression);
    case 'EmptyStatement':
    case 'GlobalStatement':     return undefined;
    case 'DeleteStatement':
      for (const t of node.targets) yield deleteTarget(t, env, rt, d, callDepth);
      return undefined;

    case 'ClassDeclaration': {
      const raw = [];
      for (const b of node.bases) {
        const v0 = yield ev(b);
        raw.push(v0?.pyMroEntry ?? v0);   // Generic[T]・Protocol[T]・Stack[int] は、そのクラス（ADR-022）
      }
      const bases = raw.map((v, i) => {
        // 組み込みの型（int・str）は、列挙型と一緒なら置き換える（class C(str, Enum)。ADR-029）
        if (typeof v === 'function' && v.isType) return builtinTypeBase(v.pyName, raw, node.bases[i].loc);
        if (v === BUILTINS.type || v === BUILTINS.range) throw new PyError('NotImplemented', `組み込みの型 ${v.pyName} を基底にするクラスはまだ対応していません`, node.bases[i].loc);
        if (!isClass(v)) throw new PyError('TypeError', `基底クラスには クラスを書きます（${typeName(v)} が書かれています）`, node.bases[i].loc);
        return v;
      });
      // class P(NamedTuple):（ADR-023）。ほかの基底と一緒に書く形（Generic など）はまだ扱わない
      const ntBody = bases.some(b => b.namedTupleBase);
      if (ntBody && bases.length > 1) throw new PyError('NotImplemented', 'NamedTuple とほかの基底クラスを一緒に書く形 はまだ対応していません', node.loc);
      checkBases(node.id.name, bases, node.loc);   // まだ対応していない列挙型・メンバーのある列挙型の継承（ADR-021）
      let abcMeta = false;
      if (node.metaclass) {   // metaclass=ABCMeta だけを扱う（ADR-021）
        const m = yield ev(node.metaclass);
        if (m !== ABCMeta) throw new PyError('NotImplemented', 'ABCMeta 以外の metaclass はまだ対応していません', node.metaclass.loc);
        abcMeta = true;
      }
      // class A(Base, flag=True)：基底の __init_subclass__ に渡す（ADR-052）
      const classKwargs = {};
      for (const k of node.keywords ?? []) {
        if (bases.some(b => b.isEnumBase || isEnumClass(b) || b.mro.includes(TypedDictClass) || b.namedTupleBase)) throw new PyError('NotImplemented', `基底クラスの指定「${k.name}=…」 はまだ対応していません`, k.value.loc);
        classKwargs[k.name] = yield ev(k.value);
      }
      // クラスの本体は自分のスコープで実行し、そこで作った名前がクラスの属性になる
      if (!node.pyScope) {
        const sc = analyzeScope({ params: [], body: node.body });
        node.pyScope = sc;
      }
      const cenv = new PyScope(env, 'class', node.pyScope);
      if (bases.some(isEnumClass) || bases.some(b => b.isEnumBase)) cenv.enumBody = true;
      const r = yield ev(node.body, cenv);
      if (isSignal(r)) return r;
      // 型注釈を書いた名前の並び（dataclass・NamedTuple のフィールド。ADR-021・023）
      const annotations = node.body.body.map(s => s.annotated).filter(Boolean);
      const cls = ntBody ? namedTupleFromBody(node.id.name, annotations, cenv.bindings, node.loc)
        : new PyClass(node.id.name, bases.length ? bases : [ObjectClass], Object.fromEntries(cenv.bindings));
      cls.annotations = annotations;
      // 断りなしに無視すると違う答えになる特殊メソッドは、定義したときに知らせる（ADR-051）
      checkClassSpecials(cls, (n) => (node.body.body.map(s => s.definition ?? s).find(s => s.id?.name === n) ?? node).loc);
      for (const b of cenv.bindings.values()) {
        // staticmethod・classmethod・property で包んだ関数も、どのクラスのメソッドかを知らせる（super() のため。ADR-012）
        for (const v of [b, b?.fn, b?.fget, b?.fset]) {
          if (v && v.__type__ === 'JSFunction' && v.classEnv === cenv) {
            v.ownerClass = cls;
            v.qualName = `${cls.name}.${v.name}`;   // メッセージでは CPython と同じくクラス名を付ける（A.__init__()。ADR-010）
          }
        }
      }
      // 列挙型のメンバー・抽象メソッドの並び（ADR-021）。メンバーの __init__ は利用者の関数として呼ぶ
      finishClass(cls, { abcMeta, loc: node.loc, call: (fn, a) => {
        const r0 = callFunction(fn, a, {}, rt, d, callDepth, node.loc, env);
        if (r0 instanceof ThrowSignal) throw r0.value;
        return r0;
      } });
      // 名前だけで決まるメソッド：__new__ は staticmethod、__init_subclass__・__class_getitem__ は classmethod（ADR-052）
      for (const n of ['__new__', '__init_subclass__', '__class_getitem__']) {
        const fn = Object.prototype.hasOwnProperty.call(cls.attrs, n) ? cls.attrs[n] : undefined;
        if (fn?.__type__ === 'JSFunction') cls.attrs[n] = { __type__: n === '__new__' ? 'PyStaticMethod' : 'PyClassMethod', fn, name: n };
      }
      for (const [n, v] of cenv.bindings) {   // クラスの属性に置いた物に、名前を知らせる
        if (hasSpecial(v, '__set_name__')) yield callFunctionG(getAttr(v, '__set_name__', node.loc), [cls, n], {}, rt, d, callDepth, node.loc, env);
      }
      if (classLookup(cls, '__init_subclass__', 1) !== undefined || node.keywords?.length) {
        const parent = classLookup(cls, '__init_subclass__', 1);
        if (parent === undefined) throw new PyError('TypeError', `${cls.name}.__init_subclass__() はキーワード引数を受け取りません`, node.loc);
        yield callFunctionG(fromClass(parent, cls, null), [], classKwargs, rt, d, callDepth, node.loc, env);
      }
      assignName(node.id.name, cls, env, node.loc);
      return undefined;
    }

    case 'DecoratedStatement': {   // @dec：デコレーターの式を先に評価し、定義のあと下から順に適用する（ADR-012）
      const decs = [];
      for (const x of node.decorators) decs.push(yield ev(x));
      const r = yield ev(node.definition);
      if (isSignal(r)) return r;
      const name = node.definition.id.name;
      let v = lookup(name, env, node.loc);
      for (let i = decs.length - 1; i >= 0; i--) v = yield callFunctionG(decs[i], [v], {}, rt, d, callDepth, node.decorators[i].loc, env);
      assignName(name, v, env, node.loc);
      return undefined;
    }

    case 'WithStatement':   // with 式 as 名前:（ADR-012）。async with（ADR-020）
      return yield (node.async ? runAsyncWith : runWith)(node, 0, env, rt, d, callDepth);

    case 'MatchStatement': {   // match 式: case パターン:（ADR-012）
      const subject = yield ev(node.subject);
      for (const c of node.cases) {
        const binds = new Map();
        // case を試すたびに CaseTest として記録する（値は当てはまったか。制御フローのビューの「×N」が試した回数になる）
        const matched = yield recorded(rt, { type: 'CaseTest', loc: c.head.loc, end: c.head.end }, env, d, callDepth,
          matchPattern(c.pattern, subject, binds, env, rt, d, callDepth));
        if (!matched) continue;
        // 当てはまった case を CaseBinding として記録する（「人」のステップが止まる。取り込んだ名前に代入する）
        const binding = { type: 'CaseBinding', loc: c.head.loc, end: c.head.end };
        const bind = () => { for (const [k, v] of binds) assignName(k, v, env, c.loc); return subject; };
        if (rt.recorder) rt.recorder.record(binding, env, d, callDepth, bind); else bind();
        if (c.guard && !truthy(yield ev(c.guard))) continue;
        const r = yield ev(c.body);
        return isSignal(r) ? r : undefined;
      }
      return undefined;
    }

    case 'TryStatement': {
      const rec = rt.recorder;
      const traceStart = rec ? rec.trace.length : 0;
      const savedCurEnv = rec?.curEnv;
      let result;
      let pending = null;   // finally のあとで投げ直す例外
      try {
        const r = yield ev(node.block);
        if (isSignal(r)) result = r;
        else if (node.orelse) { const r2 = yield ev(node.orelse); if (isSignal(r2)) result = r2; }
      } catch (err) {
        const exc = toPyException(err);
        if (!exc) throw err;   // 上限超過・未対応の構文などは except で捕まえない
        if (rec) { trimFailedTry(rec.trace, traceStart); rec.curEnv = savedCurEnv; }
        pending = err;
        for (const h of node.handlers) {
          if (h.exType && !exceptMatches(yield ev(h.exType), exc, h.loc)) continue;
          pending = null;
          // 捕まえた時点（except の行）を ExceptBinding として記録する（「人」のステップが止まる）
          const binding = { type: 'ExceptBinding', loc: h.head.loc, end: h.head.end };
          const bind = () => { if (h.name) assignName(h.name, exc, env, h.loc); return exc; };
          if (rec) rec.record(binding, env, d, callDepth, bind); else bind();
          rt.excStack = [...(rt.excStack ?? []), exc];
          try {
            const r = yield ev(h.body);
            if (isSignal(r)) result = r;
          } catch (err2) {
            pending = err2;
          } finally {
            rt.excStack.pop();
            if (h.name) env.bindings.delete(h.name);   // Python は except の後で as の名前を消す
          }
          break;
        }
      }
      if (node.finalizer) {
        const rf = yield ev(node.finalizer);
        if (isSignal(rf)) return rf;   // finally の return / break は、例外や前の return より優先する
      }
      if (pending) throw pending;
      return result;
    }

    case 'RaiseStatement': {
      if (!node.exc) {
        const top = rt.excStack?.[rt.excStack.length - 1];
        if (!top) throw new PyError('RuntimeError', '投げ直す例外がありません（raise だけの文は except の中で使います）', node.loc);
        raise(top, node.loc);
      }
      let v = yield ev(node.exc);
      if (isExceptionClass(v)) v = yield instantiate(v, [], {}, rt, d, callDepth, node.loc, env);
      if (!isException(v)) throw new PyError('TypeError', `raise できるのは例外だけです（${typeName(v)}）`, node.loc);
      if (node.cause) yield ev(node.cause);
      raise(v, node.loc);
      return undefined;
    }

    case 'ImportStatement':
      // import a.b は a を、import a.b as c は a.b を名前に結ぶ（CPython と同じ。ADR-048 の段階 2）
      for (const { name, alias } of node.names) {
        const m = importModule(name, node.loc, rt);
        assignName(alias ?? name.split('.')[0], alias ? m : importModule(name.split('.')[0], node.loc, rt), env, node.loc);
      }
      return undefined;
    case 'ImportFromStatement': {
      const m = importModule(node.module, node.loc, rt);
      if (node.star) {
        for (const [k, v] of Object.entries(m.attrs)) assignName(k, v, env, node.loc);
        return undefined;
      }
      for (const { name, alias } of node.names) {
        if (!Object.prototype.hasOwnProperty.call(m.attrs, name)) {
          throw missingInModule('ImportError', node.module, name, node.loc);
        }
        assignName(alias ?? name, m.attrs[name], env, node.loc);
      }
      return undefined;
    }

    case 'AssertStatement':
      if (!truthy(yield ev(node.test))) {
        raise(makeException(EXCEPTIONS.AssertionError, node.msg ? [yield ev(node.msg)] : []), node.loc);
      }
      return undefined;
    case 'BreakStatement':      return new BreakSignal();
    case 'ContinueStatement':   return new ContinueSignal();
    case 'ReturnStatement':     return new ReturnSignal(node.argument ? yield ev(node.argument) : null);

    case 'IfStatement':
      if (truthy(yield ev(node.test))) return yield ev(node.consequent);
      return node.alternate ? yield ev(node.alternate) : undefined;

    case 'WhileStatement': {
      let broke = false;
      while (truthy(yield ev(node.test))) {
        const r = yield ev(node.body);
        if (r instanceof BreakSignal) { broke = true; break; }
        if (r instanceof ContinueSignal) continue;
        if (isSignal(r)) return r;
      }
      if (!broke && node.orelse) { const r = yield ev(node.orelse); if (isSignal(r)) return r; }
      return undefined;
    }

    case 'ForOfStatement': {
      if (node.await) return yield runAsyncFor(node, env, rt, d, callDepth);   // async for（ADR-020）
      const iterable = yield ev(node.right);
      // 各回のループ変数への代入を LoopBinding として記録する（humanStep が各回で止まる。phase0-report 3.2 節 f）
      const binding = { type: 'LoopBinding', loc: node.left.loc, end: node.left.end };
      let broke = false;
      // 各回で待つイテレーター（concurrent.futures.as_completed。ADR-048 の段階 2）：次の物を、この駆動役の上で待って取る
      if (typeof iterable?.pyNextG === 'function') {
        for (;;) {
          const r = yield* iterable.pyNextG(node.right.loc);
          if (r.done) break;
          yield recorded(rt, binding, env, d, callDepth, bindTarget(node.left, r.value, env, rt, d + 1, callDepth));
          const body = yield ev(node.body);
          if (body instanceof BreakSignal) { broke = true; break; }
          if (body instanceof ContinueSignal) continue;
          if (isSignal(body)) return body;
        }
        if (!broke && node.orelse) { const r = yield ev(node.orelse); if (isSignal(r)) return r; }
        return undefined;
      }
      for (const item of iterate(iterable, node.right.loc)) {
        yield recorded(rt, binding, env, d, callDepth, bindTarget(node.left, item, env, rt, d + 1, callDepth));
        const r = yield ev(node.body);
        if (r instanceof BreakSignal) { broke = true; break; }
        if (r instanceof ContinueSignal) continue;
        if (isSignal(r)) return r;
      }
      if (!broke && node.orelse) { const r = yield ev(node.orelse); if (isSignal(r)) return r; }
      return undefined;
    }

    case 'FunctionDeclaration':
      assignName(node.id.name, yield makeFunction(node, env, rt, d, callDepth), env, node.loc);
      return undefined;

    case 'ArrowFunctionExpression':
      return yield makeFunction(node, env, rt, d, callDepth);

    case 'AssignmentExpression': {
      if (node.operator === '=') {
        const value = yield ev(node.right);
        yield assignTarget(node.left, value, env, rt, d, callDepth);
        for (const t of node.extraTargets ?? []) yield assignTarget(t, value, env, rt, d, callDepth);
        return value;
      }
      const op = node.operator.slice(0, -1);
      const t = node.left;
      if (t.type === 'Identifier') {
        raceName(rt, t.name, env, false, t.loc);
        const cur = lookup(t.name, env, t.loc);
        const rhs = yield ev(node.right);
        // list の += などはその場で書き換える（別名の変数からも変化が見える）
        const value = augmentedOp(op, cur, rhs, node.loc);
        raceName(rt, t.name, env, true, t.loc);
        assignName(t.name, value, env, t.loc);
        return value;
      }
      if (t.type === 'MemberExpression' && t.computed) {   // a[i] += 1・a[1:3] += [9]（スライスは ADR-038）
        const obj = yield ev(t.object);
        const key = yield* subscriptKey(t.property, ev);
        raceItem(rt, obj, key, t.object, false, t.loc);
        const cur = getItem(obj, key, t.loc);
        const value = augmentedOp(op, cur, yield ev(node.right), node.loc);
        raceItem(rt, obj, key, t.object, true, t.loc);
        setItem(obj, key, value, t.loc);
        return value;
      }
      if (t.type === 'MemberExpression' && !t.computed) {   // self.count += 1
        const obj = yield ev(t.object);
        raceAttr(rt, obj, t.property.name, t.object, false, t.loc);
        const cur = getAttr(obj, t.property.name, t.loc);
        const rhs = yield ev(node.right);
        const value = augmentedOp(op, cur, rhs, node.loc);
        raceAttr(rt, obj, t.property.name, t.object, true, t.loc);
        setAttr(obj, t.property.name, value, t.loc);   // 書き込みの追跡には setAttr が知らせる（ADR-016）
        return value;
      }
      throw new PyError('NotImplemented', 'この形の複合代入はまだ対応していません', node.loc);
    }

    // ── 式 ────────────────────────────────────────────────────────────────────
    case 'Literal':
      if (node.bigint) return normInt(BigInt(node.bigint));
      if (node.pyKind === 'ellipsis') return ELLIPSIS;
      return node.pyKind === 'float' ? makeFloat(node.value) : node.value;
    case 'Identifier':
      raceName(rt, node.name, env, false, node.loc);
      return lookup(node.name, env, node.loc);
    case 'TemplateLiteral': {
      let s = node.quasis[0].value.cooked;
      for (let i = 0; i < node.expressions.length; i++) {
        const e = node.expressions[i];
        // !r・!s・!a の変換（f"{x=}" は書式指定がなければ !r。ADR-011）
        const conv = node.conversions?.[i];
        let v = yield ev(e);
        // 入れ子の書式指定（f"{x:{w}}"）は、値の後・変換の前に作る（CPython 3.12 と同じ順。ADR-042）
        const spec = node.formatSpecs[i];
        const specText = typeof spec === 'string' ? spec : yield ev(spec);
        if (conv === 'r' || conv === 'a') v = repr(v); else if (conv === 's') v = str(v);
        s += formatValue(v, specText, e.loc) + node.quasis[i + 1].value.cooked;
      }
      return s;
    }
    case 'BinaryExpression': {
      const l = yield ev(node.left);
      const r = yield ev(node.right);
      return ['<', '>', '<=', '>=', '==', '!=', 'in', 'not in', 'is', 'is not'].includes(node.operator)
        ? compare(node.operator, l, r, node.loc)
        : binop(node.operator, l, r, node.loc);
    }
    case 'CompareChain': {
      let l = yield ev(node.operands[0]);
      for (let i = 0; i < node.operators.length; i++) {
        const r = yield ev(node.operands[i + 1]);
        if (!compare(node.operators[i], l, r, node.loc)) return false;
        l = r;
      }
      return true;
    }
    case 'LogicalExpression': {
      const l = yield ev(node.left);
      if (node.operator === 'and') return truthy(l) ? yield ev(node.right) : l;
      return truthy(l) ? l : yield ev(node.right);
    }
    case 'UnaryExpression':
      return unaryOp(node.operator, yield ev(node.argument), node.loc);
    case 'ConditionalExpression':
      return truthy(yield ev(node.test)) ? yield ev(node.consequent) : yield ev(node.alternate);

    case 'CallExpression': {
      let callee;
      if (node.callee.type === 'MemberExpression' && !node.callee.computed) {
        // obj.method(...)：obj を 1 回だけ評価し、メソッドを取り出す（JS 版と同じく MemberExpression 自体は記録しない）
        const obj = yield ev(node.callee.object);
        callee = getAttr(obj, node.callee.property.name, node.callee.loc);
      } else {
        callee = yield ev(node.callee);
      }
      const args = [], kwargs = {};
      for (const a of node.arguments) {
        if (a.type === 'KeywordArgument') kwargs[a.name] = yield ev(a.value);
        else if (a.type === 'SpreadElement') args.push(...iterate(yield ev(a.argument), a.loc));
        else if (a.type === 'KeywordSpreadElement') {
          const d2 = yield ev(a.argument);
          const entries = mappingEntries(d2, a.loc);   // keys() を持つ物も（CPython と同じ。ADR-034）
          if (!entries) throw new PyError('TypeError', `** の後ろは辞書でなければなりません（${typeName(d2)}）`, a.loc);
          for (const [k, v] of entries) {
            if (!isStr(k)) throw new PyError('TypeError', 'キーワード引数の名前は文字列でなければなりません', a.loc);
            kwargs[k] = v;
          }
        } else args.push(yield ev(a));
      }
      return yield callFunctionG(callee, args, kwargs, rt, d, callDepth, node.loc, env);
    }
    case 'MemberExpression': {
      const obj = yield ev(node.object);
      if (!node.computed) {
        raceAttr(rt, obj, node.property.name, node.object, false, node.loc);
        return getAttr(obj, node.property.name, node.loc);
      }
      const key = yield* subscriptKey(node.property, ev);
      raceItem(rt, obj, key, node.object, false, node.loc);
      return getItem(obj, key, node.loc);
    }
    case 'ArrayExpression':  return yield spreadElements(node.elements, env, rt, d, callDepth);
    case 'TupleExpression':  return makeTuple(yield spreadElements(node.elements, env, rt, d, callDepth));
    case 'NamedExpression': {   // n := 3。内包表記の中では、内包表記を含むスコープに代入する（PEP 572。ADR-011）
      const v = yield ev(node.value);
      let target = env;
      while (target.kind === 'comprehension') target = target.parent;
      assignName(node.target.name, v, target, node.target.loc);
      return v;
    }
    case 'GeneratorExpression': {   // ジェネレーター式：最初の反復できる物だけを今評価し、残りは 1 つずつ（ADR-018）
      const first = yield evaluate(node.generators[0].iter, env, rt, d, callDepth);
      checkIterable(first, node.generators[0].iter.loc);
      const t = new Trampoline(comprehend(node, env, rt, d, callDepth, function* (cenv) {
        yield new YieldSignal(yield evaluate(node.element, cenv, rt, d, callDepth));
      }, first));
      return new PyGenerator('<genexpr>', 'genexpr', { state: 'created', t, flow: null, rt, d, stackAt: callDepth });
    }
    case 'AwaitExpression':   // ADR-020
      return yield awaitValue(yield ev(node.argument), node.loc);
    case 'YieldExpression': {   // ADR-018
      if (node.delegate) return yield yieldFrom(yield ev(node.argument), node.argument.loc, node.loc);
      const v = node.argument ? yield ev(node.argument) : null;
      const sent = yield new YieldSignal(v);
      return sent ?? null;
    }
    case 'ListComprehension': {
      const out = [];
      yield comprehend(node, env, rt, d, callDepth, function* (cenv) { out.push(yield evaluate(node.element, cenv, rt, d, callDepth)); });
      return out;
    }
    case 'SetComprehension': {
      const out = makeSet();
      yield comprehend(node, env, rt, d, callDepth, function* (cenv) { setAdd(out, yield evaluate(node.element, cenv, rt, d, callDepth), node.loc); });
      return out;
    }
    case 'DictComprehension': {
      const out = makeDict();
      yield comprehend(node, env, rt, d, callDepth, function* (cenv) {
        const k = yield evaluate(node.key, cenv, rt, d, callDepth);
        dictSet(out, k, yield evaluate(node.value, cenv, rt, d, callDepth), node.loc);
      });
      return out;
    }
    // 表示（{…}）は、CPython と同じく、要素が少なければ全部を評価してから入れ、多ければ 1 つずつ入れる（ADR-017）。
    // 違いが見えるのは、利用者の __hash__・__eq__ を呼ぶ順（CPython 3.12 の compiler：集合は 30 個、辞書は 15 組を超えると 1 つずつ）
    case 'SetExpression': {
      const out = makeSet();
      if (node.elements.length > 30 && !node.elements.some(e => e.type === 'SpreadElement')) {
        for (const e of node.elements) setAdd(out, yield ev(e), node.loc);
        return out;
      }
      for (const v of yield spreadElements(node.elements, env, rt, d, callDepth)) setAdd(out, v, node.loc);
      return out;
    }
    case 'DictExpression': {
      const d2 = makeDict();
      if (node.entries.some(e => e.spread)) {
        // {**a, "k": v}：CPython と同じく、** の前までの組を入れてから ** の中身を入れる（評価と入れる順は左から）
        let pairs = [];
        const flush = () => { for (const [k, v, loc] of pairs) dictSet(d2, k, v, loc); pairs = []; };
        for (const e of node.entries) {
          if (!e.spread) { pairs.push([yield ev(e.key), yield ev(e.value), e.key.loc]); continue; }
          flush();
          const m = yield ev(e.spread);
          const entries = mappingEntries(m, e.spread.loc);
          if (!entries) throw new PyError('TypeError', `辞書の ** の後ろは辞書でなければなりません（${typeName(m)}）`, e.spread.loc);
          for (const [k, v] of entries) dictSet(d2, k, v, e.spread.loc);
        }
        flush();
        return d2;
      }
      if (node.entries.length * 2 > 30) {
        for (const { key, value } of node.entries) {
          const k = yield ev(key);
          dictSet(d2, k, yield ev(value), key.loc);
        }
        return d2;
      }
      const pairs = [];
      for (const { key, value } of node.entries) pairs.push([yield ev(key), yield ev(value), key.loc]);
      for (const [k, v, loc] of pairs) dictSet(d2, k, v, loc);
      return d2;
    }
  }
  throw new PyError('NotImplemented', `${node.type} はまだ評価できません`, node.loc);
}

export { str, repr };
