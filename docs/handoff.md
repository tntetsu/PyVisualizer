# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-08。共通コアを multilang-core-2026.12.08・JS のエンジンを multilang-lezer-2026.12.08.3 に上げ（jsinterpreter-lezer-fe の依頼）、CppVisualizer の HAR-041（db78139）を HAR-019 として写して、1 つのコミットにした（利用者の決定）。test:dom は 28 本すべて同じ。コミット 3c8c40d を push 済み（利用者「PyVisualizer のリポジトリだけpushしてください」）、CI 47983924452 成功、70 秒。公開した（利用者「公開してください」。run 47985916056、1d73240。build・deploy とも成功、公開の画面は 200。公開の画面でのステップ実行の確認はしていない）。台帳 XR-037 に 1 行足して agentic-coding-notes に 2a94b2e でコミット、台帳の push はしない（jsinterpreter-lezer-fe がまとめて push）。台帳 XR-042 の PyVisualizer の行は、別のセッションが e273bd2 で「直した（3c8c40d。HAR-019）」にし、XR-042 は done（中身を確かめた。こちらで直すことはない）。この引継ぎの更新は 1d73240 でコミット・push 済み。公開の結果を書いた直しは、CLAUDE.md の決まりのコミットと一緒にした。前の作業（36b627f・引継ぎ 622e9c7）は push 済み、CI 47969770497 成功）

### 今の状態

- **CLAUDE.md に決まりを足した**（利用者「はい、入れてコミットしてください」）：「他のリポジトリの参照と更新」の段落の後に「共通コア・JS のエンジンのタグを上げる依頼」。jsinterpreter-lezer-fe から来た、4 つのリポジトリで同じ文面（田中さんが依頼元のセッションで決めた。CI のファイル名だけ deploy.yml に合わせた）。タグの依頼はコミット（このリポジトリと台帳 XR-037）まで尋ねずに進め、共通コアが変わるときは古い・新しい共通コアで止まり方を比べ、push・公開は依頼元のセッションが田中さんの許可を取って名指しの形で行う。CLAUDE.md と引継ぎをコミットした。**push はしない**（依頼元のセッションが田中さんの許可を取って行う）。依頼元にコミットの番号を返した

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

### 次のセッションの最初にやること

1. 重い確認は済み（2026-12-08、利用者の合図のあと 2 つ同時）：`coverage:check` 通過（古い登録 1 件は前からの parse.js のデコレーターの行）。わざと壊す確認（mutation）は変わった 36 通りをすべて見つけた。`test:dom` の印は今のソースと合っている
2. 引継ぎの更新は `8966472` でコミットし、push 済み（利用者「引継ぎをコミットしてください」「push してください」。文書だけなので CI は走らない）。そのあとのこの行の直しはコミットしていない（次の作業のコミットと一緒に出す）
3. **公開した**（利用者「公開してください」。run 47852838811、f6ec129。画面のタグを上げた分で、Python の画面のヒートマップ・ジェネレーターのメモリが変わる）。build・deploy とも成功。公開の画面は 200、配信された app.bundle.js に画面 171f24a の `mv-frame-flow` が入っていることを確かめた。公開の画面でステップ実行しての確認はしていない
4. **台帳 XR-038**（利用者「XR038を進めてください」）：直す先は CppVisualizer の `scripts/check-siblings.mjs`（repos は CppVisualizer だけ）。PyVisualizer の `commit-gate.py` は CppVisualizer の `harness-stamp.mjs check siblings` を呼ぶだけなので、こちらに直すコードはない。CppVisualizer のコードは CppVisualizer で起動したセッションで直す決まり（CLAUDE.md）なので、このセッションでは手を付けていない。あちらが済んだら、commit-gate の止めるときの文言（「画面が変わらないこと」→「認めた違いだけのこと」）を合わせるかを見る。台帳 XR-038 にこのことを書き足し、agentic-coding-notes に `1681fbe` でコミット（利用者「XR-038 の内容を台帳に書き足してコミットしてください」）。push 済み（利用者「台帳を push してください」）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
