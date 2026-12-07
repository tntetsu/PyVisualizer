# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-07。台帳 XR-040：ジェネレーターの「人」の停止点の抜け 2 つと yield from の外側の流れの行。コミットしていない）

### 今の状態

- **台帳 XR-040**（利用者「XR040」。JSInterpreter の feature/js-lezer で JS 側を直したものと同じ 3 つ。直す前の `9934c62` で 3 つとも起きることを確かめた）
  - `src/engine/py-debugger.js` の `_getHumanIndices`：全体の計算からループの条件を外す（`print(v)` の行に毎回 3 度止まっていた）。流れごとの計算で深さを入れ子で数え直す（別の関数から再開した回の `while` の条件に止まらなかった）
  - `src/engine/interpreter.js`（`YieldSignal` の `loc`、`yieldFrom` の `at`、`resumeGenerator` が `flow.pausedAt` を書く）・`src/engine/flows.js`（`PyRecorder.switchFlow`）：`yield from` で止まった外側の流れの行を `yield from` の行に（内側の `yield` の行になっていた）
  - `tests/adr-examples.test.js` に ADR-018 例7〜9（直す前のコードで 3 件とも失敗、直した後は通る）。`docs/adr/ADR-018-…` に例 7〜9 と決定 4 の追記・決定 8
  - `scripts/mutation-check.mjs`：書き換えた行を指していた 1 通りを直し、3 通り足した（81 通り。`docs/harness/README.md` の数も）
  - `npm test` 527 件通過、1 件失敗：台帳の一覧（`../agentic-coding-notes/cross-repo/README.md`）が古い（XR-039 を済みにした後で作り直していない。GoVisualizer のセッションの分。`node cross-repo/index.mjs` で直る）
- **コミットしていない**（変更：上の src 3 つ・tests/adr-examples.test.js・scripts/mutation-check.mjs・ADR-018・docs/harness/README.md・handoff.md・handoff-history.md（前の「0. 最新」を移した））。push・公開はしていない

### 次のセッションの最初にやること

1. 重い確認（2026-12-07、利用者の合図のあと 3 つ同時）：
   - わざと壊す確認（mutation）：変わった 30 通りをすべて見つけた
   - `test:dom`：変わったのは `28_generators` だけ（10 件。「人」の 20 回目の位置が main の 17 行目（ステップ 104）→ `gen: count_down(2)` の 2 行目（ステップ 120））。意図どおり：`print("loop", x)` の 17 行目に毎回 4 度止まっていたのが 1 度に（停止点 69 → 63、ほかの並びは同じ）
   - `coverage:check`：台帳の一覧が古くて測る前に止まったので、利用者の許可で `../agentic-coding-notes` の `node cross-repo/index.mjs` を流して一覧を作り直し（`cross-repo/README.md` だけ。コミットしていない）、流し直して通過（行 99.8%、理由のない行なし。古い登録 1 件は前からの parse.js のデコレーターの行）
2. 3 つの確認は済み。コミットは利用者の確認を取ってから（表示が変わるのでメッセージに「test:dom」と意図）。push・公開はそのたびに確認
3. 台帳 XR-040 を done にする（コミットの後。agentic-coding-notes の更新は利用者の許可を取ってから。一覧の作り直しも一緒に）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
