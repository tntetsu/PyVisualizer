# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-07。台帳 XR-037：CI の画面のタグを上げ、JS のエンジンを feature/js-lezer から作る。コミット済み・push していない）

### 今の状態

- 前の作業（台帳 XR-040）は済み：`6cf87d5` を push（CI 成功）・公開（run 47839663493）、台帳 `c5ccc86` を push。そのときの引継ぎの更新はコミットしていなかったので、この作業のコミットに入る
- **台帳 XR-037**（利用者「XR037を進めてください」。GoVisualizer の 486f933 と同じ形）
  - `.github/workflows/deploy.yml`：`INTERP_CORE_REF` を `multilang-core-2026.12.07`、`VISUALIZER_REF` を `multilang-2026.12.07.3` に。`INTERP_LEZER_REF: multilang-lezer-2026.12.07.2` を足し、`../JSInterpreter-lezer` に取って `npm ci` してから画面の `build:interp`。`INTERP_MASTER_REF` は画面の package.json の `file:../JSInterpreter` のため残す
  - `tests/harness.test.js`（CLAUDE.md の「いまの最新は」に JS のエンジンのタグを足して CI と比べる・手順の順）・`scripts/doctor.mjs`（`../JSInterpreter-lezer` がタグを含むか）・CLAUDE.md の「いまの最新は」
  - 確かめたこと：手元の作業ツリーは前から新しいタグ（共通コア 840f471・画面 48ea7e0。エンジンのソースはタグ 91da654 から変わっていない）。`npm run doctor` すべてそろう。`tests/harness.test.js` 36 件通過。
    共通コア 12.05 → 12.07 で、全サンプル・テストケース 170 件のトレース・出力・エラーが同じ（`compare-traces.mjs`、古い共通コアを scratchpad に取り出して記録）。
    4 つのタグだけのきれいな作業ツリー（scratchpad）で、CI と同じ手順（エンジンの npm ci → 画面の npm ci・build:interp → npm ci → npm test）が通る（525 件。台帳のないところで飛ぶテストがある）
- **コミット済み**（利用者「受け入れてコミットしてください」。変更：deploy.yml・tests/harness.test.js・scripts/doctor.mjs・CLAUDE.md・handoff.md・handoff-history.md）。push・公開はしていない

### 次のセッションの最初にやること

1. 重い確認は済み（2026-12-08、利用者の合図のあと 3 つ同時）：`capture-dom.mjs` は `--base-core` と `--base-visualizer` を同時に使えない（両方渡すと `--base-core` だけが効く）。`--base-core multilang-core-2026.12.05` では 28 本・1988 件すべて同じ。`--base-visualizer multilang-2026.12.05.2` だけでは **28 本すべて変わった**（ヒートマップ 83 件：画面 `bebc727` の「呼び出しで途切れた文に戻った時刻にも点を置く」で、関数の呼び出しのある行の点が増える。メモリ 1 件：`28_generators` で画面 `171f24a` の「動いているジェネレーターの枠から HEAP の箱へ矢印」）。どちらも画面の作業ブランチで意図して入れた変更（台帳の「Python は変わらない」は、この 2 つより前のタグ multilang-2026.12.07 で比べたもの）。利用者が受け入れた（「受け入れてコミットしてください」）。`coverage:check` 通過（古い登録 1 件は前からの parse.js のデコレーターの行）。わざと壊す確認（mutation）は変わった 35 通りをすべて見つけた
2. push は利用者の確認を取ってから。push の後、CI が通ったら台帳 XR-037 の「各リポジトリの今」に PyVisualizer の分を書く（agentic-coding-notes の更新も許可を取ってから）
3. 公開すると Python の画面のヒートマップ・ジェネレーターのメモリが変わる（公開するかは利用者に聞く）。台帳 XR-037 に、Python の画面も変わったことを書く。`capture-dom.mjs` に両方渡すと片方が黙って無視される件は、直すか利用者に聞く

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
