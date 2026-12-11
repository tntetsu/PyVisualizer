# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-11。エンジンを「Python のインタープリター単体」（py-interpreter 0.1.0）として配る仕組みを作った（ADR-019）。03562dd を push 済み・CI 成功。Release の前の確かめの直しを作業中。Release・公開はまだ）

### 今の状態

- **インタープリター単体の配布**（利用者の依頼。計画と ADR の案を見せ、利用者「6 項目とも案のとおりで進めてください」）。決定は ADR-019、計画は library-plan.md（7 節：エンジン・共通コアが変わったとき）、使い方は library.md・library.en.md、言語に依存しない手順は multilang-plan.md の 8 節
  - 作ったもの：`src/lib/`（py-interpreter.js・to-json.js・version.js）、`scripts/build-lib.mjs`（--release）・`lib-releases.mjs`（公開のとき Pages の lib/ を Release の版だけに）・`compare-lib-release.mjs`（前の Release と比べる。約 75 秒）・`scripts/lib/unreleased.mjs`（doctor の知らせ）、`scripts/run.mjs`（表の層の上に書き直し。CLI の元。既定は英語）、`lib/example.html`、`tests/library.test.js`（19 件。配布物そのものを Node と Chromium で import）、build.mjs が web/lib/ を作る、deploy.yml に Release の版を取ってくる手順、.gitignore に dist/、harness.test の直下の一覧に lib・dist、わざと壊す確認（mutation）に 7 通り（93 通り）
  - 文書：README（日英）に「ライブラリとして使う」の節と構成の行、ADR の写しの印を ADR-019 に、development-plan の表に 1 行、sources-of-truth に 2 行、CLAUDE.md の構成・コマンド
  - 調べる中で見つけたエンジンの前からの抜け（直していない。library.md の Known Limitations に書いた）：`b"..."` の文面が英語にならない、`except*` が `SpreadElement cannot be evaluated yet` になる、`def f[T]` を黙って受け付ける、整数の `//`・`%` を 0 でしたときの英語の文面が CPython と違う（`division by zero`）。`input()` で読んだ行が出力に入る（画面と同じ。CPython のパイプとは違う）
  - `npm test` 通過。1 回目の重い確認：test:dom は 28 本・1988 件すべて同じ、わざと壊す確認（mutation）は 47 通りすべて見つけた、coverage:check は落ちた（テストが配布物を import するので src/lib/ の行が通っていない扱い）。直したこと：`tests/library.test.js` の振る舞いのテストを配布物とソースの両方で流す（29 件）、to-json.js の既定の表示を簡単にし（入れ物の __repr__ の失敗・例外の __repr__ の失敗・property のテストを足した）。internal-error の 2 行は、カバレッジの道具が通ったと数えるので登録は要らない（一時的な印で、実際には通っていないことを確かめた）。2 回目の重い確認は 3 つとも通った（coverage:check 通過・test:dom は 28 本・1988 件すべて同じ・わざと壊す確認（mutation）は 7 通りすべて見つけた）
  - 利用者「確認が通ったらコミットしてください」「push してください」でコミット 03562dd、名指しの形で push した（2deab62..03562dd）。CI 48734442620 成功（約 100 秒）
  - 利用者「CI が通ったら Release を作ってください」：`build-lib.mjs --release` が「変更の記録に 0.1.0 の行がない」で止まった（変更の記録は `###` の見出しなのに `## ` の節として探していた。テストがなかった）。`changelogHas` に直し、テスト 1 件・わざと壊す確認（mutation）1 通りを足した。変更の記録の日付を 2026-12-11 にした。coverage:check 通過・わざと壊す確認（mutation）は 14 通りすべて見つけた。コミットして名指しの形で push した（利用者「はい、通ったらコミットして push してください」。番号と CI はこの下）
  - Release は「作業ツリーがきれい」を求めるので、このコミットを push してから作る（push は利用者の許可済み）。Release（タグ py-interpreter-v0.1.0、配布物 2 つ）は利用者の指示済み。公開（Pages の lib/）は確認を取ってから

### 次のセッションの最初にやること

1. 確認が通ったら直しをコミットし、push の許可を田中さんに取る → push・CI → `node scripts/build-lib.mjs --release` → `gh release create py-interpreter-v0.1.0`（指示済み）→ 公開は確かめてから
2. 見つけたエンジンの抜け 4 つを直すかを田中さんに尋ねる（直したら PATCH の版で出す）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
