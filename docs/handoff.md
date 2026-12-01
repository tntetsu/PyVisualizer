# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-017：id() の番号を実行ごとに数え直すようにした）

### 今の状態

- 台帳 XR-017（GoVisualizer のセッションが見つけた）：`id()` の番号の表を、モジュールの変数から実行の状態 `rt` に移した（`src/engine/builtins.js` の `objectId`）。同じプロセスで実行し直しても、同じプログラムは同じ数になる。テストは `tests/value-model.test.js` に 1 件（直す前に失敗を確認）
- 確認：`npm test`（464 件）・`coverage:check`・`test:dom`（27 本・1917 件すべて変わらない）は通った。わざと壊す確認（mutation）も 48 通りすべて通った
- 台帳 XR-017 を「済み」にした（agentic-coding-notes に名指しでコミット。push は確認待ち）
- 前のセッションの分（XR-013・XR-014・HAR-007〜009）は [handoff-history.md](handoff-history.md) の先頭
- push：PyVisualizer は `82fa285` まで push 済み。それより後のコミット（引継ぎの文書と、この修正）は push していない（利用者の確認待ち）

### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - 台帳 XR-016（共通コアの Recorder のメモリ。直す先は JSInterpreter の作業ブランチで、そのリポジトリのセッションで）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから。`id()` の修正は公開版にはまだ出ていない
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
