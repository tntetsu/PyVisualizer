# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-02。台帳 XR-019：書き込みを数えて深い再帰の記録を速くした（ADR-016、手順 A）。コミット済み・push 前）

### 今の状態

- **ADR-016（台帳 XR-019。利用者「XR-019 に今の状況を追記してから手順 A で進めて」）**：GoVisualizer の `write-tracking.js` を `src/engine/` に写し、`PyScope` の変数の表を `TrackedMap` にした。中身の書き換えは `noteHeapWrite()` を**書き換えの後**に呼ぶ（組み込みの呼び出しの後はいつも・添字・スライス・`del`・list の `+=`・属性・defaultdict の読み出し）。詳しくは [adr/ADR-016-write-tracking.md](adr/ADR-016-write-tracking.md)
  - `total(998)` 4.1 秒 → 0.1 秒、無限の再帰 1.6 秒 → 0.06 秒。関数の外で大きな物を作り続けるもの（連結リスト）は速くならない
  - 追跡あり・なしのトレースが 73 本で同一性の形まで同じ（`node scripts/compare-tracking.mjs`）。書き換えの形を集めた `tests/cases/write_tracking_inner.py`、`tests/write-tracking.test.js`、ADR-016 の例のテスト（追跡なしで失敗を確認）。`noteHeapWrite()` を 1 つずつ消して見つけるかを確かめた（守りの 2 か所のほか全部）。わざと壊す確認（mutation）に 6 通り
  - 途中で見つけた別の限界：インスタンスを dict のキーにすると、利用者の `__hash__`・`__eq__` を使わず同じ物かだけで比べる（CPython と違う。直していない。利用者に報告する）
  - 写し 6 つの印を ADR-016 に上げた。マニュアルの「深い再帰は数秒かかる」を消した
  - 確認：`npm test`（484 件）・`coverage:check`・`test:dom`（変わらない）は通った。わざと壊す確認（mutation）も 59 通りすべて通った。コミットした。push・公開は利用者の確認待ち
- 台帳 XR-019：各言語の状況の表（Go 済み・C/C++ 作業中・Python・Java まだ）と、Python の側で直したことを書いた（agentic-coding-notes `0075f66`・`131d590`、push 前）
- 前の分（ADR-015・CI の直し・Cpp-HAR-031・032 の写し）は `ce24889` で push・公開済み。その後の引継ぎのコミット `4bc50fa`（文書だけ）は push していない

### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 台帳 XR-019（深い再帰の記録の時間。直す先は共通コアで、JSInterpreter-core のセッションで）
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから。ADR-015（深い再帰）まで公開済み
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
