# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-07。台帳 XR-035・XR-036 の写し：HAR-016・HAR-017。重い確認は済み。コミットの確認待ち）

### 今の状態

- **台帳 XR-036 の写し**（利用者の依頼。正は CppVisualizer の HAR-038 の追記、aae21af）：HAR-016。画面の作業ブランチ（JSVisualizer の a88ca48）から手元のビルドが落ちていた（確かめた）
  - `scripts/build.mjs`：`engineStub(dir)`（画面のソースが `interpreter.bundle.js` から import する名前を集める。入れ子・`as`）。`node scripts/build.mjs` は通る
  - `scripts/capture-dom.mjs`：比べる相手をその `build.mjs` でビルドできないときだけ、今の `build.mjs` を写してビルドし直し、表示する
- **台帳 XR-035 の写し**（正は CppVisualizer の HAR-037、8bf254a）：HAR-017。`scripts/mutation-check.mjs` に `spawnGroup`・`killGroup`・`staleMutationDirs`、作業ツリーの名前を `pyv-mutation-<pid>-…` に。写す前の `/tmp/pyv-mutation-*`・`git worktree list` の残りはなし
- `tests/harness.test.js` に 3 つ（36 件通過）、わざと壊す確認に 4 通り（計 78 通り）。`npm test` 525 件通過、文書のテストも通過
- 記録：`docs/harness/HAR-016-…`・`HAR-017-…`、`docs/harness/README.md`（表・先頭の印「反映済み: Cpp-HAR-038」・78 通り）
- **コミットしていない**（利用者の確認待ち。変更は scripts/build.mjs・capture-dom.mjs・mutation-check.mjs、tests/harness.test.js、docs/harness/ の README と HAR-016・017、handoff.md・handoff-history.md（前の「0. 最新」を移した））。push・公開はしていない。台帳の XR-035・XR-036 には書かない（CppVisualizer のセッションがまとめて書く）

### 次のセッションの最初にやること

1. 重い確認は済み（2026-12-07、利用者の合図のあと 3 つ同時）：`coverage:check` 通過（古い登録 1 件は前からの parse.js のデコレーターの行）。`test:dom` は「比べる相手の scripts/build.mjs ではビルドできないので、今の scripts/build.mjs でビルドします」と出て 28 本・1988 件すべて同じ。`mutation:check`（引数なし）は変わった 35 通り（78 通りのうち）をすべて見つけた。流した後の `/tmp/pyv-mutation-*`・`git worktree list` に残りなし
2. コミットは利用者の確認を取ってから。push はそのたびに確認
3. 報告に書く：HAR の番号・コミット・流したわざと壊す確認の通りの数・test:dom の結果・/tmp の残り

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）

