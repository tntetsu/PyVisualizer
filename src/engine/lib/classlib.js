/**
 * lib/classlib.js — クラスを作る道具のモジュール：enum・dataclasses・abc（ADR-021）
 *
 * - enum：列挙型のクラスの本体に書いた名前を、そのクラスのインスタンス（メンバー）に置き換える。メンバーは属性 name・value を持つ
 *   ふつうのインスタンス（メモリのビューでは、クラスの名前の箱に name と value が並ぶ）。Color(1)・Color['RED']・for・len・in
 * - dataclasses：@dataclass が、型注釈を書いたクラスの属性（フィールド）から __init__・__repr__・__eq__（と order・frozen の
 *   比較・ハッシュ）を作る。作った __init__ は組み込みの関数として動く（フレームを作らない）。__post_init__ は利用者の関数として呼ぶ
 * - abc：ABC（か metaclass=ABCMeta）を基底にしたクラスは、@abstractmethod のメソッドが残っているとインスタンスを作れない
 *
 * 文面は CPython 3.12 と同じ形にする（日本語は messages-en.js が英語に戻す）。
 */
import {
  PyError, makeTuple, makeDict, dictSet, isList, isDict, isSet, isTuple, repr, pyEq, pyCmp, hashKey, typeName, truthy, NOT_IMPLEMENTED,
  str, isBool, isInt, isFloat, isStr, normInt, refreshInstanceDict,
} from '../values.js';
import {
  PyClass, ObjectClass, EXCEPTIONS, MODULE_EXCEPTIONS, isClass, isInstance, makeInstance, classLookup,
  isProperty, isStaticMethod, isClassMethod,
} from '../objects.js';
import { noteHeapWrite } from 'js-interpreter/core';
import { bindArgs } from '../interpreter.js';
import { formatValue, setAttr } from '../builtins.js';

const def = (name, fn) => { fn.pyName = name; return fn; };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const moduleClass = (mod, name, bases = [ObjectClass], attrs = {}) => {
  const cls = new PyClass(name, bases, attrs, { builtin: true });
  cls.moduleName = mod;
  return cls;
};
const unsupported = (what, loc) => new PyError('NotImplemented', `${what} はまだ対応していません`, loc);

// ── abc ──────────────────────────────────────────────────────────────────────

/** 抽象メソッドか（@abstractmethod の印。property・staticmethod・classmethod で包んだものも中を見る） */
const isAbstract = (v) => !!(v && (v.isAbstract
  || (isProperty(v) && (v.fget?.isAbstract || v.fset?.isAbstract))
  || ((isStaticMethod(v) || isClassMethod(v)) && v.fn?.isAbstract)));

export const ABC = moduleClass('abc', 'ABC');
ABC.isABC = true;
ABC.abstracts = [];
/** metaclass=ABCMeta と書くためのクラス（ほかの使い方はしない） */
export const ABCMeta = moduleClass('abc', 'ABCMeta');
ABCMeta.isMetaclass = true;

const abstractmethod = def('abstractmethod', (args) => {
  const f = args[0];
  if (f && typeof f === 'object') f.isAbstract = true;
  return f;
});

/** 抽象メソッドの名前の並び（実装のないもの）を決める。ABC の派生でなければ何もしない */
function finishAbstract(cls, abcMeta) {
  if (!abcMeta && !cls.bases.some(b => b.isABC)) return;
  cls.isABC = true;
  const names = new Set(Object.keys(cls.attrs).filter(k => isAbstract(cls.attrs[k])));
  for (const b of cls.bases) for (const k of b.abstracts ?? []) if (isAbstract(classLookup(cls, k))) names.add(k);
  cls.abstracts = [...names].sort();
}

/** 抽象メソッドが残っているクラスのインスタンスを作ろうとしたとき（CPython 3.12 と同じ文面） */
export function checkAbstract(cls, loc) {
  if (!cls.abstracts?.length) return;
  const list = cls.abstracts.map(k => `'${k}'`).join(', ');
  throw new PyError('TypeError', `抽象クラス ${cls.name} はインスタンスを作れません（抽象メソッド ${list} を実装していません）`, loc);
}

export const makeAbcModule = () => ({ ABC, ABCMeta, abstractmethod });

// ── enum ─────────────────────────────────────────────────────────────────────

const enumRepr = def('__repr__', ([self]) => `<${self.cls.name}.${self.attrs.name}: ${repr(self.attrs.value)}>`);
const enumStr = def('__str__', ([self]) => `${self.cls.name}.${self.attrs.name}`);
export const Enum = moduleClass('enum', 'Enum', [ObjectClass], { __repr__: enumRepr, __str__: enumStr });
Enum.isEnumBase = true;
/**
 * IntEnum・StrEnum（ADR-024）：メンバーは int・str として振る舞う（演算・比較・hash・添字などは values.js の mixinValue で値に読み替える）。
 * str()・format() は値の str（CPython 3.12 の ReprEnum）。repr は Enum と同じ <P.HIGH: 3>
 */
const valueStr = def('__str__', ([self]) => str(self.attrs.value));
const valueFormat = def('__format__', ([self, spec], _k, ctx) => formatValue(self.attrs.value, spec, ctx.loc));
const IntEnum = moduleClass('enum', 'IntEnum', [Enum], { __str__: valueStr, __format__: valueFormat });
IntEnum.isEnumBase = true;
IntEnum.enumMixinBase = 'int';
IntEnum.enumStrValue = true;   // str()・format()・%s も値（ADR-024）
const StrEnum = moduleClass('enum', 'StrEnum', [Enum], { __str__: valueStr, __format__: valueFormat });
StrEnum.isEnumBase = true;
StrEnum.enumMixinBase = 'str';
StrEnum.enumStrValue = true;

/**
 * class C(str, Enum)・class N(int, Enum) の基底の int・str の代わりに置くクラス（ADR-029）。値としての振る舞いは IntEnum・StrEnum と同じで、
 * str()・format()・%s は Enum と同じ C.RED（CPython 3.12）。MRO は CPython と同じ (C, str, Enum, object)
 */
const MIXIN_BASES = Object.fromEntries(['int', 'str'].map((t) => {
  const cls = new PyClass(t, [ObjectClass], {}, { builtin: true });   // repr は <class 'int'>（モジュールの名前を付けない）
  cls.enumMixinBase = t;
  return [t, cls];
}));
/** 基底に書いた組み込みの型（int・str など）を、列挙型と一緒なら置き換える。ほかは「まだ対応していません」（ADR-029） */
export function builtinTypeBase(name, bases, loc) {
  if (MIXIN_BASES[name] && bases.some(b => isClass(b) && b.mro.includes(Enum))) return MIXIN_BASES[name];
  throw unsupported(`組み込みの型 ${name} を基底にするクラス`, loc);
}

/** IntEnum の値は int() と同じに整数にし、StrEnum の値は文字列に限る（CPython と同じ） */
function mixinMemberValue(cls, value, loc) {
  if (cls.enumMixin === 'int') {
    if (isBool(value)) return value ? 1 : 0;
    if (isInt(value)) return value;
    if (isFloat(value)) return normInt(BigInt(Math.trunc(value.v)));
    if (isStr(value) && /^\s*[+-]?\d+(_\d+)*\s*$/.test(value)) return normInt(BigInt(value.trim().replace(/_/g, '')));
    throw new PyError('ValueError', `${repr(value)} は整数に変換できません`, loc);
  }
  if (cls.enumMixin === 'str' && !isStr(value) && cls.enumStrValue) throw new PyError('TypeError', `列挙型 StrEnum の値 ${repr(value)} は文字列ではありません`, loc);
  if (cls.enumMixin === 'str' && !isStr(value)) return str(value);   // class C(str, Enum)：str(値)（CPython と同じ。ADR-029）
  return value;
}

/** まだ対応していない列挙型（基底にすると知らせる） */
const UNSUPPORTED_ENUMS = Object.fromEntries(['Flag', 'IntFlag'].map(n => {
  const c = moduleClass('enum', n, [Enum]);
  c.unsupportedBase = `enum.${n}`;
  return [n, c];
}));
const AutoClass = moduleClass('enum', 'auto');
const auto = def('auto', () => makeInstance(AutoClass));
AutoClass.attrs.__repr__ = def('__repr__', () => 'auto(_auto_null)');

export const isEnumClass = (v) => isClass(v) && v !== Enum && v.mro.includes(Enum);
export const isEnumMember = (v) => isInstance(v) && v.cls.enumMembers !== undefined && v.cls.enumMembers.includes(v);
export const enumClassRepr = (cls) => `<enum '${cls.name}'>`;

/** 列挙型のクラスの本体で、メンバーになる名前と値か（関数・property・dunder・_sunder_ はならない） */
function isMemberCandidate(name, v) {
  if (/^__.*__$/.test(name) || /^_[^_].*_$|^_$/.test(name)) return false;
  if (typeof v === 'function' || v?.__type__ === 'JSFunction' || isProperty(v) || isStaticMethod(v) || isClassMethod(v) || isClass(v)) return false;
  return true;
}

/** クラスの本体で同じメンバーの名前に 2 回代入したとき（評価器の assignName が呼ぶ） */
export function checkEnumRedefine(env, name, value, loc) {
  if (!env.bindings.has(name)) return;
  const old = env.bindings.get(name);
  if (isMemberCandidate(name, old)) {
    throw new PyError('TypeError', `列挙型のメンバー '${name}' は、すでに ${repr(old)} として定義されています`, loc);
  }
}

/** 基底クラスの並びを確かめる（まだ対応していない列挙型・メンバーのある列挙型の継承） */
export function checkBases(name, bases, loc) {
  for (const b of bases) {
    if (b.unsupportedBase) throw unsupported(b.unsupportedBase, loc);
    if (b.enumMembers?.length) throw new PyError('TypeError', `メンバーのある列挙型 ${enumClassRepr(b)} は継承できません（${enumClassRepr({ name })}）`, loc);
  }
}

/** 列挙型のクラスができたとき：本体の名前をメンバーに置き換える（メンバーの __init__ は利用者の関数として呼ぶ） */
function finishEnum(cls, call, loc) {
  cls.enumMixin = cls.mro.find(c => c.enumMixinBase)?.enumMixinBase;   // IntEnum・StrEnum（ADR-024）・class C(str, Enum)（ADR-029）
  cls.enumStrValue = cls.mro.some(c => c.enumStrValue);
  const members = [];
  const names = new Map();
  const numbers = [];
  for (const [name, raw] of Object.entries(cls.attrs)) {
    if (!isMemberCandidate(name, raw)) continue;
    let value = raw;
    if (isInstance(raw) && raw.cls === AutoClass && cls.enumMixin === 'str' && cls.enumStrValue) {   // StrEnum の auto()：名前を小文字にしたもの（ADR-024）
      value = name.toLowerCase();
    } else if (isInstance(raw) && raw.cls === AutoClass) {   // auto()：前の値のいちばん大きい整数＋1（なければ 1。CPython 3.12）
      value = numbers.length ? numbers.reduce((a, b) => (pyCmp(a, b, '<') < 0 ? b : a)) : 1;
      if (numbers.length) value = typeof value === 'bigint' ? value + 1n : value + 1;
    }
    value = mixinMemberValue(cls, value, loc);
    if (typeof value === 'number' || typeof value === 'bigint') numbers.push(value);
    const alias = members.find(m => pyEq(m.attrs.value, value));
    if (alias) { names.set(name, alias); cls.attrs[name] = alias; continue; }
    const m = makeInstance(cls);
    m.attrs.name = name;
    m.attrs.value = value;
    const init = classLookup(cls, '__init__');
    if (init !== undefined) call(init, [m, ...(isTuple(value) ? value : [value])]);
    members.push(m);
    names.set(name, m);
    cls.attrs[name] = m;
  }
  cls.enumMembers = members;
  cls.enumNames = names;
}

/** Color(1)：値からメンバーを引く */
export function enumLookup(cls, args, kwargs, loc) {
  if (!cls.enumMembers || args.length !== 1 || Object.keys(kwargs).length) {
    throw unsupported('Enum(…) で列挙型を作る書き方', loc);
  }
  const v = args[0];
  if (cls.enumMembers.includes(v)) return v;
  const m = cls.enumMembers.find(x => pyEq(x.attrs.value, v));
  if (!m) throw new PyError('ValueError', `${repr(v)} は ${cls.name} の値にありません`, loc);
  return m;
}

/** Color['RED']：名前からメンバーを引く */
export function enumByName(cls, key, loc) {
  const m = cls.enumNames?.get(key);
  if (typeof key === 'string' && m) return m;
  throw new PyError('KeyError', `列挙型 ${cls.name} に名前 ${repr(key)} のメンバーはありません`, loc);
}

/** x in Color：メンバーか、メンバーの値（CPython 3.12） */
export const enumContains = (cls, x) => cls.enumMembers.includes(x) || cls.enumMembers.some(m => pyEq(m.attrs.value, x));

const unique = def('unique', (args, _k, ctx) => {
  const cls = args[0];
  if (!isEnumClass(cls)) throw new PyError('TypeError', `@unique は列挙型のクラスに付けます（${typeName(cls)} に付いています）`, ctx.loc);
  const dups = [...cls.enumNames].filter(([n, m]) => m.attrs.name !== n).map(([n, m]) => `${n} -> ${m.attrs.name}`);
  if (dups.length) throw new PyError('ValueError', `${enumClassRepr(cls)} に同じ値のメンバーがあります: ${dups.join(', ')}`, ctx.loc);
  return cls;
});

export const makeEnumModule = () => ({ Enum, IntEnum, StrEnum, auto, unique, ...UNSUPPORTED_ENUMS });

// ── dataclasses ──────────────────────────────────────────────────────────────

export const FrozenInstanceError = moduleClass('dataclasses', 'FrozenInstanceError', [EXCEPTIONS.AttributeError]);
MODULE_EXCEPTIONS.FrozenInstanceError = FrozenInstanceError;

const FieldClass = moduleClass('dataclasses', 'Field');
FieldClass.attrs.__repr__ = def('__repr__', ([self]) => `Field(name=${repr(self.attrs.name ?? null)})`);
const FACTORY = Object.freeze({ toString: () => '<factory>' });   // __init__ の既定値の印（default_factory を呼ぶ）

const FIELD_OPTIONS = ['default', 'default_factory', 'init', 'repr', 'compare'];
const field = def('field', (args, kwargs, ctx) => {
  if (args.length) throw new PyError('TypeError', 'field() の引数はキーワードで渡します', ctx.loc);
  for (const k of Object.keys(kwargs)) if (!FIELD_OPTIONS.includes(k)) throw unsupported(`field() の引数 ${k}`, ctx.loc);
  if (own(kwargs, 'default') && own(kwargs, 'default_factory')) {
    throw new PyError('ValueError', 'field() に default と default_factory の両方は指定できません', ctx.loc);
  }
  const f = makeInstance(FieldClass);
  f.spec = {
    default: own(kwargs, 'default') ? kwargs.default : undefined,
    factory: kwargs.default_factory ?? null,
    init: kwargs.init ?? true, repr: kwargs.repr ?? true, compare: kwargs.compare ?? true,
  };
  return f;
});

const isDataclass = (v) => !!(isClass(v) ? v.dataclassFields : isInstance(v) && v.cls.dataclassFields);
/** 基底クラスのフィールド → 自分の型注釈の順にフィールドを集める（同じ名前は前の位置のまま上書き） */
function collectFields(cls, loc) {
  const fields = new Map();
  for (const b of [...cls.mro].slice(1).reverse()) for (const f of b.dataclassFields ?? []) fields.set(f.name, f);
  for (const name of cls.annotations ?? []) {
    const raw = own(cls.attrs, name) ? cls.attrs[name] : undefined;
    const spec = isInstance(raw) && raw.cls === FieldClass ? { ...raw.spec } : { default: raw, factory: null, init: true, repr: true, compare: true };
    if (spec.default !== undefined && (isList(spec.default) || isDict(spec.default) || isSet(spec.default))) {
      throw new PyError('ValueError', `フィールド ${name} の既定値に、変更できる値（${typeName(spec.default)}）は使えません（default_factory を使います）`, loc);
    }
    // 既定値のあるフィールドはクラスの属性に既定値を残し、ないものは消す（CPython と同じ）
    if (spec.default !== undefined) cls.attrs[name] = spec.default;
    else delete cls.attrs[name];
    fields.set(name, { name, ...spec });
  }
  return [...fields.values()];
}

const fieldTuple = (inst, fs) => makeTuple(fs.filter(f => f.compare).map(f => inst.attrs[f.name]));
const sameClass = (a, b) => isInstance(b) && b.cls === a.cls;
/** フィールドのタプルのキーの文字列から作る整数（frozen の dataclass の hash） */
const strHash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; };

const DATACLASS_OPTIONS = ['init', 'repr', 'eq', 'order', 'frozen'];
const ORDER = { __lt__: '<', __le__: '<=', __gt__: '>', __ge__: '>=' };

/** @dataclass の本体：クラスにメソッドを足して返す */
function processDataclass(cls, opts, loc) {
  const o = { init: true, repr: true, eq: true, order: false, frozen: false, ...opts };
  if (o.order && !o.eq) throw new PyError('ValueError', 'order=True には eq=True が必要です', loc);
  const fields = collectFields(cls, loc);
  let seenDefault = false;
  for (const f of fields.filter(x => x.init)) {
    const has = f.default !== undefined || f.factory !== null;
    if (!has && seenDefault) throw new PyError('TypeError', `既定値のない引数 '${f.name}' が、既定値のある引数の後ろにあります`, loc);
    seenDefault ||= has;
  }
  cls.dataclassFields = fields;
  if (o.frozen || cls.bases.some(b => b.frozenDataclass)) cls.frozenDataclass = true;
  const setIfAbsent = (name, fn) => { if (!own(cls.attrs, name)) cls.attrs[name] = def(name, fn); };

  if (o.init) {
    const spec = [{ name: 'self', kind: 'pos' }, ...fields.filter(f => f.init).map(f => ({
      name: f.name, kind: 'pos', default: f.factory !== null ? FACTORY : f.default,
    }))];
    const fake = { name: '__init__', qualName: `${cls.name}.__init__`, paramSpec: spec };
    setIfAbsent('__init__', (args, kwargs, ctx) => {
      const scratch = { bindings: new Map() };
      bindArgs(fake, args, kwargs, scratch, ctx.loc);
      const self = args[0];
      for (const f of fields) {
        // init=False のフィールドは、default_factory があるときだけ入れる（既定値はクラスの属性のまま。CPython と同じ）
        if (!f.init && f.factory === null) continue;
        let v = f.init ? scratch.bindings.get(f.name) : FACTORY;
        if (v === FACTORY) v = ctx.call(f.factory, []);
        if (classLookup(self.cls, '__setattr__') !== undefined) { setAttr(self, f.name, v, ctx.loc); continue; }   // 自作の __setattr__（ADR-052）
        self.attrs[f.name] = v;   // frozen でも __init__ では代入できる（CPython は object.__setattr__ を使う）
        refreshInstanceDict(self);   // __dict__ も合わせる（ADR-027）
        noteHeapWrite();
      }
      const post = classLookup(self.cls, '__post_init__');
      if (post !== undefined) ctx.call(post, [self]);
      return null;
    });
  }
  if (o.repr) {
    setIfAbsent('__repr__', ([self]) => `${self.cls.name}(${fields.filter(f => f.repr).map(f => `${f.name}=${repr(self.attrs[f.name])}`).join(', ')})`);
  }
  if (o.eq) {
    setIfAbsent('__eq__', ([self, other]) => (sameClass(self, other) ? pyEq(fieldTuple(self, fields), fieldTuple(other, fields)) : NOT_IMPLEMENTED));
    if (!own(cls.attrs, '__hash__')) {
      cls.attrs.__hash__ = o.frozen ? def('__hash__', ([self], _k, ctx) => strHash(hashKey(fieldTuple(self, fields), ctx.loc))) : null;
    }
  }
  if (o.order) {
    for (const [name, op] of Object.entries(ORDER)) {
      if (own(cls.attrs, name)) {
        throw new PyError('TypeError', `order=True のクラス ${cls.name} の ${name} は書けません（自分で書くときは order=True を外します）`, loc);
      }
      cls.attrs[name] = def(name, ([self, other], _k, ctx) => {
        if (!sameClass(self, other)) return NOT_IMPLEMENTED;
        const c = pyCmp(fieldTuple(self, fields), fieldTuple(other, fields), op, ctx.loc);
        return op === '<' ? c < 0 : op === '<=' ? c <= 0 : op === '>' ? c > 0 : c >= 0;
      });
    }
  }
  if (!own(cls.attrs, '__match_args__')) cls.attrs.__match_args__ = makeTuple(fields.filter(f => f.init).map(f => f.name));
  noteHeapWrite();
  return cls;
}

const dataclass = def('dataclass', (args, kwargs, ctx) => {
  for (const k of Object.keys(kwargs)) if (!DATACLASS_OPTIONS.includes(k)) throw unsupported(`dataclass() の引数 ${k}`, ctx.loc);
  const opts = Object.fromEntries(Object.entries(kwargs).map(([k, v]) => [k, truthy(v)]));
  if (args.length === 0) return def('dataclass', (a2, _k2, ctx2) => decorate(a2[0], opts, ctx2.loc));
  return decorate(args[0], opts, ctx.loc);
});
function decorate(cls, opts, loc) {
  if (!isClass(cls)) throw new PyError('TypeError', `@dataclass はクラスに付けます（${typeName(cls)} に付いています）`, loc);
  return processDataclass(cls, opts, loc);
}

/** frozen の dataclass の属性に代入・削除しようとしたとき（builtins.js の setAttr・delAttr が呼ぶ） */
export function checkFrozen(obj, name, loc, del = false) {
  if (isInstance(obj) && obj.cls.frozenDataclass) {
    throw new PyError('FrozenInstanceError', del ? `frozen の dataclass のフィールド '${name}' は消せません`
      : `frozen の dataclass のフィールド '${name}' は変更できません`, loc);
  }
}

const needDataclass = (fname, v, loc) => {
  if (!isDataclass(v)) throw new PyError('TypeError', `${fname}() には dataclass のインスタンスを渡します（${typeName(v)} が渡されました）`, loc);
};
/** asdict・astuple：dataclass・list・tuple・dict の中まで写す */
function deepConvert(v, toDict) {
  if (isInstance(v) && v.cls.dataclassFields) {
    const items = v.cls.dataclassFields.map(f => [f.name, deepConvert(v.attrs[f.name], toDict)]);
    if (!toDict) return makeTuple(items.map(([, x]) => x));
    const d = makeDict();
    for (const [k, x] of items) dictSet(d, k, x);
    return d;
  }
  if (isTuple(v)) return makeTuple(v.map(x => deepConvert(x, toDict)));
  if (isList(v)) return v.map(x => deepConvert(x, toDict));
  if (isDict(v)) {
    const d = makeDict();
    v.keys.forEach((k, i) => dictSet(d, deepConvert(k, toDict), deepConvert(v.values[i], toDict)));
    return d;
  }
  return v;
}

const fieldsOf = def('fields', (args, _k, ctx) => {
  const v = args[0];
  if (!isDataclass(v)) throw new PyError('TypeError', `fields() には dataclass かそのインスタンスを渡します（${typeName(v)} が渡されました）`, ctx.loc);
  const cls = isClass(v) ? v : v.cls;
  return makeTuple(cls.dataclassFields.map(f => { const x = makeInstance(FieldClass); x.attrs.name = f.name; return x; }));
});

export const makeDataclassesModule = () => ({
  dataclass, field, FrozenInstanceError, fields: fieldsOf,
  asdict: def('asdict', (args, _k, ctx) => { needDataclass('asdict', args[0], ctx.loc); return deepConvert(args[0], true); }),
  astuple: def('astuple', (args, _k, ctx) => { needDataclass('astuple', args[0], ctx.loc); return deepConvert(args[0], false); }),
  replace: def('replace', (args, kwargs, ctx) => {
    const obj = args[0];
    needDataclass('replace', obj, ctx.loc);
    const kw = {};
    for (const f of obj.cls.dataclassFields) if (f.init) kw[f.name] = own(kwargs, f.name) ? kwargs[f.name] : obj.attrs[f.name];
    for (const k of Object.keys(kwargs)) if (!own(kw, k)) kw[k] = kwargs[k];   // ないフィールドの名前は __init__ が知らせる
    return ctx.call(obj.cls, [], kw);
  }),
  is_dataclass: def('is_dataclass', (args) => isDataclass(args[0])),
});

// ── クラスができたとき（評価器の ClassDeclaration が呼ぶ） ──────────────────────

/**
 * @param {PyClass} cls
 * @param {{abcMeta: boolean, call: (fn: any, args: any[]) => any}} opts call は利用者の関数を呼ぶ（列挙型のメンバーの __init__）
 */
export function finishClass(cls, { abcMeta = false, call, loc }) {
  if (isEnumClass(cls)) finishEnum(cls, call, loc);
  finishAbstract(cls, abcMeta);
}
