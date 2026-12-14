/**
 * lib/operator.js — operator（演算子の関数と itemgetter・attrgetter・methodcaller。ADR-045）
 *
 * 演算子の関数は、評価器の演算（binop・compare・unaryOp）をそのまま使う（自作のクラスの特殊メソッドも同じく呼ぶ）。
 * itemgetter・attrgetter・methodcaller は「呼べる物」（pyCallG を持つ値。functools の partial と同じ形。ADR-022）。
 */
import { PyError, makeTuple, repr, truthy, isStr, isInt, isBool, isList, isTuple, typeName, normInt, num, snapshotOf, contains, pyEq, iterate } from '../values.js';
import { binop, compare, unaryOp, getItem } from '../interpreter.js';
import { BUILTINS, getAttr } from '../builtins.js';

const def = (name, fn) => { fn.pyName = name; return fn; };

/** 引数の数（CPython の operator の文面） */
function arity(name, args, n, loc) {
  if (args.length !== n) throw new PyError('TypeError', `${name} の引数は ${n} 個です（${args.length} 個渡されました）`, loc);
}
const op2 = (name, f) => def(name, (args, _k, ctx) => { arity(name, args, 2, ctx.loc); return f(args[0], args[1], ctx.loc); });
const op1 = (name, f) => def(name, (args, _k, ctx) => { arity(name, args, 1, ctx.loc); return f(args[0], ctx.loc); });

class Getter {
  constructor(kind, items, kwargs = {}) { this.kind = kind; this.items = items; this.kwargs = kwargs; }
  get pyTypeName() { return `operator.${this.kind}`; }
  pyRepr() {
    const parts = [...this.items.map(a => repr(a)), ...Object.entries(this.kwargs).map(([k, v]) => `${k}=${repr(v)}`)];
    return `operator.${this.kind}(${parts.join(', ')})`;
  }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf(this.pyTypeName, this.pyRepr()); }
  * pyCallG(args, kwargs, h) {
    if (args.length !== 1 || Object.keys(kwargs).length) {
      throw new PyError('TypeError', `${this.kind} の引数は 1 個です（${args.length} 個渡されました）`, h.loc);
    }
    const obj = args[0];
    if (this.kind === 'methodcaller') {
      return yield h.call(getAttr(obj, this.items[0], h.loc), this.items.slice(1), this.kwargs);
    }
    const one = (it) => (this.kind === 'itemgetter' ? getItem(obj, it, h.loc)
      : it.split('.').reduce((o, name) => getAttr(o, name, h.loc), obj));   // attrgetter('a.b') は obj.a.b
    return this.items.length === 1 ? one(this.items[0]) : makeTuple(this.items.map(one));
  }
}

export function makeOperatorModule() {
  return {
    itemgetter: def('itemgetter', (args, _k, ctx) => {
      if (!args.length) throw new PyError('TypeError', 'itemgetter の引数は 1 個です（0 個渡されました）', ctx.loc);
      return new Getter('itemgetter', args);
    }),
    attrgetter: def('attrgetter', (args, _k, ctx) => {
      if (!args.length) throw new PyError('TypeError', 'attrgetter の引数は 1 個です（0 個渡されました）', ctx.loc);
      if (!args.every(isStr)) throw new PyError('TypeError', 'attrgetter の属性の名前は文字列にします', ctx.loc);
      return new Getter('attrgetter', args);
    }),
    methodcaller: def('methodcaller', (args, kwargs, ctx) => {
      if (!args.length) throw new PyError('TypeError', 'methodcaller には、少なくともメソッドの名前を渡します', ctx.loc);
      if (!isStr(args[0])) throw new PyError('TypeError', 'methodcaller のメソッドの名前は文字列にします', ctx.loc);
      return new Getter('methodcaller', args, kwargs);
    }),
    add: op2('add', (a, b, loc) => binop('+', a, b, loc)),
    sub: op2('sub', (a, b, loc) => binop('-', a, b, loc)),
    mul: op2('mul', (a, b, loc) => binop('*', a, b, loc)),
    truediv: op2('truediv', (a, b, loc) => binop('/', a, b, loc)),
    floordiv: op2('floordiv', (a, b, loc) => binop('//', a, b, loc)),
    mod: op2('mod', (a, b, loc) => binop('%', a, b, loc)),
    pow: op2('pow', (a, b, loc) => binop('**', a, b, loc)),
    and_: op2('and_', (a, b, loc) => binop('&', a, b, loc)),
    or_: op2('or_', (a, b, loc) => binop('|', a, b, loc)),
    xor: op2('xor', (a, b, loc) => binop('^', a, b, loc)),
    lshift: op2('lshift', (a, b, loc) => binop('<<', a, b, loc)),
    rshift: op2('rshift', (a, b, loc) => binop('>>', a, b, loc)),
    concat: op2('concat', (a, b, loc) => {
      if (!(isStr(a) || isList(a) || isTuple(a))) throw new PyError('TypeError', `${typeName(a)} はつなげられません（concat は列に使います）`, loc);
      return binop('+', a, b, loc);
    }),
    eq: op2('eq', (a, b, loc) => compare('==', a, b, loc)),
    ne: op2('ne', (a, b, loc) => compare('!=', a, b, loc)),
    lt: op2('lt', (a, b, loc) => compare('<', a, b, loc)),
    le: op2('le', (a, b, loc) => compare('<=', a, b, loc)),
    gt: op2('gt', (a, b, loc) => compare('>', a, b, loc)),
    ge: op2('ge', (a, b, loc) => compare('>=', a, b, loc)),
    is_: op2('is_', (a, b, loc) => compare('is', a, b, loc)),
    is_not: op2('is_not', (a, b, loc) => compare('is not', a, b, loc)),
    contains: op2('contains', (a, b, loc) => contains(a, b, loc)),
    getitem: op2('getitem', (a, b, loc) => getItem(a, b, loc)),
    countOf: op2('countOf', (a, b, loc) => [...iterate(a, loc)].filter(v => v === b || pyEq(v, b)).length),
    indexOf: op2('indexOf', (a, b, loc) => {
      const i = [...iterate(a, loc)].findIndex(v => v === b || pyEq(v, b));
      if (i < 0) throw new PyError('ValueError', '列の中に値が見つかりません', loc);
      return i;
    }),
    neg: op1('neg', (a, loc) => unaryOp('-', a, loc)),
    pos: op1('pos', (a, loc) => unaryOp('+', a, loc)),
    invert: op1('invert', (a, loc) => unaryOp('~', a, loc)),
    inv: op1('inv', (a, loc) => unaryOp('~', a, loc)),
    not_: op1('not_', (a) => !truthy(a)),
    truth: op1('truth', (a) => truthy(a)),
    abs: op1('abs', (a, loc) => BUILTINS.abs([a], {}, { loc })),
    index: op1('index', (a, loc) => {
      if (!(isInt(a) || isBool(a))) throw new PyError('TypeError', `index には整数を渡します（${typeName(a)} が渡されました）`, loc);
      return isBool(a) ? normInt(num(a)) : a;
    }),
  };
}
