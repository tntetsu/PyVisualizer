/**
 * to-json.js — トレースの値を、JSON にできる決まった形にする（ADR-019 決定 1）
 *
 * トレースの値はエンジンの内部の表現（PyFloat・PyDict など。ADR-002）のままで、それは約束しない。
 * 利用者は toJSON・repr・typeName を通して値を読む。ここで作る形は約束する（変えたら MINOR を上げる）。
 *
 * - repr は利用者の __repr__ を呼ぶことがある。実行のあとで呼ぶと、実行の記録器にイベントが足されてしまうので、
 *   使い捨ての記録器（ステップ数に上限あり）の上で呼ぶ。__repr__ が例外を投げた・終わらないときは、既定の表示にする
 * - toJSON は利用者のコードを呼ばない（インスタンスは属性だけを書く）
 */
import {
  PyFloat, PyRange, PyIterator, PyGenerator, isDict, repr as engineRepr, typeName as engineTypeName,
} from '../engine/values.js';
import { isClass, isInstance, isException } from '../engine/objects.js';
import { isModule } from '../engine/modules.js';
import { createRecorder, installInvoker } from '../engine/interpreter.js';

/** 利用者の __repr__・__str__ を、使い捨ての記録器の上で呼ぶときのステップ数の上限 */
const DETACHED_MAX_STEPS = 10_000;

/** 利用者のコードを呼ぶかもしれない処理を、実行の記録器から切り離して行う */
function detached(fn, fallback) {
  installInvoker({ recorder: createRecorder(DETACHED_MAX_STEPS), stdin: [] });
  try {
    return fn();
  } catch {
    return fallback();
  }
}

/** 既定の表示（__repr__ を呼ばない） */
function defaultRepr(v) {
  if (isInstance(v)) {
    if (isException(v)) return `${v.cls.name}(${[...v.args].map(x => repr(x)).join(', ')})`;
    return `<__main__.${v.cls.name} object>`;
  }
  return `<${engineTypeName(v)} object>`;   // 中の値の __repr__ が失敗した入れ物（[bad] など）
}

/**
 * Python の repr() と同じ文字列。利用者の __repr__ が例外を投げた・終わらないときは、既定の表示（<__main__.P object>）
 * @param {*} value トレースの値
 * @returns {string}
 */
export function repr(value) {
  return detached(() => engineRepr(value), () => defaultRepr(value));
}

/**
 * Python の type(x).__name__ と同じ文字列
 * @param {*} value
 * @returns {string}
 */
// type(x).__name__ と同じ（エンジンのエラーの文面の datetime.date などのモジュールの名前は付けない。ADR-047）
export const typeName = (value) => (value?.__type__ === 'PyInstance' ? value.cls.name : engineTypeName(value));

const floatJSON = (x) => (Number.isNaN(x) ? 'nan' : x === Infinity ? 'inf' : x === -Infinity ? '-inf' : x);

/**
 * 複数の値を、同じオブジェクトの番号をそろえて JSON の形にする道具を作る。
 * 2 か所以上から指される（循環を含む）入れ物には、初めの所に id を付け、2 回目からは { type: 'ref', id } にする
 * @param {*[]} roots この道具で書くすべての値（同じオブジェクトを数えるため、先に渡す）
 */
export function createEncoder(roots) {
  const seen = new Map();   // 入れ物 → 出会った回数
  const count = (v) => {
    if (!isContainer(v)) return;
    const n = (seen.get(v) ?? 0) + 1;
    seen.set(v, n);
    if (n > 1) return;
    for (const c of children(v)) count(c);
  };
  for (const r of roots) count(r);
  const ids = new Map();
  const done = new Set();
  const encode = (v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'bigint') return intJSON(v);
    if (v instanceof PyFloat) return { type: 'float', value: floatJSON(v.v) };
    if (!isContainer(v)) return leaf(v);
    if (done.has(v)) return { type: 'ref', id: ids.get(v) };
    done.add(v);
    const out = { type: engineTypeName(v) };
    if (seen.get(v) > 1) { ids.set(v, ids.size + 1); out.id = ids.get(v); }
    if (isDict(v)) {
      out.type = 'dict';
      if (v.subtype) out.subtype = v.subtype;   // Counter・defaultdict
      out.entries = v.keys.map((k, i) => [encode(k), encode(v.values[i])]);
    } else if (Array.isArray(v)) {
      if (v.pyCls) {   // 名前付きタプル：type は tuple のまま、クラスの名前とフィールドの名前を足す（ADR-023）
        out.type = 'tuple';
        out.class = v.pyCls.name;
        out.fields = [...v.pyCls.mro.find(c => c.namedTuple).namedTuple.fields];
      }
      out.items = v.map(encode);
      if (v.__pydeque__ && v.maxlen != null) out.maxlen = v.maxlen;
    } else {   // インスタンス
      out.type = isException(v) ? 'exception' : 'object';
      out.class = v.cls.name;
      if (v.cls.builtin && v.cls.moduleName) out.module = v.cls.moduleName;
      if (isException(v)) out.args = [...v.args].map(encode);
      out.attrs = Object.fromEntries(Object.entries(v.attrs).map(([k, x]) => [k, encode(x)]));
    }
    return out;
  };
  return encode;
}

function isContainer(v) {
  return v !== null && typeof v === 'object' && (Array.isArray(v) || isDict(v) || isInstance(v));
}

function children(v) {
  if (isDict(v)) return [...v.keys, ...v.values];
  if (Array.isArray(v)) return v;
  return [...(isException(v) ? v.args : []), ...Object.values(v.attrs)];
}

/** int：安全な範囲は数、超えたら { type: 'int', value: 文字列 } */
const intJSON = (v) => (typeof v === 'bigint' ? { type: 'int', value: String(v) } : v);

/** 中を書かない値（関数・クラス・モジュール・range・イテレーターなど） */
function leaf(v) {
  if (v instanceof PyRange) return { type: 'range', start: intJSON(v.start), stop: intJSON(v.stop), step: intJSON(v.step) };
  if (isClass(v)) return { type: 'class', name: v.name };
  if (isModule(v)) return { type: 'module', name: v.name };
  if (typeof v === 'function') return v.isType ? { type: 'class', name: v.pyName } : { type: 'builtin_function', name: v.pyName ?? v.name };
  if (v.__type__ === 'JSFunction') return { type: 'function', name: v.isLambda ? '<lambda>' : v.name };
  if (v instanceof PyIterator || v instanceof PyGenerator) return { type: engineTypeName(v), repr: engineRepr(v) };
  return { type: engineTypeName(v), repr: repr(v) };
}

/**
 * トレースの値を、JSON にできる決まった形にする（docs/library.md の「値の JSON の形」）
 * @param {*} value
 */
export const toJSON = (value) => createEncoder([value])(value);
