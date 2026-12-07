# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-07。台帳 XR-034 の写し：わざと壊す確認（mutation）を、ふだんは変わった通りだけ流す。HAR-015。コミット前）

### 今の状態

- **台帳 XR-034 の写し**（利用者の依頼。正は CppVisualizer の HAR-036、コミット 3b308c5）：HAR-015 として写した。コミットしていない
  - `scripts/mutation-check.mjs`：通りごとの印（`mutationKey`・`touches`・`selectStale`・`readMutationStamp`・`writeMutationStamp`・`isDoc`）。既定は変わった通りだけ、`--all` で全部（`fullAt`）、`--status [ファイル…]`。選び方を壊す 6 通りを足して 74 通り
  - `.claude/hooks/commit-gate.py`（`MUTATION_PATHS` をやめ `mutation_status(files)`）・`scripts/harness-stamp.mjs`（`mutation` を外した）・`.claude/hooks/handoff-show.py`（全部を流してから 1 日以上で知らせる）
  - `tests/harness.test.js`：HAR-015 のテスト 4 つと commit-gate のテストの直し。33 件通過。文書のテストも通過
  - 記録：`docs/harness/HAR-015-mutation-changed-only.md`、`docs/harness/README.md`（表・道具・先頭の印「反映済み: Cpp-HAR-036」）、CLAUDE.md（コマンド・コミットの前の確認）
- 重い確認は済み（利用者の合図のあとで流した）：`npm run mutation:check -- --all` は **74 通りすべてを見つけた（4 つ並べて 354 秒）**、印に `fullAt`。続けて引数なしで流すと「変わった通りはない」。`npm run coverage:check` 通過（39 秒。古い登録 1 件は前からの `parse.js` のデコレーターの行）。test:dom は要らない（画面に出るものを変えていない）
- 台帳（agentic-coding-notes）の XR-034 には書かない（すべての写しの後に CppVisualizer のセッションでまとめて書く）
- **push していないコミット**：`eea16be`（docs: 引継ぎに XR-026 の push と CI の結果を書く。文書だけ。HAR-008 で溜めていた）。この作業のコミットと一緒に出ていく

### 次のセッションの最初にやること

1. コミット（利用者の確認待ち）。報告に「HAR-015・コミット・--all の 74 通り・354 秒」を書く
2. push はそのたびに確認を取る（`eea16be` も一緒に出る）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check -- --all・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
