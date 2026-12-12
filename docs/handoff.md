# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-12。async／await と asyncio（ADR-020）を入れて py-interpreter 0.1.2、抜け 2 つと XR-058 を直して 0.1.3 を push・Release・公開した）

### 今の状態

- **インタープリター単体の配布**（利用者の依頼。計画と ADR の案を見せ、利用者「6 項目とも案のとおりで進めてください」）。決定は ADR-019、計画は library-plan.md（7 節：エンジン・共通コアが変わったとき）、使い方は library.md・library.en.md、言語に依存しない手順は multilang-plan.md の 8 節
  - 作ったもの：`src/lib/`（py-interpreter.js・to-json.js・version.js）、`scripts/build-lib.mjs`（--release）・`lib-releases.mjs`（公開のとき Pages の lib/ を Release の版だけに）・`compare-lib-release.mjs`（前の Release と比べる。約 75 秒）・`scripts/lib/unreleased.mjs`（doctor の知らせ）、`scripts/run.mjs`（表の層の上に書き直し。CLI の元。既定は英語）、`lib/example.html`、`tests/library.test.js`（19 件。配布物そのものを Node と Chromium で import）、build.mjs が web/lib/ を作る、deploy.yml に Release の版を取ってくる手順、.gitignore に dist/、harness.test の直下の一覧に lib・dist、わざと壊す確認（mutation）に 7 通り（93 通り）
  - 文書：README（日英）に「ライブラリとして使う」の節と構成の行、ADR の写しの印を ADR-019 に、development-plan の表に 1 行、sources-of-truth に 2 行、CLAUDE.md の構成・コマンド
  - 調べる中で見つけたエンジンの前からの抜け（直していない。library.md の Known Limitations に書いた）：`b"..."` の文面が英語にならない、`except*` が `SpreadElement cannot be evaluated yet` になる、`def f[T]` を黙って受け付ける、整数の `//`・`%` を 0 でしたときの英語の文面が CPython と違う（`division by zero`）。`input()` で読んだ行が出力に入る（画面と同じ。CPython のパイプとは違う）
  - `npm test` 通過。1 回目の重い確認：test:dom は 28 本・1988 件すべて同じ、わざと壊す確認（mutation）は 47 通りすべて見つけた、coverage:check は落ちた（テストが配布物を import するので src/lib/ の行が通っていない扱い）。直したこと：`tests/library.test.js` の振る舞いのテストを配布物とソースの両方で流す（29 件）、to-json.js の既定の表示を簡単にし（入れ物の __repr__ の失敗・例外の __repr__ の失敗・property のテストを足した）。internal-error の 2 行は、カバレッジの道具が通ったと数えるので登録は要らない（一時的な印で、実際には通っていないことを確かめた）。2 回目の重い確認は 3 つとも通った（coverage:check 通過・test:dom は 28 本・1988 件すべて同じ・わざと壊す確認（mutation）は 7 通りすべて見つけた）
  - 利用者「確認が通ったらコミットしてください」「push してください」でコミット 03562dd、名指しの形で push した（2deab62..03562dd）。CI 48734442620 成功（約 100 秒）
  - 利用者「CI が通ったら Release を作ってください」：`build-lib.mjs --release` が「変更の記録に 0.1.0 の行がない」で止まった（変更の記録は `###` の見出しなのに `## ` の節として探していた。テストがなかった）。`changelogHas` に直し、テスト 1 件・わざと壊す確認（mutation）1 通りを足した。変更の記録の日付を 2026-12-11 にした。coverage:check 通過・わざと壊す確認（mutation）は 14 通りすべて見つけた。コミットして名指しの形で push した（利用者「はい、通ったらコミットして push してください」。番号と CI はこの下）
  - 直しは 4cee7c6 で push（03562dd..4cee7c6）、CI 48735901137 成功
  - **Release を作った**（利用者「CI が通ったら Release を作ってください」）：https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.0（--target 4cee7c6、配布物 py-interpreter-0.1.0.js・py-interpreter-cli-0.1.0.mjs。BUILD の commit は 4cee7c6、dirty なし）
  - **公開を実行した**（利用者「Release ができたら公開してください」）：run 48736329001。build・deploy とも成功、「lib/ に 0.1.0 を置いた」。Pages の lib/py-interpreter-0.1.0.js・lib/py-interpreter.js・lib/example.html は 200（Access-Control-Allow-Origin: *）。Chromium で、公開の example.html が表を出す（ok・出力 9・38 行）、example.com から 0.1.0 を import して動く（BUILD 4cee7c6）ことを確かめた。この引継ぎは 2597cb4 でコミット・push 済み（利用者「引継ぎをコミットしてください」「push してください」。文書だけなので CI は走らない）。そのあとのこの行の直しはコミットしていない（次の作業のコミットと一緒に出す）
- **0.1.1：見つけた抜け 4 つを直した**（利用者「4 つとも直して 0.1.1 にしてください」）。コミット dd3385e、push 済み（利用者「はい、push して Release を作り、公開してください」。4cee7c6..dd3385e）、CI 48738249375 成功。Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.1（--target dd3385e、BUILD の commit dd3385e）。公開した（run 48738457256。build・deploy とも成功、「lib/ に 0.1.1, 0.1.0 を置いた（py-interpreter.js は 0.1.1）」）。Pages の lib/ の 4 ファイルは 200、py-interpreter.js は 0.1.1。Chromium で、公開の example.html が 0.1.1 で表を出し、example.com から import すると 0.1.0 は `division by zero`、0.1.1 は `integer division or modulo by zero`（版を固定した URL の中身が変わらない）。この引継ぎは 2597cb4 でコミット・push 済み（利用者「引継ぎをコミットしてください」「push してください」。文書だけなので CI は走らない）。そのあとのこの行の直しはコミットしていない（次の作業のコミットと一緒に出す）
  - 0 で割ったときの文面を演算と型で書き分け（interpreter.js の ZERO_DIV_MESSAGES・builtins.js の divmod・datetime.js の timedelta・messages-en.js。英語は CPython 3.12 と同じ。日本語も「（整数の切り捨て除算）」などを付ける。`7 / 0` は従来どおり）、`b"..."` の英語、`except*`・型引数（def・class の `[T]`）を「まだ対応していません」に（parse.js）
  - テスト：ADR-010 例6・7（直す前の 4cee7c6 の src/engine で失敗することを確かめた）、tests/cases/error_zero_*.py 8 本（CPython と比較）、わざと壊す確認（mutation）2 通り（96 通り）。ADR-010 に追記、ADR-019・development-plan の行を直した
  - 版を 0.1.1 に（src/lib/version.js、library.md・library.en.md の変更の記録と Known Limitations、README・example.html の URL）。`npm test` 574 件通過。重い確認 3 つとも通った（coverage:check・test:dom は 28 本・1988 件すべて同じ・わざと壊す確認（mutation）は 49 通りすべて見つけた）
  - push・Release（py-interpreter-v0.1.1）・公開は、田中さんの確認を取ってから

### 次のセッションの最初にやること

1. 済み：0.1.1・0.1.2・0.1.3 の Release と公開。次の作業は田中さんの指示を待つ（Java・C/C++・Go への写しは multilang-plan.md の 8 節が出発点）
2. **JavaVisualizer への写しの計画の案を書いた**（利用者「JavaVisualizer にも同じ配布を写す計画を書いてください」）。JavaVisualizer では計画のファイルを足しただけ（別のセッションのコミットしていない docs/handoff.md には触れていない）。田中さん「はい、JavaVisualizer に置いてください」で ../JavaVisualizer/docs/library-plan.md に置き、「はい、JavaVisualizer にコミットしてください」でコミット 0e06d83（JavaVisualizer の main。push していない。push と ADR-017・実装は JavaVisualizer のセッションで行う（田中さんと合意）。docs.test は 10 件通過）。まだ決まっていないこと：3 節の決めごと（コンパイルエラーは syntax-error で error.type が CompileError・英語は誤りの欄から作る・long はいつも {type:'long'}・String に id/ref・repr(value, result)・env に宣言の型 types）でよいか。実装は JavaVisualizer で起動したセッションで行う
3. **async／await と asyncio（ADR-020）を実装し、コミット 596fc04 にした（田中さん「はい、コミットしてください」）。push した（田中さん「はい、push してください」。2597cb4..596fc04、10d9b6d も一緒に出た）。CI 48813290813 は落ちた（tests/cases/async_taskgroup.py の変数の状態：CPython 3.12 の as_completed はコルーチンを集合に入れてからタスクにするので、始まる順が番地しだい。手元と CI で違った）。テストケースを先にタスクにして渡す形に直し、ADR-020 の結果に書いた。npm test 641 件・coverage:check 通過。直しはコミット 6c85e51、名指しの形で push した（田中さん「コミットし、そのコミットを名指しして main に push して」。6dcd298..6c85e51。その前にほかのセッションの文書のコミット c85e831・6dcd298 が push 済みだった）。CI 48907589731 成功。**Release を作った**（田中さん「CI が通ったら Release を作って公開してください」）：https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.2（--target 6c85e51、BUILD の commit 6c85e51、dirty なし。作る前に compare-lib-release.mjs で 0.1.1 と比べ、違いは async の 11 本と import の一覧の 1 本だけ（208 件中 24 件、ja・en）。**公開を実行した**：run 48907945473。build・deploy とも成功、「lib/ に 0.1.2, 0.1.1, 0.1.0 を置いた（py-interpreter.js は 0.1.2）」。Pages の lib/ の 0.1.2・py-interpreter.js・0.1.1・example.html は 200、py-interpreter.js は 0.1.2。公開の 0.1.2 を取ってきて import すると、async のプログラムが動く（BUILD 6c85e51）。公開の画面に 29_asyncio がある**（2026-12-11。利用者「ADR の案と対象の範囲の案を書いてください」→「5 点とも推奨の案で進めてください」：範囲 A＋B・流れはタスクごと・仮の時計・捕まえなかった例外は終わりに CPython の文面＋日本語の説明・画面の言葉「タスク」）
   - 作ったもの：`src/engine/asyncio.js`（イベントループ・Future・Task・gather・wait_for・as_completed・sleep・Queue・Lock・Event・TaskGroup）、interpreter.js（async def・await・async for・async with・コルーチン）、parse.js（置き場所の構文エラー。async ジェネレーター・async の内包表記は「まだ対応していません」）、objects.js（ExceptionGroup など）、values.js・builtins.js・messages-en.js・modules.js・lang/python.js、サンプル `29_asyncio.py`、tests/cases/async_*.py 7 本、ADR-020 の例 1〜8（2597cb4 で失敗を確かめた）、parse.test、trace_states.py の正規化。写しの文書（README・manual・library・development-plan・CLAUDE.md）の印を ADR-020 に。版は 0.1.2（PATCH）
   - 重い確認 1 回目（田中さん「はい、3 つとも流してください」）：test:dom は 28 本・1988 件すべて同じ（29_asyncio は新しいので比べていない）、わざと壊す確認（mutation）は 47 通りすべて見つけた、coverage:check は 56 行の抜けで落ちた
   - 抜けを埋めた：tests/cases/async_edges.py（取り消し・gather・wait_for(…, 0)・Queue・Lock の取り消し・async with／for の誤り）、tests/cases/output_async_taskgroup_errors.py（TaskGroup の取り消し・BaseException。出力だけを比べる）、value-model.test.js にまだ対応していない使い方 1 件。interpreter.js の callMethodG の届かない行を消した
   - その中で、TaskGroup の CPython とのずれを見つけて直した（まとめずにそのまま投げ直すのは SystemExit・KeyboardInterrupt だけ）。ADR-020 の「結果」に、見る時点の違い 2 つとこの直しを書いた
   - わざと壊す確認（mutation）に async の 3 通りを足した（1 回りで動かす数・TaskGroup の BaseException・再開のときの深さのずらし）
   - 2 回目：test:dom は 28 本・1988 件すべて同じ。わざと壊す確認（mutation）は「1 回りで途中で入った物まで動かす」を見逃したので、tests/cases/async_stop_order.py を足して見つけるようにした（CPython と比べて確かめた）。coverage:check 通過。3 つの印とも今のソースと合う
   - 前からの抜けを見つけた（直していない）：値を書かない `yield`（`yield` だけ）が構文エラー（invalid syntax）になる。`SystemExit` の `.code` がない。田中さんに伝える
   - 済み。この行の直しはコミットしていない（次のコミットと一緒に出す）
5. **抜け 2 つと XR-058 を直した（コミット 2d5f10a、push 済み）**（田中さん「公開を確かめたら、抜け 2 つと XR-058 も直してください」）
   - 値を書かない文の `yield`（`yield` だけの行）を扱う（parse.js。ADR-018 に追記、tests/cases/generator_bare_yield.py）
   - `SystemExit` の `code`（builtins.js。ADR-011 に追記、tests/cases/exit_code.py）
   - XR-058：scripts/compare-lib-release.mjs のハッシュをイベントごとに（traceHash。library.test.js に 1 件）
   - わざと壊す確認（mutation）に 3 通り。`npm test` 646 件通過。重い確認 3 つとも通った（coverage:check・test:dom は 29 本・2059 件すべて同じ・わざと壊す確認（mutation）は 27 通りすべて見つけた）
   - 田中さん「確認が通ったらコミットして push してください」「CI が通ったら 0.1.3 の Release を作って公開してください」：版を 0.1.3 に上げた（version.js・library.md／en の変更の記録・README・example.html）。coverage:check・test:dom を流し直して通った（test:dom は 29 本・2059 件すべて同じ）。コミット 2d5f10a（mutation の印を取り直してから）、名指しの形で push した（6c85e51..2d5f10a）。CI 48909623813 成功。**Release** https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.3（--target 2d5f10a、BUILD の commit 2d5f10a）。**公開** run 48909874230：build・deploy とも成功、「lib/ に 0.1.3, 0.1.2, 0.1.1, 0.1.0 を置いた（py-interpreter.js は 0.1.3）」。Pages の lib/ は 200、公開の py-interpreter.js を import すると 0.1.3 で、`yield` だけの行と SystemExit.code が動く。この引継ぎは田中さん「公開を確かめたら引継ぎをコミットしてください」でコミット 3488fa4。田中さん「引継ぎを push してください」のときには、ほかのセッション（CppVisualizer から）がその上に docs/multilang-plan.md のコミット 333b3f2 を足して push 済みで、3488fa4 も一緒に main に出ていた（push は要らなかった）。いま手元と origin/main は同じで、コミットしていない変更は、この行の直しだけ。0.1.2 の Release と比べると、違いは exit_code・generator_bare_yield の 4 件だけ（212 件中）。台帳 XR-058 を done にした（agentic-coding-notes 8077fee。push していない）
4. **ほかのセッションの文書のコミット**：10d9b6d（JavaVisualizer から）・c85e831・6dcd298・333b3f2（CppVisualizer から。multilang-plan.md の 8 節）。どれも push 済み。10d9b6d（docs/multilang-plan.md の 8 節に Java で決めたことと気をつけることを足した。文書だけ。push していない）。このセッションのコミットではない。「compare-lib-release.mjs が大きいトレースで落ちる（PyVisualizer の道具も同じ書き方）」とあるので、PyVisualizer の道具も直すかを田中さんに尋ねる（台帳 XR-058 になった）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
