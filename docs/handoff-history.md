# 引継ぎの履歴

[handoff.md](handoff.md) の古い「0. 最新」を、新しいものから順に置く（今の状態は handoff.md だけを見る）。

## 2026-12-08（共通コア multilang-core-2026.12.08・JS のエンジン multilang-lezer-2026.12.08.3、HAR-019。コミット 3c8c40d・CLAUDE.md の決まり 2deab62。push・公開済み）

### 今の状態

- **CLAUDE.md に決まりを足した**（利用者「はい、入れてコミットしてください」）：「他のリポジトリの参照と更新」の段落の後に「共通コア・JS のエンジンのタグを上げる依頼」。jsinterpreter-lezer-fe から来た、4 つのリポジトリで同じ文面（田中さんが依頼元のセッションで決めた。CI のファイル名だけ deploy.yml に合わせた）。タグの依頼はコミット（このリポジトリと台帳 XR-037）まで尋ねずに進め、共通コアが変わるときは古い・新しい共通コアで止まり方を比べ、push・公開は依頼元のセッションが田中さんの許可を取って名指しの形で行う。CLAUDE.md と引継ぎをコミットした。コミット 2deab62。依頼元にコミットの番号を返し、依頼元のセッションが田中さんの許可を取って push した（1d73240..2deab62。決まりの最初の 1 回。origin/main が 2deab62 であることを確かめた。文書だけなので CI は走らない）。この行の直しはコミットしていない（次の作業のコミットと一緒に出す）

- **共通コア・JS のエンジンのタグを上げる**（jsinterpreter-lezer-fe の依頼。田中さんの依頼で各セッションに直接連絡している）：`INTERP_CORE_REF` を `multilang-core-2026.12.07` → `.12.08`（b5d2906。humanStep が、本体の最初のノードが呼び出し式の関数の呼び出しに止まらなかったのを直した。**Python ではラムダの本体の呼び出しに止まるようになる**。ExecutionError が利用者のコードを呼ばない。共通コアの ADR-003・ADR-015 の追記）、`INTERP_LEZER_REF` を `.12.08.2` → `.12.08.3`（4bf89d8。上の共通コアを取り込み、P5-015・016）。CLAUDE.md の「いまの最新は」も。
  手元の `../JSInterpreter-core`・`../JSInterpreter-lezer` は新しいタグと同じ。`npm run doctor` すべてそろう。`npm test` 530 件通過。
  test:dom（利用者「はい、流してください」。`--base-core multilang-core-2026.12.07`）：**28 本・1988 件すべて同じ**。題材のラムダは本体が `f["name"]`・`s["score"]` で呼び出しではないため。古い共通コアと直接比べると、`f = lambda v: print(v)` を 2 回呼ぶのは止まる回数 3 → 7、`sorted(..., key=lambda v: abs(v))` は 1 → 3（ラムダの中の呼び出しに止まる）、本体が添字のラムダは 4 のまま。下の HAR-019 と一緒にコミットする。push 済み・CI 成功。公開はしていない。jsinterpreter-lezer-fe に返した
- **HAR-019（CppVisualizer の HAR-041 の写し、台帳 XR-042）**（利用者「Cpp がコミットしたら HAR-041 を HAR-019 として写し、タグの上げと一緒にコミットしてください」。Cpp は db78139 でコミット）：`commit-gate.py` の `tag_creates(args)`。タグの一覧を見るだけの形（`--sort`・`--contains`・`--points-at`・`-n5` など）を、タグを作る形と取り違えない。選択肢の値（`-m` のメッセージ）はタグの名前とみなさない。`tests/harness.test.js` に HAR-019 のテスト・わざと壊す確認（mutation）2 通り・`docs/harness/README.md`（印 Cpp-HAR-041・表）・`docs/harness/HAR-019-tag-listing-misjudged.md`。harness・docs・manual のテスト 60 件通過。
  わざと壊す確認（mutation）は変わった 40 通りをすべて見つけた。coverage:check 通過（古い登録 1 件は前からの parse.js のデコレーター）。タグの上げと 1 つのコミットにした（メッセージに test:dom と、ラムダで止まるようになる意図）。台帳 XR-037 に 1 行足してコミット（台帳の push はしない）。このリポジトリの push・公開は田中さんの許可を取る。済んだら jsinterpreter-lezer-fe に返す

- **JS のエンジンのタグを multilang-lezer-2026.12.08.2 に上げる**（JSInterpreter feature/js-lezer のセッション jsinterpreter-lezer-fe からの依頼。田中さんの依頼で各セッションに直接連絡している）：`deploy.yml` の `INTERP_LEZER_REF` と CLAUDE.md の「いまの最新は」を `.12.08` → `.12.08.2`（JSInterpreter の P5-010〜014）。タグの間で変わったのは `src/engine` の 4 ファイルだけ（共通コア・package.json は同じ）なので、Python の画面は変わらない（test:dom は要らない）。手元の `../JSInterpreter-lezer` はタグを含み `src` も同じ。`npm run doctor` すべてそろう。harness.test は通過。下の HAR-018 と一緒にコミット 36b627f。台帳 XR-037 に 1 行足して 7259d07。push 済み・CI 成功（47969770497）。公開はしていない（Python の画面は変わらない分）。jsinterpreter-lezer-fe に返した
- **HAR-018（CppVisualizer の HAR-040 の写し）**（利用者「はい、進めてください」）：`command-guard.py` が、共有のリポジトリのブランチの push を、確かめたコミットを名指しした形 `git -C <リポジトリ> push origin <コミット>:main` だけ通す（タグは通す）。`tests/harness.test.js`（HAR-018 のテスト・タグ付きの一時的なリポジトリ TAGGED）・わざと壊す確認（mutation）2 通り・CLAUDE.md・`docs/harness/README.md`（印 Cpp-HAR-040・表）・`docs/harness/HAR-018-pinned-push.md`。harness・docs・manual のテスト 59 件通過。わざと壊す確認（mutation）は変わった 38 通りをすべて見つけた。coverage:check 通過（古い登録 1 件は前からの parse.js のデコレーター）。**これからは台帳の push も名指しの形で行う**
- **前回：JS のエンジンのタグを上げた**（利用者「新しいエンジンのタグができました」）：`deploy.yml` の `INTERP_LEZER_REF` を `multilang-lezer-2026.12.07.2` → `multilang-lezer-2026.12.08`（JSInterpreter の P5-001〜009）。CLAUDE.md の「いまの最新は」も。
  タグの間で変わったのは JS のエンジン（`src/engine`）だけで、共通コア（`src/core`）・package.json は同じ。Python 版のビルドは JS のエンジンを engineStub に差し替える（HAR-016）ので、**Python の画面は変わらない**（test:dom は要らない）。CI の画面の `build:interp` の元が変わるだけ。
  手元の `../JSInterpreter-lezer` はタグを含み、`src` はタグと同じ。`npm run doctor` すべてそろう。`tests/harness.test.js` 37 件通過。下の XR-038 と一緒にコミット・push。CI 47952326653 成功（新しいタグで build:interp が通った）
- **台帳 XR-038 の PyVisualizer の分**（利用者「はい、進めてください」）：CppVisualizer の HAR-039 を読み、`commit-gate.py` の画面のタグの前に止めるときの文言を「6 つの言語の画面の違いが、認めた違い（CppVisualizer の `scripts/siblings-accepted.json`）だけであること」に、理由に「JS のエンジンのソースか、認めた違いの一覧が変わった」を足した。`docs/harness/README.md` の行と印（反映済み: Cpp-HAR-039）も。harness.test 37・docs.test 10 件通過。わざと壊す確認（mutation）は変わった 8 通りをすべて見つけた。タグの上げと一緒にコミット aff0697（利用者「push してください」で push 済み）。台帳 XR-038 を done にし、agentic-coding-notes に `d76c0f9` でコミット（利用者「台帳の XR-038 を done にしてコミットしてください」）。push 済み（利用者「台帳を push してください」）

- 前の作業（台帳 XR-040）は済み：`6cf87d5` を push（CI 成功）・公開（run 47839663493）、台帳 `c5ccc86` を push。そのときの引継ぎの更新はコミットしていなかったので、この作業のコミットに入る
- **台帳 XR-037**（利用者「XR037を進めてください」。GoVisualizer の 486f933 と同じ形）
  - `.github/workflows/deploy.yml`：`INTERP_CORE_REF` を `multilang-core-2026.12.07`、`VISUALIZER_REF` を `multilang-2026.12.07.3` に。`INTERP_LEZER_REF: multilang-lezer-2026.12.07.2` を足し、`../JSInterpreter-lezer` に取って `npm ci` してから画面の `build:interp`。`INTERP_MASTER_REF` は画面の package.json の `file:../JSInterpreter` のため残す
  - `tests/harness.test.js`（CLAUDE.md の「いまの最新は」に JS のエンジンのタグを足して CI と比べる・手順の順）・`scripts/doctor.mjs`（`../JSInterpreter-lezer` がタグを含むか）・CLAUDE.md の「いまの最新は」
  - 確かめたこと：手元の作業ツリーは前から新しいタグ（共通コア 840f471・画面 48ea7e0。エンジンのソースはタグ 91da654 から変わっていない）。`npm run doctor` すべてそろう。`tests/harness.test.js` 36 件通過。
    共通コア 12.05 → 12.07 で、全サンプル・テストケース 170 件のトレース・出力・エラーが同じ（`compare-traces.mjs`、古い共通コアを scratchpad に取り出して記録）。
    4 つのタグだけのきれいな作業ツリー（scratchpad）で、CI と同じ手順（エンジンの npm ci → 画面の npm ci・build:interp → npm ci → npm test）が通る（525 件。台帳のないところで飛ぶテストがある）
- **コミット済み**（利用者「受け入れてコミットしてください」。変更：deploy.yml・tests/harness.test.js・scripts/doctor.mjs・CLAUDE.md・handoff.md・handoff-history.md）。**push 済み**（利用者「push してください」。CI 47850735987 成功、111 秒）。台帳 XR-037 に PyVisualizer の分と Python の画面の違いを書き、agentic-coding-notes に `a82c5cd` でコミット（利用者「台帳の XR-037 に書き足してコミットしてください」）。push 済み（利用者「台帳を push してください」。XR-037 は Java・C++ が残るので open のまま）。公開はしていない

- **`capture-dom.mjs` の直し**（利用者「capture-dom.mjs を直してください」）：`--base-core` と `--base-visualizer` を両方渡すと `--base-core` だけが効き、画面は黙って今のままだった。両方を古いタグにするように（`scripts/lib/dom-capture.mjs` の `baseModuleTarget`）。`tests/harness.test.js` に 1 つ、わざと壊す確認に 1 通り（82 通り。docs/harness/README.md も）。`npm test` 529 件通過。
  両方渡して `--only 01_fibonacci,28_generators` で流すと、両方の古いタグを使い、違いの数（5・7 件）は画面だけのときと同じ。**コミット済み**（利用者「コミットしてください」）。**push 済み**（利用者「push してください」。CI 47852736848 成功、124 秒）。変更：scripts/capture-dom.mjs・scripts/lib/dom-capture.mjs・tests/harness.test.js・scripts/mutation-check.mjs・docs/harness/README.md・handoff.md）

## 2026-12-07（台帳 XR-040：ジェネレーターの「人」の停止点の抜け 2 つと yield from の外側の流れの行。コミット 6cf87d5。push 済み）

### 今の状態

- **台帳 XR-040**（利用者「XR040」。JSInterpreter の feature/js-lezer で JS 側を直したものと同じ 3 つ。直す前の `9934c62` で 3 つとも起きることを確かめた）
  - `src/engine/py-debugger.js` の `_getHumanIndices`：全体の計算からループの条件を外す（`print(v)` の行に毎回 3 度止まっていた）。流れごとの計算で深さを入れ子で数え直す（別の関数から再開した回の `while` の条件に止まらなかった）
  - `src/engine/interpreter.js`（`YieldSignal` の `loc`、`yieldFrom` の `at`、`resumeGenerator` が `flow.pausedAt` を書く）・`src/engine/flows.js`（`PyRecorder.switchFlow`）：`yield from` で止まった外側の流れの行を `yield from` の行に（内側の `yield` の行になっていた）
  - `tests/adr-examples.test.js` に ADR-018 例7〜9（直す前のコードで 3 件とも失敗、直した後は通る）。`docs/adr/ADR-018-…` に例 7〜9 と決定 4 の追記・決定 8
  - `scripts/mutation-check.mjs`：書き換えた行を指していた 1 通りを直し、3 通り足した（81 通り。`docs/harness/README.md` の数も）
  - `npm test` 527 件通過、1 件失敗：台帳の一覧（`../agentic-coding-notes/cross-repo/README.md`）が古い（XR-039 を済みにした後で作り直していない。GoVisualizer のセッションの分。`node cross-repo/index.mjs` で直る）
- **コミット済み** `6cf87d5`（利用者「コミットしてください」）。**push 済み**（利用者「push してください」。CI 47839373404 成功、54 秒）。**公開を実行した**（利用者「公開してください」。run 47839663493、6cf87d5。build・deploy とも成功。公開の画面は 200、配信された app.bundle.js に今回の `pausedAt` が入っていることを確かめた。公開の画面でステップ実行しての確認はしていない）。この引継ぎの更新はコミットしていない（HAR-008。次のコミットと一緒に出す）。台帳：XR-040 を done にし、一覧を作り直して agentic-coding-notes に `c5ccc86` でコミット（利用者「台帳の XR-040 を done にしてコミットしてください」）。push 済み（利用者「台帳を push してください」）

### 次のセッションの最初にやること

1. 重い確認（2026-12-07、利用者の合図のあと 3 つ同時）：
   - わざと壊す確認（mutation）：変わった 30 通りをすべて見つけた
   - `test:dom`：変わったのは `28_generators` だけ（10 件。「人」の 20 回目の位置が main の 17 行目（ステップ 104）→ `gen: count_down(2)` の 2 行目（ステップ 120））。意図どおり：`print("loop", x)` の 17 行目に毎回 4 度止まっていたのが 1 度に（停止点 69 → 63、ほかの並びは同じ）
   - `coverage:check`：台帳の一覧が古くて測る前に止まったので、利用者の許可で `../agentic-coding-notes` の `node cross-repo/index.mjs` を流して一覧を作り直し（`cross-repo/README.md` だけ。コミットしていない）、流し直して通過（行 99.8%、理由のない行なし。古い登録 1 件は前からの parse.js のデコレーターの行）
2. この引継ぎの更新はコミットしていない（HAR-008。次の作業のコミットと一緒に出す）
3. ほかに決まった次の作業はない。利用者に聞く

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）

## 2026-12-07（台帳 XR-035・XR-036 の写し：HAR-016・HAR-017。コミット 9934c62。push 済み）

### 今の状態

- **台帳 XR-036 の写し**（利用者の依頼。正は CppVisualizer の HAR-038 の追記、aae21af）：HAR-016。画面の作業ブランチ（JSVisualizer の a88ca48）から手元のビルドが落ちていた（確かめた）
  - `scripts/build.mjs`：`engineStub(dir)`（画面のソースが `interpreter.bundle.js` から import する名前を集める。入れ子・`as`）。`node scripts/build.mjs` は通る
  - `scripts/capture-dom.mjs`：比べる相手をその `build.mjs` でビルドできないときだけ、今の `build.mjs` を写してビルドし直し、表示する
- **台帳 XR-035 の写し**（正は CppVisualizer の HAR-037、8bf254a）：HAR-017。`scripts/mutation-check.mjs` に `spawnGroup`・`killGroup`・`staleMutationDirs`、作業ツリーの名前を `pyv-mutation-<pid>-…` に。写す前の `/tmp/pyv-mutation-*`・`git worktree list` の残りはなし
- `tests/harness.test.js` に 3 つ（36 件通過）、わざと壊す確認に 4 通り（計 78 通り）。`npm test` 525 件通過、文書のテストも通過
- 記録：`docs/harness/HAR-016-…`・`HAR-017-…`、`docs/harness/README.md`（表・先頭の印「反映済み: Cpp-HAR-038」・78 通り）
- **コミット済み** `9934c62`（利用者「コミットしてください」）。**push 済み**（利用者「push してください」。CI 47759500663 成功、75 秒）。公開はしていない（画面は変わらない）。この引継ぎの更新はコミットしていない（HAR-008。次のコミットと一緒に出す）

### 次のセッションの最初にやること

1. 重い確認は済み（2026-12-07、利用者の合図のあと 3 つ同時）：`coverage:check` 通過（古い登録 1 件は前からの parse.js のデコレーターの行）。`test:dom` は「比べる相手の scripts/build.mjs ではビルドできないので、今の scripts/build.mjs でビルドします」と出て 28 本・1988 件すべて同じ。`mutation:check`（引数なし）は変わった 35 通り（78 通りのうち）をすべて見つけた。流した後の `/tmp/pyv-mutation-*`・`git worktree list` に残りなし
2. 決まった次の作業はない。利用者に聞く。push・公開はそのたびに確認を取る
3. 台帳 XR-035・XR-036 へは CppVisualizer のセッションがまとめて書く。渡す分：HAR-016・HAR-017・`9934c62`・わざと壊す確認 35 通り（78 通りのうち）・test:dom 28 本 1988 件同じ（比べる相手は今の build.mjs で作り直し）・/tmp の残りなし

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）

## 2026-12-07（台帳 XR-034 の写し：わざと壊す確認（mutation）を、ふだんは変わった通りだけ流す。HAR-015。push 済み）

### 今の状態

- **台帳 XR-034 の写し**（利用者の依頼。正は CppVisualizer の HAR-036、コミット 3b308c5）：HAR-015 として写した。コミット `ebd3ee4`（利用者「コミットしてください」）
  - `scripts/mutation-check.mjs`：通りごとの印（`mutationKey`・`touches`・`selectStale`・`readMutationStamp`・`writeMutationStamp`・`isDoc`）。既定は変わった通りだけ、`--all` で全部（`fullAt`）、`--status [ファイル…]`。選び方を壊す 6 通りを足して 74 通り
  - `.claude/hooks/commit-gate.py`（`MUTATION_PATHS` をやめ `mutation_status(files)`）・`scripts/harness-stamp.mjs`（`mutation` を外した）・`.claude/hooks/handoff-show.py`（全部を流してから 1 日以上で知らせる）
  - `tests/harness.test.js`：HAR-015 のテスト 4 つと commit-gate のテストの直し。33 件通過。文書のテストも通過
  - 記録：`docs/harness/HAR-015-mutation-changed-only.md`、`docs/harness/README.md`（表・道具・先頭の印「反映済み: Cpp-HAR-036」）、CLAUDE.md（コマンド・コミットの前の確認）
- 重い確認は済み（利用者の合図のあとで流した）：`npm run mutation:check -- --all` は **74 通りすべてを見つけた（4 つ並べて 354 秒）**、印に `fullAt`。続けて引数なしで流すと「変わった通りはない」。`npm run coverage:check` 通過（39 秒。古い登録 1 件は前からの `parse.js` のデコレーターの行）。test:dom は要らない（画面に出るものを変えていない）
- 台帳（agentic-coding-notes）の XR-034 には書かない（すべての写しの後に CppVisualizer のセッションでまとめて書く）
- **push 済み**（利用者「push してください」）：`eea16be`・`ebd3ee4`（CI 47726056544 成功、59 秒）。公開はしていない（画面は変わらない）。この引継ぎの更新（文書だけ）はコミット・push していない（HAR-008）

### 次のセッションの最初にやること

1. 決まった次の作業はない。利用者に聞く。push・公開はそのたびに確認を取る
2. 台帳 XR-034 へは CppVisualizer のセッションがまとめて書く。渡す分：HAR-015・`ebd3ee4`・--all の 74 通り・4 つ並べて 354 秒

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check -- --all・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）

## 2026-12-05（台帳 XR-026：PyRecorder を共通コアの FlowRecorder の派生にした。push 済み）

### 今の状態

- **台帳 XR-026**（利用者「XR-026 FlowRecorder を使う形に」）：`src/engine/flows.js` の `PyRecorder` を共通コアの `FlowRecorder`（JSInterpreter `feature/interp-core` 939d706・タグ `multilang-core-2026.12.05`、push 済み、ADR-020）の派生にし、流れの部分の写しを消した。残したのは記録の深さのずらし（`shift`・`enter()`）だけ
  - `compare-traces --save`／`--check` で、移す前と後のトレース・出力・エラーが 170 件すべて同じ（同一性の形まで）。`npm test` 518 件通過
  - CI の `INTERP_CORE_REF` を `multilang-core-2026.12.05` に上げた（CLAUDE.md の「いまの最新は」とリポジトリ構成の flows.js の行も。`tests/harness.test.js` 通過）
  - 書き込みの追跡のあり・なし（`compare-tracking`）も 85 本で同じ。`test:dom` は 28 本・1988 件すべて変更前と同じ。`coverage:check` 通過（古い登録が 1 件：`parse.js` のデコレーターの行。今回と関係なく、失敗ではない。外すかは未定）
  - コミット：PyVisualizer `eb012e3`。台帳 XR-026 を済みに（agentic-coding-notes `c216744`）
- 前のセッションの `28_generators` の 4 件目の確認は済み（`5e2c3da`、push していない。HAR-008）
- **push 済み**（利用者「両方 push してください」）：PyVisualizer `5575683` まで（CI 47533230917 成功）・agentic-coding-notes `c216744`。公開はしていない（画面は変わらない）。この引継ぎの更新（文書だけ）は push していない（HAR-008）

### 次のセッションの最初にやること

1. 決まった次の作業はない。利用者に聞く。push・公開はそのたびに確認を取る

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）

## 2026-12-05（台帳 XR-031：画面でジェネレーターを見せた。CI のタグを上げて公開した）

### 今の状態

- **台帳 XR-031（JSVisualizer-multilang のセッションで直した）**：メモリのビューで、`yield` で止まっているジェネレーターの箱（「ジェネレーター count_up（8 行目の yield で止まっている）」と変数のマス）と、`g` からその箱への矢印が出る。終わったときに止まったままのジェネレーターに「リーク」と書かない
  - 言語プロファイルに `generatorFlows: { word: ジェネレーター, leak: false }`（`src/lang/python.js`、`892073f`）。流れの種類は Go の iter.Pull も `generator` で区別できないので、言語で選ぶ（省くと Go の表示のまま）
  - 画面：JSVisualizer `feature/multilang` `14106a4`、タグ `multilang-2026.12.05.2`（push 済み）。CppVisualizer の `check-siblings --all` で、変わったのは Python の `28_generators` の 4 件だけ（Java・JS は同じ。GoVisualizer の `test:dom` も同じ）。ADR-018 に追記（`7dab924`）
  - CI の `VISUALIZER_REF` を `multilang-2026.12.05.2` に上げた（CLAUDE.md も。`29e94b2`）。`test:dom --base-visualizer multilang-2026.12.05` で変わったのは `28_generators` の 4 件だけ（メモリのビューの矢印 3 件（`expr3`・`human20`・`end`）・終わりのリークの印 1 件（`end|state`）。4 件とも読んで意図どおり。`capture-dom` は違いを 3 件までしか表示しないので、4 件目は上限を外した写しで読んだ（2026-12-05、次のセッション））
  - 台帳：XR-031 を済みに（agentic-coding-notes `4fd9e13`・`b768fcd`。一覧は `node cross-repo/index.mjs` で作り直す）
- **push・公開済み**（利用者の依頼のたびに）：PyVisualizer `29e94b2`（CI 47525126331 成功）。公開（run 47525266392 成功。公開版の app.bundle.js に `generatorFlows` があることを確かめた）。この引継ぎの更新（文書だけ）は push していない（HAR-008）

## 2026-12-05（台帳 XR-028：ジェネレーター（ADR-018）とサンプル 28 本目を push・公開した）

### 今の状態

- **台帳 XR-028（利用者「XR028を進めてください」）**：ADR-018 を書いてコミットした。`yield`・`yield from`・`next`・`send`・`close`。ジェネレーター関数は GoVisualizer の ADR-008 の流れとして記録（`src/engine/flows.js` の `PyRecorder`、`valueModel.flowOf`）。ジェネレーター式は**遅延評価だけ（流れにしない）**（利用者の判断）。`map`・`filter`・`zip`・`enumerate` も遅延（ADR-005 例 3・ADR-011 例 5 を変えた。追記あり）
  - 作った所と違う深さで進めるときは、記録の深さをずらす（`PyRecorder.shift`）。全サンプル・テストケースで、各イベントの呼び出しの深さとコールスタックの長さが合う（`tests/debugger.test.js`）
  - 「人」の停止点：流れが入り混じると共通コアの計算で抜けるので、`PyDebugger._getHumanIndices` が流れごとの列で計算して足す（ADR-018 例 2）
  - テストケース 9 本（`tests/cases/generators_*.py`・`error_generator_*.py`・`error_genexp_not_iterable.py`）。`line-state` は流れの切り替えと遅延の map の呼び出しの直前を確かめる時点にし、別の関数の中で進めるジェネレーター式の中は見ない
  - 写しの文書 6 つの印を ADR-018 に。README・マニュアル（日英）の表に `yield`。わざと壊す確認（mutation）に 4 通り
  - 確認：`npm test`（513 件）・`compare-tracking`（82 本同じ）・`coverage:check`・わざと壊す確認（mutation、68 通りすべて）は通った。`test:dom` は 26_comprehensions の式の評価のビューだけが変わった（`sum(n * n for n in …)` で式全体が「これから評価」になる。遅延にしたための意図どおりの変化）
- **台帳**：画面の 3 つ（メモリのビューで Python の止まっている流れの箱が出ない・見出しが「コルーチン」・途中まで使ったジェネレーターが「リーク」）を **XR-031** として足し、XR-028 を済みにした（agentic-coding-notes でコミット）
- **push 済み**（利用者「pushしてください」）：PyVisualizer `1ad7df0`（CI 47510885793 成功）、agentic-coding-notes `1789f59`。**公開した**（利用者「公開してください」。run 47515924881 成功。公開された app.bundle.js に新しいコード（GeneratorExit）が入っていることを確かめた）。この引継ぎの更新（文書だけ）は push していない（HAR-008）

- **サンプル `samples/28_generators.py`（利用者「ジェネレーターのサンプルを足してください」）**：`count_down`・`evens` と `next`・`for`・`sum(ジェネレーター式)`。`samples.json` の「Scope / Python」の内包表記の次に「Generators (yield)」。README・マニュアル（日英）の数（28）と一覧、CLAUDE.md の数を直した。`npm test`（518 件）・`coverage:check`・`test:dom`（既存の 27 本・1,917 件は同じ。新しいサンプルは比べる相手なし）は通った。利用者「pushして公開してください」で push（`55bd126`、CI 47516790449 成功）・公開（run 47516913888 成功。公開版の app.bundle.js に 28_generators があることを確かめた）した。この引継ぎの更新（文書だけ）は push していない（HAR-008）

## 2026-12-05（台帳 XR-030：駆動役・書き込みの追跡を共通コアのものにした。HAR-013・014 を写した）

### 今の状態

- **台帳 XR-030（利用者「XR030を進めてください」）**：`src/engine/` の `trampoline.js`・`write-tracking.js` を消し、`drive`・`TrackingRecorder`・`TrackedMap`・`noteHeapWrite` を共通コア（`multilang-core-2026.12.04`、JSInterpreter の ADR-019）から取る。Python の足し分はない
  - 移す前と後で 75 本 × 日英の 150 件のトレース（同一性の形まで）・出力・エラーが同じ（新しい `scripts/compare-traces.mjs`。CppVisualizer の写し）。`compare-tracking` も 75 本同じ
  - 駆動役そのもののテスト 3 つと、わざと壊す確認（mutation）の 3 通り（駆動役 2・`TrackedMap` 1）は共通コアのテストへ移ったので外した。画面が直った（XR-021）ので「上限を 3,000 段にする」の壊し方も外した（もう壊れない。Java と同じ）
  - **深さの上限は 1,000 段のまま**（利用者の判断 2026-12-05）：CPython と同じ（ADR-015 例 1）。画面の最大ステップ数 50,000 のため、止まらない再帰のよくある 8 つの形のうち `RecursionError` で止まるのは 1,000 段で 7 つ・2,000 段で 6 つ・3,000 段で 1 つ。ADR-015・016 に追記
  - CI の参照を `multilang-core-2026.12.04`・`multilang-2026.12.05` に上げた（CLAUDE.md も）。`capture-dom --base-visualizer multilang-2026.11.30.2 --base-core multilang-core-2026.12.01` で 27 本・1,917 件の表示が同じ
- **HAR-013（Cpp-HAR-034、台帳 XR-022）・HAR-014（Cpp-HAR-035、台帳 XR-023）を写した**（文書のテストが止めた）：`command-guard.py` が `while`・`until` の条件の `pgrep -f` と kill に渡す形を止める（Monitor にも）、`mutation-check.mjs` を作業ツリー 4 つで並べる（`PYV_MUTATION_JOBS`）、`protect-production.py` が引用符の中を伏せて区切る。テストに Cpp と同じ例、わざと壊す確認に 5 通り。印を Cpp-HAR-035 に。CLAUDE.md に「3 つの確認を同時に」を 1 行
- 確認：`npm test`（491 件）・`coverage:check`・`test:dom`（変わらない）・わざと壊す確認（mutation、64 通りすべて。4 つ並べた）は通った。3 つ同時で約 5 分
- **push 済み**：`fb04ab8`（`a8bb4fd` の XR-030・HAR-013・014 と引継ぎのコミット）まで。CI 47491406827 は新しいタグで成功。**公開はしていない**（画面の表示は変わらないので急がない。するときは利用者の確認を取る）。この引継ぎの更新（文書だけ）は push していない（HAR-008）
- **台帳**：XR-030・XR-022・XR-023 を済みにした（agentic-coding-notes `4deb88e`。push 済み）

## 2026-12-02（ADR-016（書き込みの追跡）・ADR-017（__hash__・__eq__ のキー）・HAR-012 を push・公開した）

#### 今の状態

- **ADR-016（台帳 XR-019）は `0b4665c` で push・公開済み**（CI 46799932996 成功、手動の実行 46800373368 で公開。公開版の bundle に入っていることを確かめた）。`total(998)` 4.1 秒 → 0.1 秒。台帳 XR-019 に Python の側で直したことを書き、agentic-coding-notes を push した（`77d8f24` まで。CppVisualizer のセッションのコミット `77d8f24` も一緒に出た：利用者の確認を取った。HAR-011 の hook が、push を tail につないだのを止めた）
- **ADR-017（利用者「インスタンスを辞書のキーにしたとき、自分で書いた __hash__・__eq__ が使われない問題をなおして」）**：[adr/ADR-017-user-hash-keys.md](adr/ADR-017-user-hash-keys.md)
  - `values.js`：`userHash`（MRO で `__hash__`・`__eq__` を探す。`__eq__` だけなら unhashable）、索引は利用者の hash ごとに位置の配列を持ち `__eq__` で比べる、各キーの hash を `_hashes` に覚えて呼び直さない。`dict.clear`・`set.clear` は `clearKeys`
  - 辞書の表示（15 組まで）・集合の表示（30 個まで）は全部を評価してから入れる（CPython 3.12 と同じ。`__hash__` を呼ぶ順を line-state が見つけた）
  - `hash()` も利用者の `__hash__`。ふつうのインスタンスの hash の番号を実行ごとに数え直す（`resetObjectKeys`。XR-017 と同じ誤りを、書き込みの追跡の比較が見つけた）
  - テスト：ADR-017 例1〜3（直す前に失敗を確認）、`tests/cases/hash_eq_keys.py`・`error_unhashable_eq.py`、`value-model.test.js` に 1 件。わざと壊す確認（mutation）に 3 通り。マニュアル（日英）の特殊メソッドに `__hash__`、写し 6 つの印を ADR-017 に
  - 確認：`npm test`（492 件）・`coverage:check`・`test:dom`（変わらない）・`compare-tracking`（75 本同じ）は通った。わざと壊す確認（mutation）も 62 通りすべて通った
- **HAR-012（Cpp-HAR-033 の写し）**：コミットしようとしたら、CppVisualizer に HAR-033 が増えていて文書のテストが止めた。[HAR-012](harness/HAR-012-ui-deep-recursion.md)：上限（1,000 段）の深さの止まらない再帰をブラウザで最後まで進め、全タブを開いてエラーがないかを見る `tests/ui-deep-recursion.test.js`（上限を 3,000 段にすると Python でも画面が止まる。台帳 XR-021）。印を Cpp-HAR-033 に上げた。`npm test`（493 件）は通った。`coverage:check`・わざと壊す確認（mutation、63 通り）も通った。ADR-017 と一緒にコミットした
- 引継ぎの文書だけのコミット `4bc50fa` は `0b4665c` と一緒に push 済み
- **push・公開**：`bae59e8`（ADR-017・HAR-012）まで push（CI 46807763515 成功）、手動の実行 46807958483 で公開（build・deploy 成功。公開版の bundle に入っていることを確かめた）。この引継ぎの更新（文書だけ）は push していない（HAR-008）
- agentic-coding-notes：ほかのセッションのコミット 3 つ（XR-020 `f483546`・XR-021 `17b897a`・`fa0f27b`）を、CppVisualizer のセッションの依頼（利用者が伝えた）で push した（`fa0f27b` まで）。XR-021 は田中さんの判断で「上限は 1000 段のまま、画面は共通モジュール化のときに直す」

#### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 台帳 XR-019（深い再帰の記録の時間。直す先は共通コアで、JSInterpreter-core のセッションで）
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから。ADR-015（深い再帰）まで公開済み
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

## 2026-12-01（台帳 XR-013 のこちらの側を直し、Cpp-HAR-028 を写した）

#### 今の状態

- 台帳 XR-013（共有の作業ツリーでの `git add -A`）：`command-guard.py` に CppVisualizer の `bulk_stage_in_other_repo` を写した（[HAR-007](harness/HAR-007-shared-repo-add-all.md)）。このリポジトリの外での `git add -A`・`.`・ディレクトリ・`git commit -a` を止め、名指しの `git add` は通す。テスト（止める 10・通す 7。直す前に失敗を確認）、わざと壊す確認（mutation）に 1 通り、CLAUDE.md に 1 行
- Cpp-HAR-028 を写した（[HAR-008](harness/HAR-008-ci-runs-on-docs.md)。利用者の依頼）：`deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`）、`concurrency` をイベントの種類で分けた。CLAUDE.md に 1 行。文書だけの push（`82fa285`）で CI が走らないことを、Actions の一覧で確かめた
- 確認：`npm test`・`coverage:check`・`mutation:check`（48 通りすべて）は通った。画面に出るものは変えていないので `test:dom` は流していない
- 台帳 XR-013 は Cpp・Java・Py の 3 つが済んだので「済み」にした（agentic-coding-notes `8c041e5`。GoVisualizer のセッションの push で出た）
- CppVisualizer の HAR は Cpp-HAR-030 まで読み、028〜030 を写した。030 は [HAR-009](harness/HAR-009-sibling-tests-skipped-in-mutation.md)（台帳 XR-014 のこちらの側）：わざと壊す確認（mutation）の一時的な作業ツリーから台帳と CppVisualizer が見えず、文書のテストが飛ばされていた。`tests/docs.test.js` が兄弟を git の本体の隣で探す。壊し方を 2 通り足し、直す前に見逃すことを確かめた
- 台帳 XR-014 の項目に「PyVisualizer の側は済み」を書き、agentic-coding-notes に名指しでコミットした（`bc6a3af`。別のプロジェクトのセッションの push で出た）。Cpp・Java・Go の側も済んだので、XR-014 を「済み」にした（agentic-coding-notes `220d362`。push 済み）
- PyVisualizer は `82fa285` まで push 済み（最後の CI は 46575290408 で成功）。この引継ぎの更新のコミットは文書だけなので push していない（HAR-008：次の作業のコミットと一緒に出す）

#### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

## 2026-12-01（ハーネスの計画は済み。すべてコミット・push・公開した）

#### 今の状態

- [harness-plan.md](harness-plan.md) は**済み**（段階 0〜D、3.5・3.6 節。結果は 6 節、記録は [harness/README.md](harness/README.md) の HAR-001〜006）。07 章の要件（C2〜C4・H1〜H4）をすべて満たす
- push していないもの・コミットしていないものはない（最後は `3ea7cc8`。CI は通った）。公開も済み（run 46541992975。公開したサイトで 01・15・27 のサンプルを最後まで実行し、ブラウザのエラー 0 件）
- 印（`.harness/`）は手元にだけある。`src/`・`tests/`・`samples/`・hooks などを変えたら、コミットの前に hook が `coverage:check`・`test:dom`・`mutation:check` を求める（どれも最後に流したときは通った：行 99.7%・27 本 1917 件が同じ・43 通りすべて）
- エンジンの直し（[ADR-014](adr/ADR-014-float-arithmetic-and-not-precedence.md)）：`not` の優先順位、小数の `//`・`%`・`-0.0`・累乗、`'%g'`、`float('inf')`、`sum`・`fsum`、`delattr`、ドット付きのクラスのパターン。公開済み
- 画面のタグは `multilang-2026.11.30.2`（CI と CLAUDE.md）
- CppVisualizer の HAR は Cpp-HAR-027 まで読んだ（026・027 はこちらにすでにあるものを向こうが入れたもの）
- agentic-coding-notes：07 章 2.3 節（`c848130`）、台帳 XR-004・XR-010 を済み、XR-012 を追加（`b5ff85d`）。どれも push 済み

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 台帳 XR-012 の残り（JavaVisualizer の hook の誤り）は **JavaVisualizer のセッションで**直す（ここからは直さない）
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014 の結果。0 にするには glibc の実装を写すしかない。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と多言語化の作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせ、文書を変えるコミットも hook が止める）
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）

（2026-12-01 に引継ぎの文書を作った。それより前の経緯は、報告書・開発計画書の 3 節の表・コミットの履歴を見る）
