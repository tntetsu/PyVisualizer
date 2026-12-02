# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-02。ADR-015（深い再帰）と CI の直しを push・公開した。Cpp-HAR-031・032 を写した）

### 今の状態

- **ADR-015（台帳 XR-018）**：評価器をジェネレーター＋トランポリンにし、`total(998)` が動き `total(999)` で RecursionError（CPython 3.12 と同じ）。詳しくは [adr/ADR-015-evaluator-trampoline.md](adr/ADR-015-evaluator-trampoline.md)。台帳 XR-018 に PyVisualizer の側は済みと書き、XR-019（深い再帰の記録の時間が 2 乗。直す先は共通コア）を載せた（agentic-coding-notes `10f12bb`、push 済み）
- 最初の push（`788d597`）の CI が coverage:check で落ちた（クラスにない属性を読む所を通るテストがなく、手元では V8 が通ったと数えていた）。`tests/cases/error_class_attribute.py` を足し、英語のメッセージを CPython と同じ `type object 'Point' has no attribute 'z'` にした（`ce24889`）
- Cpp-HAR-031・032 を写した：[HAR-010](harness/HAR-010-stale-mutation-targets.md)（壊す場所が古いのを `npm test` で見つける）・[HAR-011](harness/HAR-011-shared-repo-push-others-commits.md)（共有のリポジトリの push を、ほかのコマンドとつなぐと hook が止める）。HAR-032 は CppVisualizer ではまだコミットされていなかった（作業ツリーの差分から写した。向こうが変えたら合わせる）。`tests/trampoline.test.js`（`yield` の付け忘れ）も CppVisualizer の ADR-016 から写した
- 確認：`npm test`（477 件）・`coverage:check`・`test:dom`（変わらない）・わざと壊す確認（mutation、53 通り）は通った
- push・公開：`ce24889` まで push（CI 46777728721 成功）。利用者の確認を取り、手動の実行 46792515259 で `ce24889` を公開した（build・deploy とも成功。公開版の bundle に新しいコードがあることを確かめた）。この引継ぎの更新のコミット（文書だけ）は push していない（HAR-008）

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
