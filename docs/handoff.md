# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-05。台帳 XR-028：ジェネレーター（ADR-018）とサンプル 28 本目を push・公開した）

### 今の状態

- **台帳 XR-028（利用者「XR028を進めてください」）**：ADR-018 を書いてコミットした。`yield`・`yield from`・`next`・`send`・`close`。ジェネレーター関数は GoVisualizer の ADR-008 の流れとして記録（`src/engine/flows.js` の `PyRecorder`、`valueModel.flowOf`）。ジェネレーター式は**遅延評価だけ（流れにしない）**（利用者の判断）。`map`・`filter`・`zip`・`enumerate` も遅延（ADR-005 例 3・ADR-011 例 5 を変えた。追記あり）
  - 作った所と違う深さで進めるときは、記録の深さをずらす（`PyRecorder.shift`）。全サンプル・テストケースで、各イベントの呼び出しの深さとコールスタックの長さが合う（`tests/debugger.test.js`）
  - 「人」の停止点：流れが入り混じると共通コアの計算で抜けるので、`PyDebugger._getHumanIndices` が流れごとの列で計算して足す（ADR-018 例 2）
  - テストケース 9 本（`tests/cases/generators_*.py`・`error_generator_*.py`・`error_genexp_not_iterable.py`）。`line-state` は流れの切り替えと遅延の map の呼び出しの直前を確かめる時点にし、別の関数の中で進めるジェネレーター式の中は見ない
  - 写しの文書 6 つの印を ADR-018 に。README・マニュアル（日英）の表に `yield`。わざと壊す確認（mutation）に 4 通り
  - 確認：`npm test`（513 件）・`compare-tracking`（82 本同じ）・`coverage:check`・わざと壊す確認（mutation、68 通りすべて）は通った。`test:dom` は 26_comprehensions の式の評価のビューだけが変わった（`sum(n * n for n in …)` で式全体が「これから評価」になる。遅延にしたための意図どおりの変化）
- **台帳**：画面の 3 つ（メモリのビューで Python の止まっている流れの箱が出ない・見出しが「コルーチン」・途中まで使ったジェネレーターが「リーク」）を **XR-031** として足し、XR-028 を済みにした（agentic-coding-notes でコミット）
- **push 済み**（利用者「pushしてください」）：PyVisualizer `1ad7df0`（CI 47510885793 成功）、agentic-coding-notes `1789f59`。**公開した**（利用者「公開してください」。run 47515924881 成功。公開された app.bundle.js に新しいコード（GeneratorExit）が入っていることを確かめた）。この引継ぎの更新（文書だけ）は push していない（HAR-008）

- **サンプル `samples/28_generators.py`（利用者「ジェネレーターのサンプルを足してください」）**：`count_down`・`evens` と `next`・`for`・`sum(ジェネレーター式)`。`samples.json` の「Scope / Python」の内包表記の次に「Generators (yield)」。README・マニュアル（日英）の数（28）と一覧、CLAUDE.md の数を直した。`npm test`（518 件）・`coverage:check`・`test:dom`（既存の 27 本・1,917 件は同じ。新しいサンプルは比べる相手なし）は通った。利用者「pushして公開してください」で push（`55bd126`、CI 47516790449 成功）・公開（run 47516913888 成功。公開版の app.bundle.js に 28_generators があることを確かめた）した。この引継ぎの更新（文書だけ）は push していない（HAR-008）

### 次のセッションの最初にやること

1. 決まった次の作業はない。利用者に聞く（候補：XR-031 の画面は JSVisualizer-multilang のセッションで）。push・公開はそのたびに確認を取る（ADR-018 とサンプル 28 本目まで公開済み）
2. 画面の XR-031 は JSVisualizer-multilang のセッションで直す。直ったら CI のタグを上げて test:dom

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
