# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-017 を直し、XR-016 のこちらの側（共通コアのタグを上げる）を済ませた）

### 今の状態

- 台帳 XR-017（GoVisualizer のセッションが見つけた）：`id()` の番号の表を、モジュールの変数から実行の状態 `rt` に移した（`src/engine/builtins.js` の `objectId`）。同じプロセスで実行し直しても、同じプログラムは同じ数になる。テストは `tests/value-model.test.js` に 1 件（直す前に失敗を確認）
- 確認：`npm test`（464 件）・`coverage:check`・`test:dom`（27 本・1917 件すべて変わらない）は通った。わざと壊す確認（mutation）も 48 通りすべて通った
- 台帳 XR-017 を「済み」にした。台帳の 2 つの変更は agentic-coding-notes に名指しでコミットし、push 済み（`df04ae6` まで）
- 台帳 XR-016（共通コアの写しの共有）：CI の `INTERP_CORE_REF` を `multilang-core-2026.12.01` に上げ、CLAUDE.md の「いまの最新」も直した。`scripts/capture-dom.mjs` に `--base-core <タグ>`（比べる相手だけ古い共通コア）を足し、`multilang-core-2026.11.25.2` と比べた：24_class_inheritance の 6 件だけ、インスタンスの誤った「変わった」の強調が消えた（意図した違い）。共有された写し 494 個が、共有なしでも前と中身が同じことも確かめた。台帳には「PyVisualizer の側は済み」を書いた（残りは JavaVisualizer の側なので、項目は open のまま）
- 前のセッションの分（XR-013・XR-014・HAR-007〜009）は [handoff-history.md](handoff-history.md) の先頭
- push：PyVisualizer は `536f917` まで push 済み（CI 46633789669 は成功）。公開も済み（利用者の確認を取り、手動の実行 46634149175 で `536f917` を公開。build・deploy とも成功し、公開版の bundle に新しいコードが入っていることを確かめた）。引継ぎの更新のコミット（文書だけ）は push していない（HAR-008：次の作業のコミットと一緒に出す）

### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 台帳 XR-018（CppVisualizer から）：正しい再帰が浅く止まる。Python は手元の Node で 122 段まで（`sum(123)` で RecursionError。本物は 1000 段近くまで）。当座の直し（説明の文を「止まっていない可能性」から「このツールで扱える深さを超えた」へ。CppVisualizer の ADR-004 の追記）か、GoVisualizer の ADR-005 の評価器の形（ジェネレーター＋トランポリン）を写すか、利用者の判断待ち
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから。`id()` の修正と新しい共通コアは公開済み
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
