# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-018：評価器をジェネレーター＋トランポリンにした（ADR-015）。XR-016・XR-017 も済み）

### 今の状態

- **台帳 XR-018（ADR-015。コミット済み・push 前）**：利用者「GoVisualizer と同じやり方で進めてください」。評価器（`src/engine/interpreter.js`）をジェネレーター関数にし、駆動役 `src/engine/trampoline.js`（GoVisualizer の `drive()` の写し）で動かす。組み込み関数・特殊メソッドから利用者の関数を呼ぶ所は、同期の `callFunction()` が入れ子の駆動役を回す。深さの上限は CPython 3.12 と同じ数え方（`total(998)` は動き、`total(999)` は RecursionError。前は 122 段で止まっていた）
  - 書き換えの前と後で、全サンプル・`tests/cases/` の 70 本のトレースを同一性の形まで比べ、69 本が同じ（違うのは無限の再帰の 1 本で、止まる所が JS のスタックから 1000 段の上限に変わった）。比べた道具は scratchpad に置いただけ（リポジトリには入れていない）
  - 速さは変わらない（fib(16) 417→428 ms）。ブラウザでも `total(998)` が約 5 秒で動く。深い再帰の時間は深さの 2 乗（共通コアの記録）で、台帳 XR-019 に新しく載せた
  - 組み込み関数（map・sorted の key）・特殊メソッドを通した再帰は約 550 段で止まり、説明の文を「このツールの限界」に直した（日英。messages-en.js）。マニュアル・README（日英）の「およそ 290 段」を直した。写し 6 つの印を ADR-015 に上げた
  - テスト：ADR-015 例1・例2（直す前に失敗を確認）、`tests/cases/recursion_deep.py`。わざと壊す確認（mutation）に 2 通り（モジュールのフレームを数えない・駆動役が例外を投げ直さない）。`coverage-allowlist.json` から古い登録 2 件を外した
  - 確認：`npm test`（468 件、約 15 秒）・`coverage:check`・`test:dom`（27 本・1917 件すべて変わらない）は通った。わざと壊す確認（mutation）も 50 通りすべて通った（1 回目は「連続代入」の壊す場所の文字列が書き換えで見つからず、`scripts/mutation-check.mjs` を直して流し直した）。残っていた `/tmp/pyv-mutation-*` の作業ツリー 2 つは片付けた
  - 台帳：XR-018 に「PyVisualizer の側は済み」を書き、XR-019（記録の時間が深さの 2 乗。直す先は共通コア）を足した（agentic-coding-notes にコミット済み・push 前）
- XR-017（`id()` の番号を実行ごとに数え直す）・XR-016（CI の共通コアのタグを `multilang-core-2026.12.01` に。`capture-dom.mjs --base-core`）は済み・push・公開済み
- push：PyVisualizer は `536f917` まで push・公開済み。その後の引継ぎのコミット（文書だけ）と ADR-015 の変更は push していない（利用者の確認待ち）

### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 台帳 XR-019（深い再帰の記録の時間。直す先は共通コアで、JSInterpreter-core のセッションで）
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから。`id()` の修正と新しい共通コアは公開済み。ADR-015（深い再帰）はまだ公開していない
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
