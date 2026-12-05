# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-05。台帳 XR-026：PyRecorder を共通コアの FlowRecorder の派生にした。push 済み）

### 今の状態

- **台帳 XR-026**（利用者「XR-026 FlowRecorder を使う形に」）：`src/engine/flows.js` の `PyRecorder` を共通コアの `FlowRecorder`（JSInterpreter `feature/interp-core` 939d706・タグ `multilang-core-2026.12.05`、push 済み、ADR-020）の派生にし、流れの部分の写しを消した。残したのは記録の深さのずらし（`shift`・`enter()`）だけ
  - `compare-traces --save`／`--check` で、移す前と後のトレース・出力・エラーが 170 件すべて同じ（同一性の形まで）。`npm test` 518 件通過
  - CI の `INTERP_CORE_REF` を `multilang-core-2026.12.05` に上げた（CLAUDE.md の「いまの最新は」とリポジトリ構成の flows.js の行も。`tests/harness.test.js` 通過）
  - 書き込みの追跡のあり・なし（`compare-tracking`）も 85 本で同じ。`test:dom` は 28 本・1988 件すべて変更前と同じ。`coverage:check` 通過（古い登録が 1 件：`parse.js` のデコレーターの行。今回と関係なく、失敗ではない。外すかは未定）
  - コミット：PyVisualizer `eb012e3`。台帳 XR-026 を済みに（agentic-coding-notes `c216744`）
- 前のセッションの `28_generators` の 4 件目の確認は済み（`5e2c3da`、push していない。HAR-008）
- **push 済み**（利用者「両方 push してください」）：PyVisualizer `5575683` まで（CI 47533230917 成功）・agentic-coding-notes `c216744`。公開はしていない（画面は変わらない）。この引継ぎの更新（文書だけ）は push していない（HAR-008）

### 次のセッションの最初にやること

1. 決まった次の作業はない。利用者に聞く。push・公開はそのたびに確認を取る

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
