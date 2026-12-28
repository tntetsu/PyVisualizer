/**
 * unsupported.js — 「Python にはあるが、まだ対応していない」名前を、書き間違いと見分ける（ADR-051、台帳 XR-074）。
 *
 * 見つからない名前を CPython 3.12 の名前の表（known-names.js・dir-names.js）で引き、
 *   表にある            → 「… は Python にはありますが、まだ対応していません」（NotImplemented。利用者の except では捕まらない）
 *   表があって、ない    → 今までどおりの AttributeError（書き間違い）
 *   表がない型          → AttributeError に「まだ対応していないだけかもしれません」を添える（どちらか分からない）
 */
import { PyError, typeName, isTuple } from './values.js';
import { isClass, isInstance, classLookup } from './objects.js';
import { OBJECT_DIR, TYPE_DIR, EXCEPTION_DIR } from './dir-names.js';
import { STDLIB_MODULES, BUILTIN_NAMES, MODULE_NAMES, COMMON_MODULE_NAMES, CLASS_NAMES } from './known-names.js';

const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const OBJECT_NAMES = new Set(OBJECT_DIR);
/** 利用者のクラスの基底に書くだけのクラス。自分の名前の表は要らない（書き間違いに「かもしれません」を添えない） */
const PLAIN_BASES = new Set(['object', 'ABC', 'Generic', 'Protocol', 'NamedTuple', 'TypedDict']);

/** 組み込みの型・クラスの名前 → その属性の名前（dir(object()) にあるものは別に見る）。表がなければ undefined */
function classNames(name) {
  const list = own(TYPE_DIR, name) ?? own(EXCEPTION_DIR, name);
  return list ? new Set(list) : own(CLASS_NAMES, name);
}

/** 「Python にはありますが…」のエラー。existsInPython は hasattr() が見る */
function known(label, loc) {
  const e = new PyError('NotImplemented', `${label} は Python にはありますが、まだ対応していません`, loc);
  e.existsInPython = true;
  return e;
}

/** クラスの並び（MRO）から名前を探す。{ owner：名前を持つ組み込みのクラス, unsure：表のない組み込みのクラスがあるか } */
function searchMro(mro, name) {
  let unsure = false;
  for (const c of mro) {
    if (!c.builtin || PLAIN_BASES.has(c.name)) continue;
    const names = classNames(c.name);
    if (names?.has(name)) return { owner: c.name, unsure };
    if (!names) unsure = true;
  }
  return { owner: OBJECT_NAMES.has(name) ? 'object' : null, unsure };
}

/** 値の種類の名前（typeName。モジュールの名前は除く）から探す */
function searchType(type, name) {
  const names = classNames(type);
  return { owner: names?.has(name) || OBJECT_NAMES.has(name) ? type : null, unsure: !names };
}

const shortName = (s) => s.slice(s.lastIndexOf('.') + 1);

function search(obj, name) {
  if (isInstance(obj)) return searchMro(obj.cls.mro, name);
  if (obj?.__type__ === 'PySuper') return searchMro((isInstance(obj.self) ? obj.self.cls : obj.self).mro, name);
  if (isTuple(obj)) return searchType('tuple', name);   // 名前付きタプルも
  const r = isClass(obj) ? searchMro(obj.mro, name)
    : typeof obj === 'function' && obj.isType ? searchType(shortName(obj.pyName), name) : null;
  if (!r) return searchType(shortName(typeName(obj)), name);
  return r.owner === null && CLASS_NAMES.type.has(name) ? { owner: 'type', unsure: false } : r;
}

/** obj.name が見つからないときのエラー。message は書き間違いのときの文 */
export function missingAttr(obj, name, message, loc) {
  if (isInstance(obj)) checkSpecial(obj, ['__getattr__'], loc);
  const { owner, unsure } = search(obj, name);
  if (owner !== null) return known(`${owner}.${name}`, loc);
  return new PyError('AttributeError', message + (unsure ? '（つづりを確かめてください。まだ対応していないだけかもしれません）' : ''), loc);
}

/** モジュールの中の名前が見つからないときのエラー（math.prod・from math import prod） */
export function missingInModule(type, mod, name, loc) {
  const names = own(MODULE_NAMES, mod);
  // from … import は、except ImportError で代わりの処理を書く形があるので、種類は ImportError のまま（CPython の古い版と同じ動き）
  if (names?.has(name) || COMMON_MODULE_NAMES.has(name)) {
    const e = known(`${mod}.${name}`, loc);
    return type === 'ImportError' ? new PyError(type, e.pyMessage, loc) : e;
  }
  return new PyError(type, `モジュール '${mod}' に ${name} はありません${names ? '' : '（つづりを確かめてください。まだ対応していないだけかもしれません）'}`, loc);
}

/** import できないモジュール。try・except ImportError で代わりの処理を書く形があるので、種類は ModuleNotFoundError のまま */
export function missingModule(name, available, loc) {
  const list = available.join('・');
  return new PyError('ModuleNotFoundError', STDLIB_MODULES.has(name.split('.')[0])
    ? `モジュール '${name}' は Python にはありますが、まだ対応していません（PyVisualizer で import できるのは ${list} です）`
    : `モジュール '${name}' が見つかりません。つづりを確かめてください。別に入れて使うライブラリなら、まだ対応していません（PyVisualizer で import できるのは ${list} です）`, loc);
}

/** 組み込みの名前（bytes・ascii・__file__ など）なら、そのエラー。そうでなければ null */
export const knownBuiltin = (name, loc) => (BUILTIN_NAMES.has(name) ? known(name.startsWith('__') ? name : `組み込みの ${name}`, loc) : null);

// ── 自作のクラスに書いた、まだ呼ばない特殊メソッド ────────────────────────────

const noSpecial = (cls, name, loc) => new PyError('NotImplemented', `クラス ${cls.name} の特殊メソッド ${name} はまだ対応していません`, loc);

/** 値 v が自作のクラスのインスタンスで、names のどれかを持っていれば止める（黙って無視しない） */
export function checkSpecial(v, names, loc) {
  if (!isInstance(v)) return;
  for (const n of names) if (classLookup(v.cls, n) !== undefined) throw noSpecial(v.cls, n, loc);
}

/** どこで呼ばれるかを使う所で見分けられないもの。クラスを定義したときに止める */
const CLASS_LEVEL = ['__new__', '__del__', '__getattribute__', '__setattr__', '__delattr__', '__init_subclass__', '__set_name__', '__get__', '__set__', '__delete__'];

/** クラスの定義で、まだ呼ばない特殊メソッドを知らせる。locOf は名前 → 書いた行 */
export function checkClassSpecials(cls, locOf) {
  for (const n of CLASS_LEVEL) if (Object.prototype.hasOwnProperty.call(cls.attrs, n)) throw noSpecial(cls, n, locOf(n));
}
