/**
 * lib/typing.js — typing と __future__（ADR-022）
 *
 * PyVisualizer は型注釈を評価しない（関数の引数・戻り値・変数の注釈は読み飛ばす）。typing は、注釈の外で型を値として使う所
 * （型の別名 `Vector = list[float]`・`TypeVar`・`Generic[T]` や `Protocol` を基底に書くクラス・`cast`・`NewType`・`TypedDict`）が
 * 動くように作る。型の値は PyTypeExpr 1 つの形で表し、repr は CPython 3.12 と同じ（typing.List[int]・typing.Optional[int]・
 * list[int]・int | None・~T）。評価器は、添字（getItem）・|（binop）・呼び出し（pyCallG）・基底クラス（pyMroEntry）を、ここに任せる。
 * 実行時の型の検査はしない（CPython と同じ）。isinstance に typing の型を渡す形・get_type_hints はまだ扱わない。NamedTuple は lib/namedtuple.js（ADR-023）。
 */
import { PyError, ELLIPSIS, makeDict, dictEntries, isDict, isStr, repr, typeName, snapshotOf } from '../values.js';
import { PyClass, ObjectClass, isClass, isInstance } from '../objects.js';
import { noteHeapWrite } from 'js-interpreter/core';

const def = (name, fn) => { fn.pyName = name; return fn; };

/** typing の基底クラス（Generic・Protocol・TypedDict・NamedTuple）。クラスの mro に入る */
const mkBase = (name, bases = [ObjectClass], extra = {}) => {
  const c = new PyClass(name, bases, {}, { builtin: true });
  c.moduleName = 'typing';
  Object.assign(c, extra);
  return c;
};
export const GenericClass = mkBase('Generic');
export const ProtocolClass = mkBase('Protocol', [GenericClass]);
export const TypedDictClass = mkBase('TypedDict', [ObjectClass], { typedDict: true });
export const NamedTupleClass = mkBase('NamedTuple', [ObjectClass], { namedTupleBase: true });

/** 組み込みの型（list など）のうち、添字を付けられる物（list[int]） */
const SUBSCRIPTABLE_BUILTINS = new Set(['list', 'dict', 'tuple', 'set', 'frozenset', 'type']);
// type は組み込みの関数として作ってあり、型の印（isType）がない（type[Foo] のために名前で見る）
const isBuiltinType = (v) => typeof v === 'function' && (v.isType === true || v.pyName === 'type');

/** 型の引数の repr（CPython の typing._type_repr。inTyping：typing の型の中なら None は NoneType、文字列は ForwardRef） */
function argRepr(v, inTyping) {
  if (v instanceof PyTypeExpr) return v.pyRepr();
  if (v === null || v === undefined) return inTyping ? 'NoneType' : 'None';
  if (v === ELLIPSIS) return '...';
  if (isBuiltinType(v)) return v.pyName;
  if (isClass(v)) return v.builtin && !v.moduleName ? v.name : `${v.moduleName ?? '__main__'}.${v.name}`;
  if (Array.isArray(v) && !Object.isFrozen(v)) return `[${v.map(x => argRepr(x, inTyping)).join(', ')}]`;   // Callable[[int, str], bool] の [int, str]
  if (isStr(v)) return inTyping ? `ForwardRef(${repr(v)})` : repr(v);
  return repr(v);
}

/**
 * 型の値。kind：
 *   'special'（Any・Optional・Union・Literal など。添字の付け方は名前ごと）・'alias'（List・Dict・Iterable などの typing の型。
 *   origin は対応する組み込みの型か null）・'builtin'（list[int]）・'union'（int | None）・'generic'（Generic[T]・Stack[int]。
 *   origin はクラス）・'typevar'（~T）・'newtype'（UserId）
 */
export class PyTypeExpr {
  constructor(kind, name, { args = null, origin = null, extra = null } = {}) {
    this.kind = kind;
    this.name = name;
    this.args = args;
    this.origin = origin;
    this.extra = extra;
    Object.freeze(this);
  }
  get pyTypeName() {
    return { special: '_SpecialForm', alias: '_GenericAlias', builtin: 'GenericAlias', union: 'UnionType', generic: '_GenericAlias', typevar: 'TypeVar', newtype: 'NewType' }[this.kind];
  }
  pyRepr() {
    const a = (inTyping) => this.args.map(x => argRepr(x, inTyping)).join(', ');
    switch (this.kind) {
      case 'typevar': return `~${this.name}`;
      case 'newtype': return `__main__.${this.name}`;
      case 'union': return this.args.map(x => argRepr(x, false)).join(' | ');
      case 'builtin': return `${this.name}[${this.args.length ? a(false) : '()'}]`;
      case 'generic': return `${argRepr(this.origin, true)}[${a(true)}]`;
      default: {
        if (this.args === null) return `typing.${this.name}`;
        if (this.name === 'Union' && this.args.length === 2 && this.args.includes(null)) return `typing.Optional[${argRepr(this.args.find(x => x !== null), true)}]`;
        // Literal の引数は値、Annotated の 2 つ目からは付け足しの値（repr のまま）
        if (this.name === 'Literal') return `typing.Literal[${a(false)}]`;
        if (this.name === 'Annotated') return `typing.Annotated[${[argRepr(this.args[0], true), ...this.args.slice(1).map(x => repr(x))].join(', ')}]`;
        return `typing.${this.name}[${a(true)}]`;
      }
    }
  }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf(this.pyTypeName, this.pyRepr()); }
  /** 基底クラスに書いたとき（class Stack(Generic[T])）の、本当の基底 */
  get pyMroEntry() { return this.kind === 'generic' ? this.origin : undefined; }
  /** 添字（List[int] など） */
  pyGetItem(key, loc) {
    const keys = Array.isArray(key) && Object.isFrozen(key) ? [...key] : [key];   // tuple は複数の引数
    if (this.args !== null && this.kind !== 'typevar') throw new PyError('TypeError', `${this.pyRepr()} にはもう型の引数が付いています`, loc);
    if (this.kind === 'special') return special(this.name, keys, loc);
    if (this.kind === 'alias') return new PyTypeExpr('alias', this.name, { args: keys, origin: this.origin });
    // 残るのは TypeVar と NewType（CPython の型の名前で書く）
    throw new PyError('TypeError', `${this.kind === 'typevar' ? 'typing.TypeVar' : 'NewType'} には [ ] で添字を付けられません`, loc);
  }
  /** 呼び出し：list[int]([1]) は list([1])、Stack[int]() は Stack()。typing の List[int]() は CPython と同じく TypeError */
  * pyCallG(args, kwargs, h) {
    if (this.kind === 'newtype') return args[0];
    if (this.kind === 'builtin') return yield h.call(this.origin, args, kwargs);
    if (this.kind === 'generic') {
      // Stack[int]() で作ったインスタンスには、CPython と同じく __orig_class__ を付ける（typing._GenericAlias.__call__）
      const r = yield h.call(this.origin, args, kwargs);
      if (isInstance(r)) { r.attrs.__orig_class__ = this; noteHeapWrite(); }
      return r;
    }
    if (this.kind === 'alias' && this.origin) throw new PyError('TypeError', `typing の ${this.name} からは作れません（${this.origin.pyName}() を使います）`, h.loc);
    if (this.kind === 'typevar' || this.kind === 'union') throw new PyError('TypeError', `${this.kind === 'typevar' ? 'typing.TypeVar' : 'types.UnionType'} は関数ではないので呼び出せません`, h.loc);
    // 特別な形（Any()・Optional[int]() など）と、組み込みの型に対応しない typing の型（Iterable() など。CPython の文面とは違う）
    throw new PyError('TypeError', `typing.${this.name} からはインスタンスを作れません`, h.loc);
  }
}

/** Union の引数：入れ子の Union を平らにし、同じ物を除く。1 つならその物（CPython と同じ） */
function union(args) {
  const flat = [];
  for (const x of args) {
    const parts = x instanceof PyTypeExpr && (x.kind === 'union' || (x.kind === 'special' && x.name === 'Union' && x.args)) ? x.args : [x];
    for (const p of parts) if (!flat.includes(p)) flat.push(p);
  }
  return flat;
}

/** 特別な形の添字 */
function special(name, keys, loc) {
  switch (name) {
    case 'Optional': {
      if (keys.length !== 1) throw new PyError('TypeError', 'Optional[] には型を 1 つ書きます', loc);
      const u = union([keys[0], null]);
      return u.length === 1 ? u[0] : new PyTypeExpr('special', 'Union', { args: u });
    }
    case 'Union': {
      const u = union(keys);
      return u.length === 1 ? u[0] : new PyTypeExpr('special', 'Union', { args: u });
    }
    case 'Annotated':
      if (keys.length < 2) throw new PyError('TypeError', 'Annotated[...] には型と付け足しの値の 2 つ以上を書きます', loc);
      return new PyTypeExpr('special', name, { args: keys });
    case 'Concatenate':
      // ParamSpec はないので、最後は ... だけ
      if (keys.at(-1) !== ELLIPSIS) throw new PyError('TypeError', 'Concatenate の最後の引数は ParamSpec か ... です', loc);
      return new PyTypeExpr('special', name, { args: keys });
    case 'Literal': case 'Final': case 'ClassVar': case 'Callable': case 'TypeGuard':
      return new PyTypeExpr('special', name, { args: keys });
    default:
      // Any は CPython 3.12 ではクラス（type 'Any' is not subscriptable）
      if (name === 'Any') throw new PyError('TypeError', '型 Any には [ ] で添字を付けられません', loc);
      throw new PyError('TypeError', `typing.${name} は型の引数を取りません`, loc);
  }
}

/** 型として | でつなげる物か（int | None・list[int] | None） */
export const isTypeLike = (v) => v === null || isBuiltinType(v) || isClass(v) || v instanceof PyTypeExpr;

/** a | b（型どうし）。どちらかが typing の型なら typing.Union、そうでなければ int | None の形（CPython と同じ） */
export function typeUnion(a, b) {
  const typingSide = [a, b].some(x => x instanceof PyTypeExpr && x.kind !== 'builtin' && x.kind !== 'union');
  const u = union([a, b]);
  if (u.length === 1) return u[0];
  return typingSide ? new PyTypeExpr('special', 'Union', { args: u }) : new PyTypeExpr('union', '|', { args: u });
}

/** 組み込みの型・Generic のクラスへの添字（list[int]・Generic[T]・Stack[int]）。扱わなければ undefined */
export function typeSubscript(obj, key, loc) {
  const keys = Array.isArray(key) && Object.isFrozen(key) ? [...key] : [key];
  if (isBuiltinType(obj)) {
    if (!SUBSCRIPTABLE_BUILTINS.has(obj.pyName)) throw new PyError('TypeError', `型 ${obj.pyName} には [ ] で添字を付けられません`, loc);
    return new PyTypeExpr('builtin', obj.pyName, { args: keys, origin: obj });
  }
  if (isClass(obj) && obj.mro.includes(GenericClass)) return new PyTypeExpr('generic', obj.name, { args: keys, origin: obj });
  return undefined;
}

/** TypedDict を基底にしたクラスを呼んだとき：辞書を作る（CPython と同じく、ただの dict） */
export function makeTypedDict(args, kwargs, loc) {
  if (args.length > 1) throw new PyError('TypeError', `TypedDict のクラスの位置引数は 1 つまでです（${args.length} 個渡されました）`, loc);
  const entries = args.length ? (isDict(args[0]) ? dictEntries(args[0]) : null) : [];
  if (entries === null) throw new PyError('TypeError', `TypedDict のクラスには辞書かキーワード引数を渡します（${typeName(args[0])} が渡されました）`, loc);
  return makeDict([...entries, ...Object.entries(kwargs)]);
}

const SPECIALS = ['Any', 'NoReturn', 'Never', 'Self', 'LiteralString', 'TypeAlias', 'Optional', 'Union', 'Literal', 'Final', 'ClassVar',
  'Annotated', 'TypeGuard', 'Concatenate'];
/** typing の型の名前 → 対応する組み込みの型の名前（呼んだときの案内に使う） */
const ALIASES = {
  List: 'list', Dict: 'dict', Set: 'set', FrozenSet: 'frozenset', Tuple: 'tuple', Type: 'type', DefaultDict: null, Deque: null, Counter: null,
  OrderedDict: null, ChainMap: null, Callable: null, Iterable: null, Iterator: null, Generator: null, Sequence: null, MutableSequence: null,
  Mapping: null, MutableMapping: null, Collection: null, Container: null, Hashable: null, Sized: null, Reversible: null, Awaitable: null,
  Coroutine: null, AsyncIterator: null, AsyncIterable: null, AsyncGenerator: null, AbstractSet: null, MutableSet: null,
};

const identity = (name) => def(name, (args) => args[0]);

/** builtins：組み込みの型（list など）を名前で引く */
export function makeTypingModule(builtins) {
  const m = {};
  for (const n of SPECIALS) m[n] = new PyTypeExpr('special', n);
  for (const [n, b] of Object.entries(ALIASES)) m[n] = n === 'Callable' ? new PyTypeExpr('special', 'Callable') : new PyTypeExpr('alias', n, { origin: b ? builtins[b] : null });
  Object.assign(m, {
    Generic: GenericClass,
    Protocol: ProtocolClass,
    TypedDict: TypedDictClass,
    NamedTuple: NamedTupleClass,
    TYPE_CHECKING: false,
    TypeVar: def('TypeVar', (args, _kw, ctx) => {
      if (!isStr(args[0])) throw new PyError('TypeError', 'TypeVar() の最初の引数には名前（文字列）を書きます', ctx.loc);
      return new PyTypeExpr('typevar', args[0]);
    }),
    NewType: def('NewType', (args, _kw, ctx) => {
      if (!isStr(args[0])) throw new PyError('TypeError', 'NewType() の最初の引数には名前（文字列）を書きます', ctx.loc);
      return new PyTypeExpr('newtype', args[0], { origin: args[1] ?? null });
    }),
    cast: def('cast', (args) => args[1]),
    overload: identity('overload'),
    final: identity('final'),
    runtime_checkable: identity('runtime_checkable'),
    no_type_check: identity('no_type_check'),
  });
  return m;
}

/**
 * from __future__ import …：どの名前も、何もしない。
 * annotations は、型注釈を評価しないので変わらない。ほかは Python 3 でもう決まりになっているもの（division・print_function など。台帳 XR-081）。
 * barry_as_FLUFL（!= を <> に変える冗談）は載せない
 */
const FEATURES = {
  nested_scopes: "(2, 1, 0, 'beta', 1), (2, 2, 0, 'alpha', 0), 16",
  generators: "(2, 2, 0, 'alpha', 1), (2, 3, 0, 'final', 0), 0",
  division: "(2, 2, 0, 'alpha', 2), (3, 0, 0, 'alpha', 0), 131072",
  absolute_import: "(2, 5, 0, 'alpha', 1), (3, 0, 0, 'alpha', 0), 262144",
  with_statement: "(2, 5, 0, 'alpha', 1), (2, 6, 0, 'alpha', 0), 524288",
  print_function: "(2, 6, 0, 'alpha', 2), (3, 0, 0, 'alpha', 0), 1048576",
  unicode_literals: "(2, 6, 0, 'alpha', 2), (3, 0, 0, 'alpha', 0), 2097152",
  generator_stop: "(3, 5, 0, 'beta', 1), (3, 7, 0, 'alpha', 0), 8388608",
  annotations: "(3, 7, 0, 'beta', 1), None, 16777216",
};
const feature = (args) => { const text = `_Feature(${args})`; return Object.freeze({ __type__: 'PySnapshot', pyTypeName: '_Feature', text, pyRepr() { return this.text; }, toString() { return this.text; } }); };
export const makeFutureModule = () => Object.fromEntries(Object.entries(FEATURES).map(([name, args]) => [name, feature(args)]));
