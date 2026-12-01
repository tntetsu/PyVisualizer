/**
 * precedence.test.js — 演算子の優先順位と結合の向きを、CPython と大量の式で比べる（JavaVisualizer・CppVisualizer の同名のテストの Python 版）
 *
 * Lezer の文法の式の木は当てにならないことがある（@lezer/cpp で *p = *q が *(p = *q) と読まれた。CppVisualizer）。
 * @lezer/python（と parse.js の変換）・評価器が同じ誤りをしていないことを、次の方法で確かめる：
 * 1. 乱数で式の木を作り、Python の優先順位の表で「要るかっこだけ」を付けて文字列にする（かっこの少ない、紛らわしい式になる）
 * 2. その式を print する Python のプログラムを、CPython とこちらで実行し、出力を比べる
 * 優先順位や結合の向きを誤って読むと、計算結果か、例外の種類が変わる。表そのものが誤っていると、CPython が構文エラーになる（それも検出する）。
 *
 * Python で紛らわしいもの：`**` は右結合で、左の単項の `-` より強く、右の単項の `-` より弱い（-a ** 2 は -(a ** 2)、a ** -b は a ** (-b)）。
 * 比較は連鎖する（a < b == c は a < b and b == c）。`not` は比較より弱い。`and`・`or` は真偽値ではなく値を返す。
 * `x if c else y` はいちばん弱く、右に入れ子にできる。`:=` は左から順に評価して変数を書き換える（評価の順序も比べる）。
 * 大きくなりすぎないよう、`**` の右とシフトの右は小さい数だけにし、文ごとに変数を元の値に戻す。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { runPython } from '../src/engine/py-debugger.js';
import { joinConsoleLines } from 'js-interpreter/core';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const rand = rng(20261130);
const pick = (xs) => xs[Math.floor(rand() * xs.length)];

// Python の優先順位（大きいほど強く結び付く。言語リファレンス 6.17 節）
const BIN = {
  '|': 7, '^': 8, '&': 9, '<<': 10, '>>': 10, '+': 11, '-': 11, '*': 12, '/': 12, '//': 12, '%': 12,
};
const NAMED = 0, COND = 1, OR = 2, AND = 3, NOT = 4, COMPARE = 5, UNARY = 13, POW = 14, ATOM = 16;
const COMPARE_OPS = ['<', '<=', '>', '>=', '==', '!=', 'in', 'not in'];

/** 子 c を、強さ need の場所に置くときの文字列（足りなければかっこを付ける） */
const wrap = (c, need) => (c.prec < need ? `(${c.s})` : c.s);

const INT_VARS = ['a', 'b', 'c', 'd', 'e'];
const BOOL_VARS = ['p', 'q'];
const smallInt = () => ({ s: String(Math.floor(rand() * 4)), prec: ATOM });

/** 数の式。{ s: 文字列, prec: いちばん外の演算子の強さ } */
function numExpr(depth) {
  const r = rand();
  if (depth <= 0 || r < 0.15) {
    return rand() < 0.7 ? { s: pick(INT_VARS), prec: ATOM } : { s: String(Math.floor(rand() * 9) + 1), prec: ATOM };
  }
  if (r < 0.27) {
    const op = pick(['-', '~', '+']);
    const x = numExpr(depth - 1);
    return { s: `${op} ${wrap(x, UNARY)}`, prec: UNARY };   // 「- -a」と空白を入れる（読みやすさのため。Python では --a も同じ）
  }
  if (r < 0.36) {
    // ** の左は原子（かっこ）、右は単項の式まで（右結合）。大きくなりすぎないよう、右は小さい数（と、その単項の - ・入れ子の **）
    const x = numExpr(depth - 1);
    const y = rand() < 0.2 ? { s: `${smallInt().s} ** ${smallInt().s}`, prec: POW } : rand() < 0.3 ? { s: `-${smallInt().s}`, prec: UNARY } : smallInt();
    return { s: `${wrap(x, POW + 1)} ** ${wrap(y, UNARY)}`, prec: POW };
  }
  if (r < 0.43) {
    // 条件の式：真の値と条件は or まで、偽の値は条件の式まで（右に入れ子）
    const x = numExpr(depth - 1), t = boolExpr(depth - 1), y = numExpr(depth - 1);
    return { s: `${wrap(x, OR)} if ${wrap(t, OR)} else ${wrap(y, COND)}`, prec: COND };
  }
  if (r < 0.47) {
    // := は、かっこの中で使う（左から順に評価して変数を書き換える）
    const x = numExpr(depth - 1);
    return { s: `(${pick(INT_VARS)} := ${wrap(x, COND)})`, prec: ATOM };
  }
  const op = pick(['*', '/', '//', '%', '+', '-', '<<', '>>', '&', '^', '|', '+', '-', '*']);
  const p = BIN[op];
  const x = numExpr(depth - 1);
  const y = op === '<<' || op === '>>' ? smallInt() : numExpr(depth - 1);   // シフトの幅は小さい数だけ
  return { s: `${wrap(x, p)} ${op} ${wrap(y, p + 1)}`, prec: p };
}

/** 真偽値（と、and・or が返す値）の式 */
function boolExpr(depth) {
  const r = rand();
  if (depth <= 0 || r < 0.12) return { s: pick(BOOL_VARS), prec: ATOM };
  if (r < 0.22) { const x = boolExpr(depth - 1); return { s: `not ${wrap(x, NOT)}`, prec: NOT }; }
  if (r < 0.55) {
    // 比較の連鎖（2〜3 項）。項は | まで。in・not in の右は一覧（L）
    const n = rand() < 0.35 ? 3 : 2;
    let s = wrap(numExpr(depth - 1), COMPARE + 1);
    for (let i = 1; i < n; i++) {
      const op = pick(COMPARE_OPS);
      s += ` ${op} ${op.endsWith('in') ? 'L' : wrap(numExpr(depth - 1), COMPARE + 1)}`;
    }
    return { s, prec: COMPARE };
  }
  if (r < 0.62) {
    const x = boolExpr(depth - 1), t = boolExpr(depth - 1), y = boolExpr(depth - 1);
    return { s: `${wrap(x, OR)} if ${wrap(t, OR)} else ${wrap(y, COND)}`, prec: COND };
  }
  // and・or（値を返す。項に数の式も混ぜる）
  const op = pick(['and', 'or']);
  const p = op === 'and' ? AND : OR;
  const term = () => (rand() < 0.3 ? numExpr(depth - 1) : boolExpr(depth - 1));
  const x = term(), y = term();
  return { s: `${wrap(x, p)} ${op} ${wrap(y, p + 1)}`, prec: p };
}

/** 代入の文（連続代入・複合代入・タプルの入れ替え） */
function assignStmt() {
  const v = pick(INT_VARS), w = pick(INT_VARS.filter(x => x !== v));
  const x = numExpr(2);
  switch (Math.floor(rand() * 3)) {
    case 0: return `${v} = ${w} = ${x.s}`;
    case 1: return `${v} ${pick(['+=', '-=', '*=', '//=', '%=', '^=', '|=', '&='])} ${x.s}`;
    default: return `${v}, ${w} = ${w} ${pick(['+', '-', '*'])} ${v}, ${x.s}`;
  }
}

const N_NUM = 600, N_BOOL = 400, N_ASSIGN = 150;
const stmts = [
  ...Array.from({ length: N_NUM }, () => `print(${numExpr(4).s})`),
  ...Array.from({ length: N_BOOL }, () => `print(${boolExpr(4).s})`),
  ...Array.from({ length: N_ASSIGN }, () => `${assignStmt()}\n    print(a, b, c, d, e)`),
];

// 例外（0 での割り算・float と & など）は、種類を表示する。文ごとに変数を元の値に戻す（:= と代入が書き換えるので）
const RESET = 'a, b, c, d, e = 7, -3, 12, 5, -8';
const src = `p, q = True, False
L = [1, 2, 3, -3, 7, 12]
${stmts.map(s => `${RESET}
try:
    ${s}
except Exception as ex:
    print('EX', type(ex).__name__)`).join('\n')}
`;

test(`演算子の優先順位と結合の向き：乱数で作った ${stmts.length} 個の式・文の結果が CPython と一致する`, () => {
  let real;
  try {
    real = execFileSync('python3', ['-I', '-'], { encoding: 'utf8', input: src, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    assert.fail(`CPython でエラー（優先順位の表の誤り）：${e.stderr ?? e.message}`);
  }
  const { consoleLogs } = runPython(src, { maxSteps: 2_000_000 });
  const r = real.trimEnd().split('\n'), o = joinConsoleLines(consoleLogs).map(l => l.text);
  for (let i = 0; i < r.length; i++) {
    if (r[i] !== o[i]) assert.fail(`${i + 1} 個目の文で違う：${stmts[i] ?? ''}\n  CPython: ${r[i]}\n  こちら: ${o[i]}`);
  }
  assert.equal(o.length, r.length);
});
