/**
 * lib/namedtuple.js — 名前付きタプル（collections.namedtuple・typing.NamedTuple。ADR-023）
 *
 * - 名前付きタプルのクラスは PyClass に印 namedTuple（{ fields, defaults }）を付けたもの。mro は CPython と同じく (P, tuple, object)
 * - インスタンスは tuple（__pytuple__ の印の付いた凍った配列）に、どのクラスかの印 pyCls を足したもの。
 *   添字・反復・比較・ハッシュ・連結・アンパックは tuple のまま動く（CPython でも tuple の派生）
 * - 属性：フィールドの名前は位置で引く。_fields・_field_defaults・_asdict()・_replace()・_make() と、
 *   クラスの本体に書いたメソッドはクラスから引く。フィールドへの代入は AttributeError（can't set attribute）
 * - repr は P(x=1, y=2)（クラスに __repr__ があればそれを呼ぶ）。トレースの写しも pyCls を保つ（values.js の pyCloneHook）
 */
import { PyError, makeTuple, makeDict, isStr, isTuple, iterate, repr, str } from '../values.js';
import { PyClass, ObjectClass } from '../objects.js';
import { signAll } from '../signatures.js';
import { bindArgs } from '../interpreter.js';

const def = (name, fn) => { fn.pyName = name; return fn; };

/** mro に入る tuple のクラス（P.__mro__ を CPython と同じ (P, tuple, object) にするため。isinstance(p, tuple) は組み込みの型で見る） */
export const TupleClass = new PyClass('tuple', [ObjectClass], {}, { builtin: true });

/** 名前付きタプルなら、そのクラス */
export const namedTupleClassOf = (v) => (isTuple(v) && v.pyCls ? v.pyCls : null);
/** クラス（とその派生）の名前付きタプルの情報 */
const infoOf = (cls) => cls.mro.find(c => c.namedTuple)?.namedTuple ?? null;
export const isNamedTupleClass = (cls) => infoOf(cls) !== null;

/** クラス cls の名前付きタプルを作る */
function makeNT(cls, items) {
  const t = [...items];
  Object.defineProperty(t, '__pytuple__', { value: true, enumerable: false });
  Object.defineProperty(t, 'pyCls', { value: cls, enumerable: false });
  return Object.freeze(t);
}

/** P(1, 2)・P(x=1, y=2)。引数の誤りの文面は CPython と同じく P.__new__() */
export function buildNamedTuple(cls, args, kwargs, loc) {
  const { fields, defaults } = infoOf(cls);
  const fake = {
    name: '__new__', qualName: `${cls.name}.__new__`,
    paramSpec: [{ name: '_cls', kind: 'pos' }, ...fields.map(f => ({ name: f, kind: 'pos', ...(defaults.has(f) ? { default: defaults.get(f) } : {}) }))],
  };
  const scratch = { bindings: new Map() };
  bindArgs(fake, [cls, ...args], kwargs, scratch, loc);
  return makeNT(cls, fields.map(f => scratch.bindings.get(f)));
}

/** repr：P(x=1, y=2) */
export const namedTupleRepr = (v, reprItem) => `${v.pyCls.name}(${infoOf(v.pyCls).fields.map((f, i) => `${f}=${reprItem(v[i])}`).join(', ')})`;

/** フィールドの値（なければ undefined） */
export function namedTupleField(v, name) {
  const i = infoOf(v.pyCls).fields.indexOf(name);
  return i < 0 ? undefined : v[i];
}

/** フィールドへの代入（CPython と同じく、フィールドなら can't set attribute、ほかは属性がない） */
export function namedTupleSetAttr(v, name, loc) {
  if (infoOf(v.pyCls).fields.includes(name)) throw new PyError('AttributeError', `名前付きタプルのフィールド ${name} には代入できません`, loc);
  throw new PyError('AttributeError', `${v.pyCls.name} に ${name} という属性はありません`, loc);
}

const KEYWORDS = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif',
  'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise',
  'return', 'try', 'while', 'with', 'yield']);
const IDENT = /^[\p{L}_][\p{L}\p{N}_]*$/u;

/** 型の名前とフィールドの名前の検査（CPython の collections.namedtuple と同じ順・文面） */
function checkNames(typename, fields, loc) {
  for (const n of [typename, ...fields]) {
    if (!IDENT.test(n)) throw new PyError('ValueError', `型の名前とフィールドの名前には識別子を書きます（'${n}'）`, loc);
    if (KEYWORDS.has(n)) throw new PyError('ValueError', `型の名前とフィールドの名前にキーワードは使えません（'${n}'）`, loc);
  }
  const seen = new Set();
  for (const n of fields) {
    if (n.startsWith('_')) throw new PyError('ValueError', `フィールドの名前を _ で始めることはできません（'${n}'）`, loc);
    if (seen.has(n)) throw new PyError('ValueError', `フィールドの名前 '${n}' が重なっています`, loc);
    seen.add(n);
  }
}

/**
 * 名前付きタプルのクラスを作る。defaults はフィールドの名前 → 既定値、attrs はクラスの本体に書いたメソッドなど（typing.NamedTuple）
 */
export function makeNamedTupleClass(name, fields, defaults = new Map(), attrs = {}) {
  const cls = new PyClass(name, [TupleClass], { ...attrs });
  cls.namedTuple = { fields, defaults };
  const own = (n) => Object.prototype.hasOwnProperty.call(cls.attrs, n);
  const set = (n, v) => { if (!own(n)) cls.attrs[n] = v; };
  set('_fields', makeTuple(fields));
  set('_field_defaults', makeDict(fields.filter(f => defaults.has(f)).map(f => [f, defaults.get(f)])));
  set('__match_args__', makeTuple(fields));
  set('_asdict', def('_asdict', ([self]) => makeDict(fields.map((f, i) => [f, self[i]]))));
  set('_replace', def('_replace', ([self], kwargs, ctx) => {
    const extra = Object.keys(kwargs).filter(k => !fields.includes(k));
    if (extra.length) throw new PyError('ValueError', `ないフィールドの名前です：[${extra.map(k => repr(k)).join(', ')}]`, ctx.loc);
    return makeNT(self.pyCls, fields.map((f, i) => (Object.prototype.hasOwnProperty.call(kwargs, f) ? kwargs[f] : self[i])));
  }));
  set('_make', { __type__: 'PyClassMethod', name: '_make', fn: def('_make', ([c, src], _k, ctx) => {
    const items = [...iterate(src, ctx.loc)];
    if (items.length !== fields.length) throw new PyError('TypeError', `引数は ${fields.length} 個ですが、${items.length} 個渡されました`, ctx.loc);
    return makeNT(c, items);
  }) });
  signAll(cls.attrs, 'namedtuple', true);   // 引数の決まり（ADR-049）
  return cls;
}

/** collections.namedtuple(typename, field_names, *, defaults=None) */
export const namedtuple = def('namedtuple', (args, kwargs, ctx) => {
  const loc = ctx.loc;
  if (args.length !== 2) throw new PyError('TypeError', `namedtuple() の位置引数は 2 個ですが、${args.length} 個渡されました`, loc);
  for (const k of Object.keys(kwargs)) {
    if (k === 'rename' || k === 'module') throw new PyError('NotImplemented', `namedtuple() の引数 ${k} はまだ対応していません`, loc);
    if (k !== 'defaults') throw new PyError('TypeError', `namedtuple() に ${k} という引数はありません`, loc);
  }
  // 型の名前・フィールドの名前は str() で文字列にする（CPython と同じ）
  const typename = str(args[0]);
  const spec = args[1];
  const raw = isStr(spec) ? spec.replace(/,/g, ' ').split(/\s+/).filter(Boolean) : [...iterate(spec, loc)].map(f => str(f));
  checkNames(typename, raw, loc);
  const dv = kwargs.defaults == null ? [] : [...iterate(kwargs.defaults, loc)];
  if (dv.length > raw.length) throw new PyError('TypeError', 'フィールドの数より多くの既定値が渡されました', loc);
  const defaults = new Map(raw.slice(raw.length - dv.length).map((f, i) => [f, dv[i]]));
  return makeNamedTupleClass(typename, raw, defaults);
});

/**
 * class P(NamedTuple): の本体から作る。annotations は型注釈を書いた名前の並び、bindings は本体で作った名前
 * （フィールドの既定値は bindings から取り、クラスの属性には残さない）
 */
export function namedTupleFromBody(name, annotations, bindings, loc) {
  const fields = [...new Set(annotations)];
  const defaults = new Map();
  for (const f of fields) {
    if (bindings.has(f)) defaults.set(f, bindings.get(f));
    else if (defaults.size) throw new PyError('TypeError', `既定値のないフィールド ${f} は、既定値のあるフィールド ${[...defaults.keys()].at(-1)} の後に書けません`, loc);
  }
  for (const f of fields) if (f.startsWith('_')) throw new PyError('ValueError', `フィールドの名前を _ で始めることはできません（'${f}'）`, loc);
  const attrs = Object.fromEntries([...bindings].filter(([k]) => !fields.includes(k)));
  return makeNamedTupleClass(name, fields, defaults, attrs);
}

/** typing.NamedTuple('P', [('x', int), ('y', int)]) */
export function namedTupleFunctional(args, kwargs, loc) {
  if (args.length !== 2 || Object.keys(kwargs).length) throw new PyError('NotImplemented', 'NamedTuple(名前, [(フィールド, 型), …]) 以外の呼び方 はまだ対応していません', loc);
  const [typename, spec] = args;
  const fields = [];
  for (const pair of iterate(spec, loc)) {
    const p = [...iterate(pair, loc)];
    if (p.length !== 2 || !isStr(p[0])) throw new PyError('TypeError', 'NamedTuple() のフィールドは (名前, 型) の組で書きます', loc);
    fields.push(p[0]);
  }
  checkNames(String(typename), fields, loc);
  return makeNamedTupleClass(String(typename), fields);
}
