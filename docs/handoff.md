# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-05。台帳 XR-031：画面でジェネレーターを見せた。CI のタグを上げて公開した）

### 今の状態

- **台帳 XR-031（JSVisualizer-multilang のセッションで直した）**：メモリのビューで、`yield` で止まっているジェネレーターの箱（「ジェネレーター count_up（8 行目の yield で止まっている）」と変数のマス）と、`g` からその箱への矢印が出る。終わったときに止まったままのジェネレーターに「リーク」と書かない
  - 言語プロファイルに `generatorFlows: { word: ジェネレーター, leak: false }`（`src/lang/python.js`、`892073f`）。流れの種類は Go の iter.Pull も `generator` で区別できないので、言語で選ぶ（省くと Go の表示のまま）
  - 画面：JSVisualizer `feature/multilang` `14106a4`、タグ `multilang-2026.12.05.2`（push 済み）。CppVisualizer の `check-siblings --all` で、変わったのは Python の `28_generators` の 4 件だけ（Java・JS は同じ。GoVisualizer の `test:dom` も同じ）。ADR-018 に追記（`7dab924`）
  - CI の `VISUALIZER_REF` を `multilang-2026.12.05.2` に上げた（CLAUDE.md も。`29e94b2`）。`test:dom --base-visualizer multilang-2026.12.05` で変わったのは `28_generators` の 4 件だけ（メモリのビューの矢印 2 件・終わりのリークの印 1 件は読んで意図どおり。残り 1 件は出力に中身が出ず読んでいない）
  - 台帳：XR-031 を済みに（agentic-coding-notes `4fd9e13`・`b768fcd`。一覧は `node cross-repo/index.mjs` で作り直す）
- **push・公開済み**（利用者の依頼のたびに）：PyVisualizer `29e94b2`（CI 47525126331 成功）。公開（run 47525266392 成功。公開版の app.bundle.js に `generatorFlows` があることを確かめた）。この引継ぎの更新（文書だけ）は push していない（HAR-008）

### 次のセッションの最初にやること

1. 決まった次の作業はない。利用者に聞く。push・公開はそのたびに確認を取る（XR-031 の画面まで公開済み）
2. `test:dom` で読めなかった `28_generators` の残りの 1 件を、気になれば `node scripts/capture-dom.mjs --base-visualizer multilang-2026.12.05 --only 28_generators` で読む

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
