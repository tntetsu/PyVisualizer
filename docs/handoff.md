# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-05。台帳 XR-026：PyRecorder を共通コアの FlowRecorder の派生にした。コミット前の確認の最中）

### 今の状態

- **台帳 XR-026**（利用者「XR-026 FlowRecorder を使う形に」）：`src/engine/flows.js` の `PyRecorder` を共通コアの `FlowRecorder`（JSInterpreter `feature/interp-core` 939d706・タグ `multilang-core-2026.12.05`、push 済み、ADR-020）の派生にし、流れの部分の写しを消した。残したのは記録の深さのずらし（`shift`・`enter()`）だけ
  - `compare-traces --save`／`--check` で、移す前と後のトレース・出力・エラーが 170 件すべて同じ（同一性の形まで）。`npm test` 518 件通過
  - CI の `INTERP_CORE_REF` を `multilang-core-2026.12.05` に上げた（CLAUDE.md の「いまの最新は」とリポジトリ構成の flows.js の行も。`tests/harness.test.js` 通過）
  - **コミットしていない**：`src/engine/flows.js`・`.github/workflows/deploy.yml`・`CLAUDE.md`・この引継ぎ。`coverage:check`・`test:dom`・`compare-tracking` を同時に流している最中（出力は作業用フォルダーの cov.txt・dom.txt・trk.txt）
- 前のセッションの `28_generators` の 4 件目の確認は済み（`5e2c3da`、push していない。HAR-008）
- push・公開：この作業ではまだ何もしていない

### 次のセッションの最初にやること

1. 3 つの確認が通ったら（`test:dom` は違いなしのはず）、上の 3 ファイルをコミットする（名指しで `git add`）。途中で止まっていたら流し直す
2. 台帳 XR-026 を `status: done` にし、済みの行を書く（agentic-coding-notes。PyVisualizer のコミットを書く。`node cross-repo/index.mjs` で一覧を作り直す）
3. push（`5e2c3da` も一緒に出る）は利用者に確認を取ってから。公開は画面が変わらないので要らないはず（聞く）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
