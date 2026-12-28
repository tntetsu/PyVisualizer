/**
 * lib/sys.js — sys（ADR-044）
 *
 * 標準入力（stdin）は input() と同じ入力の行を共有して読む（input() と同じく、読んだ行を出力に書く。ADR-007）。
 * 最後の行に改行がなければ、CPython と同じく readline() は改行なしで返す。
 * 標準出力（stdout）は print と同じ出力に、標準エラー（stderr）は出力に level 'warn' で書く。
 * setrecursionlimit() は、この実行の呼び出しの深さの上限を変える（既定は CPython と同じ 1000。ADR-015）。
 */
import { PyError, PyIterator, isStr, isInt, isBool, typeName, normInt, iterate } from '../values.js';
import { PyClass, ObjectClass, EXCEPTIONS, MODULE_EXCEPTIONS, makeInstance, isInstance } from '../objects.js';
import { signAll } from '../signatures.js';
import { exitProgram } from '../builtins.js';

const def = (name, fn) => { fn.pyName = name; return fn; };

/** sys.stdin・sys.stdout・sys.stderr のクラス（CPython の _io.TextIOWrapper） */
export const TextIOClass = new PyClass('TextIOWrapper', [ObjectClass], {}, { builtin: true });
TextIOClass.moduleName = '_io';
TextIOClass.qualifiedName = true;   // エラーの文面は _io.TextIOWrapper（ADR-047）

/** 読む・書くの向きが違う操作（CPython の io.UnsupportedOperation。OSError と ValueError の両方の派生） */
const UnsupportedOperation = new PyClass('UnsupportedOperation', [EXCEPTIONS.OSError, EXCEPTIONS.ValueError], {}, { builtin: true });
UnsupportedOperation.moduleName = 'io';
MODULE_EXCEPTIONS.UnsupportedOperation = UnsupportedOperation;

const streamName = (self) => self.attrs.name;
function needMode(self, mode, loc) {
  const reading = streamName(self) === '<stdin>';
  if (reading === (mode === 'r')) return;
  if (reading) throw new PyError('UnsupportedOperation', '標準入力には書けません', loc);
  throw new PyError('UnsupportedOperation', streamName(self) === '<stdout>' ? '標準出力からは読めません' : '標準エラーからは読めません', loc);
}

/** 入力の次の 1 行（改行つき。最後の行に改行がなければ改行なし）。終わりなら ''。読んだ行は出力に書く */
function readLine(rt) {
  const lines = rt.stdin ?? [];
  rt.stdinPos = rt.stdinPos ?? 0;
  if (rt.stdinPos >= lines.length) return '';
  const last = rt.stdinPos === lines.length - 1;
  const line = lines[rt.stdinPos++] + (last && rt.stdinNoFinalNewline ? '' : '\n');
  rt.recorder?.write(line.endsWith('\n') ? line : `${line}\n`);
  return line;
}

function sizeArg(args, what, loc) {
  if (!args.length || (args[0] === null && what === 'read')) return -1;   // read(None) は全部（readline(None) は TypeError。CPython と同じ）
  const n = args[0];
  if (!(isInt(n) || isBool(n))) throw new PyError('TypeError', `${what} には整数を渡します（${typeName(n)} が渡されました）`, loc);
  return Number(n);
}

function write(self, s, rt, loc) {
  needMode(self, 'w', loc);
  if (!isStr(s)) throw new PyError('TypeError', `write() の引数には文字列を渡します（${typeName(s)} が渡されました）`, loc);
  if (streamName(self) === '<stderr>') rt.recorder?.write(s, 'warn');
  else rt.recorder?.write(s);
  return s.length;
}

Object.assign(TextIOClass.attrs, {
  __repr__: def('__repr__', ([self]) => `<_io.TextIOWrapper name='${streamName(self)}' mode='${streamName(self) === '<stdin>' ? 'r' : 'w'}' encoding='utf-8'>`),
  readline: def('readline', ([self, ...args], _k, ctx) => {
    needMode(self, 'r', ctx.loc);
    const n = sizeArg(args, 'readline', ctx.loc);
    if (n === 0) return '';
    if (n > 0) throw new PyError('NotImplemented', 'readline() の文字数の指定はまだ対応していません', ctx.loc);
    return readLine(ctx.rt);
  }),
  read: def('read', ([self, ...args], _k, ctx) => {
    needMode(self, 'r', ctx.loc);
    const n = sizeArg(args, 'read', ctx.loc);
    if (n === 0) return '';
    if (n > 0) throw new PyError('NotImplemented', 'read() の文字数の指定はまだ対応していません', ctx.loc);
    let s = '', line;
    while ((line = readLine(ctx.rt)) !== '') s += line;
    return s;
  }),
  readlines: def('readlines', ([self], _k, ctx) => {
    needMode(self, 'r', ctx.loc);
    const out = [];
    let line;
    while ((line = readLine(ctx.rt)) !== '') out.push(line);
    return out;
  }),
  // for line in sys.stdin：残りの行を 1 行ずつ読む（読んだときに出力に書く）
  __iter__: def('__iter__', ([self], _k, ctx) => {
    needMode(self, 'r', ctx.loc);
    const rt = ctx.rt;
    return new PyIterator('TextIOWrapper', [], (function* () {
      let line;
      while ((line = readLine(rt)) !== '') yield line;
    })());
  }),
  write: def('write', ([self, s], _k, ctx) => write(self, s, ctx.rt, ctx.loc)),
  writelines: def('writelines', ([self, lines], _k, ctx) => {
    for (const s of iterate(lines, ctx.loc)) write(self, s, ctx.rt, ctx.loc);
    return null;
  }),
  flush: def('flush', () => null),
  isatty: def('isatty', () => false),
});

signAll(TextIOClass.attrs, 'TextIOWrapper', true);   // 引数の決まり（ADR-049）

function stream(name) {
  const s = makeInstance(TextIOClass);
  s.attrs = { name };
  return s;
}

/** 実行ごとに作る（stdin などは実行ごとのもの） */
export function makeSysModule() {
  return {
    stdin: stream('<stdin>'),
    stdout: stream('<stdout>'),
    stderr: stream('<stderr>'),
    argv: ['main.py'],
    maxsize: normInt(2n ** 63n - 1n),
    exit: def('exit', (args, _k, ctx) => exitProgram(args, ctx)),
    getrecursionlimit: def('getrecursionlimit', (_a, _k, ctx) => ctx.rt.recursionLimit ?? 1000),
    setrecursionlimit: def('setrecursionlimit', ([n], _k, ctx) => {
      if (!(isInt(n) || isBool(n))) throw new PyError('TypeError', `setrecursionlimit には整数を渡します（${typeName(n)} が渡されました）`, ctx.loc);
      const v = Number(n);
      if (v < 1) throw new PyError('ValueError', '呼び出しの深さの上限は 1 以上にします', ctx.loc);
      if (v <= (ctx.callDepth ?? 0) + 1) throw new PyError('RecursionError', `呼び出しの深さの上限を ${v} にはできません（今の深さが ${(ctx.callDepth ?? 0) + 1} です）`, ctx.loc);
      ctx.rt.recursionLimit = v;
      return null;
    }),
  };
}

export const isTextIO = (v) => isInstance(v) && v.cls === TextIOClass;
