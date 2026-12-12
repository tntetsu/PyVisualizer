# ADR-018: ジェネレーター（yield・next・ジェネレーター式）。ジェネレーター関数は実行の流れとして記録する

- ステータス: 採用（2026-12-05、田中さん「XR028を進めてください」。ジェネレーター式は「遅延評価だけ（流れにしない）」も田中さんの判断）
- 日付: 2026-12-05
- 関係：台帳 XR-028（GoVisualizer の ADR-008 の 2 の写し）。[ADR-005](ADR-005-python-basic-extensions.md) の例 3・[ADR-011](ADR-011-common-beginner-features.md) の例 5 を変える

## 背景

`yield` は未対応で（[ADR-012](ADR-012-decorators-with-match.md)）、ジェネレーター式はその場で全部計算したリストにしていた（ADR-005）。`map` も作ったときに関数を全部呼んでいた（ADR-011）。評価器がジェネレーター＋駆動役になった（[ADR-015](ADR-015-evaluator-trampoline.md)）ので、評価を途中で止めて、あとで続けられるようになった。

GoVisualizer の ADR-008（2026-12-04）は、ゴルーチンとジェネレーターを「実行の流れ」としてトレースに記録し（`flow`・`flows`。台帳 XR-026）、画面の各ビューが流れを描く（台帳 XR-027）。ジェネレーターは、動いている間は `next()` を呼んだ側のスタックの上につなげ、`yield` で止まっている間は、止まっている流れとして変数を持つ。Python のジェネレーターも同じ形で記録する。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-018 例1〜4）。4 件とも、入れる前のコード（`b7c48dc`）で失敗することを確かめた（例 2 は、下の 4 の「人」の停止点を足さない形でも失敗する）。CPython との比較は `tests/cases/generators_*.py`・`tests/cases/error_generator_*.py`。

`count_up(n)` は、`i = 0`・`while i < n:`・`yield i`・`i += 1` の関数とする（1〜5 行目）。

1. `g = count_up(3)` のあと、`print(next(g), next(g))` は `0 1`、`print(list(g))` は `[2]`、`sum(count_up(4))` は `6`（以前は構文エラー「まだ対応していません」）
2. `g = count_up(2)`・`print(next(g))`・`print(next(g))` を「人」の単位で進めると、1 回目の `next(g)` の中で 2 行目（2 回）・3 行目・4 行目に止まり、その間のコールスタックの一番上は `count_up`。2 回目は `yield` の後の 5 行目から続く
3. `yield` で止まっている間（上の 10 行目）、ジェネレーターは `gen: count_up(2)` という止まっている流れで、変数 `n = 2`・`i = 0` を持つ
4. `x = yield total` の関数に `a.send(5)`・`a.send(3)` を送ると `5 8`。ジェネレーター式 `(c for c in "ab")` は `next()` で `a`・`b` を返し、3 回目は `StopIteration`
5. （ADR-005 例 3 を変えた）`print((x * 2 for x in range(3)))` は `<generator object <genexpr>>`（以前は `[0, 2, 4]`）。CPython はこの後に ` at 0x…` を付ける
6. （ADR-011 例 5 を変えた）`map(show, [1, 2])` に渡した `show` は、`list()` で値を取り出すときに呼ばれる（CPython と同じ。以前は `map()` を呼んだときに全部呼んでいた）

**追記（2026-12-07、台帳 XR-040。JSInterpreter の feature/js-lezer で JS 側を直したものと同じ抜け）**：テストは `tests/adr-examples.test.js`（ADR-018 例7〜9）。3 件とも、直す前のコード（`9934c62`）で失敗することを確かめた。`gen()` は、`i = 0`・`while i < 3:`・`yield i`・`i += 1` の関数とする（1〜5 行目）。

7. `for v in gen():`・`print(v)` を「人」の単位で進めると、`print(v)` の行（8 行目）には 1 回に 1 度だけ止まる（直す前は毎回 3 度。ジェネレーターを使わない `for` と同じになった）
8. `def f(g): return next(g)` を作り、`a = next(g)`・`b = f(g)`・`c = next(g)` と進めると、`f` の中から再開した回も `while i < 3`（3 行目）に止まる（直す前は止まらなかった）
9. `outer()` が `yield from inner()`（6 行目）で `inner()` の `yield 1`・`yield 2` に任せている間、止まっている `gen: outer()` の流れの行は 6 行目（直す前は内側の `yield` の行の 2・3 行目）。本物のデバッガーと同じ

## 決定

1. **ジェネレーター関数**：本体に `yield` のある関数（`analyzeScope` が見つける）を呼ぶと、引数を結んだだけで、本体を動かさずに `PyGenerator` を返す。本体は駆動役（共通コアの `Trampoline`）に載せ、`next()`・`send()`・`for` が `yield` まで進める。`yield from` は、送られた値を内側のジェネレーターに渡し、その戻り値を式の値にする
2. **実行の流れとして記録する**（GoVisualizer の ADR-008 の 2）：最初のジェネレーターを作ったときに、プログラムの本体を流れ 1（`main`）にし、各ジェネレーターを流れ（`gen: 関数名(引数)`、`kind: 'generator'`）にする。進めている間は、呼んだ側のスタックの上につなげ（`joinedTo`・`base`）、`yield` で止まると切り離して、その時の変数（`vars`）を持たせる。流れの記録は GoRecorder の写し（`src/engine/flows.js` の `PyRecorder`。共通コアへ移すまで各言語に置く。台帳 XR-026）。ジェネレーターを使わないプログラムのトレースは変わらない
3. **ジェネレーター式は流れにしない**（田中さんの判断）：遅延評価だけにする（作ったときに最初の `for` の反復できる物だけを評価し、値を取り出すたびに 1 つ進める）。`sum(x for x in xs)` のようなよくある使い方で、画面の全部のビューが流れの表示に切り替わるのを避けるため。フレームは作らず、進めている所のフレームの中で記録する
4. **「人」の単位の停止点**：共通コアの計算は、enter と対の exit の間のイベントを 1 つの流れのものとして見るので、流れが入り混じると、まだ終わっていないジェネレーターの `while` の条件や、`yield` の式文で止まらない。流れがあるトレースでは、流れごとに取り出したイベントの列でも計算して足し、ジェネレーターが `yield` で止まる直前にも止める（`PyDebugger._getHumanIndices`）
   - **追記（2026-12-07、台帳 XR-040）**：全体の計算からループの条件（`condLoop`・`forLoop`）を外し、流れごとの計算に任せる（全体の計算はループの範囲の同じ深さの exit を拾うので、ジェネレーターの `while` の範囲にはさまる main の式にも止まっていた。例 7）。流れごとの計算では、深さをその流れのイベントの入れ子で数え直す（再開した所の深さは再開した側で決まり、止まる前と違うことがある。例 8）
5. **`map`・`filter`・`zip`・`enumerate` も遅延にする**：値を取り出すときに関数を呼ぶ（CPython と同じ）。別の関数の中で取り出すと、評価器が渡す呼び出しの深さ（作った所のもの）と記録の深さがずれるので、記録器が進めている所に合わせてずらす（`PyRecorder.shift`、組み込み関数からの呼び出しの深さ）。ジェネレーター関数を作った所と違う深さで `next()` するときも同じ。どのサンプル・テストケースでも、各イベントの呼び出しの深さとコールスタックの長さが合う（`tests/debugger.test.js`）
6. **CPython と同じ約束**：動いているジェネレーターの `next()` は `ValueError`、始まる前の `send(値)` は `TypeError`、ジェネレーターから漏れた `StopIteration` は `RuntimeError`（PEP 479）、`return 値` は `StopIteration.value`、`close()` は中に `GeneratorExit` を投げる。`lambda`・内包表記の中の `yield` と、関数の外の `yield` は構文エラー（`lambda` の中は「まだ対応していません」）
7. 表示：`<generator object 関数名>`（アドレスは付けない。インスタンスと同じ。ADR-006）。言語プロファイルの `valueModel.flowOf` が、ジェネレーターの値から流れの番号を返す（メモリのビューが、止まっている流れの箱へ矢印を引くため）
8. **（追記 2026-12-07、台帳 XR-040）`yield from` で止まった外側の流れの行**：共通コアの `FlowRecorder` は、止まった流れの行を最後のイベントの行から取るので、`yield from` で内側に任せて止まった外側も内側の `yield` の行になっていた。評価器が `yield from` の合図（`YieldSignal` の `loc`）に `yield from` の場所を持たせ、ジェネレーターが止まるときに流れの物の `pausedAt` に書き、`PyRecorder.switchFlow` が切り替える間だけその行を最後のイベントの行として読ませる（例 9。JSInterpreter の feature/js-lezer の ADR-106 の決定 11 と同じ。共通コアは変えない）

## 影響と限界

- 変数の状態の比較（`tests/line-state.test.js`）：CPython 側（`tests/tools/trace_states.py`）は、ジェネレーターのフレームを再開するたびに変数を報告し直さない。こちら（`stateChanges`）は、流れが切り替わる直前と、`for` の本体を終えて次の値の取り出しで関数を呼ぶ直前（遅延の `map`）を確かめる時点に足し、別の関数の中で進めるジェネレーター式の中は見ない（CPython の `<genexpr>` のフレームに当たる）
- **画面で足りないもの**（JSVisualizer の作業ブランチ。台帳 XR-031）：メモリのビューは、止まっている流れの箱をメモリが C の形の言語でだけ描くので、Python では出ない。箱の見出しは「コルーチン」（Go の iter.Pull の言葉）。状態のビューは、終わったときに止まったままの流れを「リーク」と書くが、Python では途中までしか使わないジェネレーターはふつうのこと
  - **追記（2026-12-05、直した。JSVisualizer `14106a4`・PyVisualizer `892073f`）**：言語プロファイルに `generatorFlows: { word: ジェネレーター, leak: false }` を足した（流れの種類は Go の iter.Pull も `generator` で区別できず、Go では stop しないとリークなので、言語で選ぶ。省くと Go の表示のまま）。メモリのビューは、`yield` で止まっている間、ジェネレーターの箱（「ジェネレーター count_up（8 行目の yield で止まっている）」と変数のマス）を描き、`g` から矢印を引く。終わったときに止まったままのジェネレーターに「リーク」と書かない。
    画面の比較（CppVisualizer の `check-siblings.mjs --all`、比べる相手 `multilang-2026.12.05`）：Python 版は `28_generators` の 4 件だけが変わった（意図どおり）。JS 版・Java 版はすべて同じ。GoVisualizer の `test:dom` もすべて同じ（iter.Pull の箱は「コルーチン」のまま）
- ジェネレーター式・遅延の `map` などは、別の関数の中で取り出されると、その関数のフレームの中の式として見える（自分のフレームを持たないため）
- 文書（README・マニュアル）の「CPython と違うところ」から、ジェネレーター式と `map` の 2 行を外した

## 追記（2026-12-12）：値を書かない文の yield

`x = yield`（式の中の値のない yield）は扱えていたが、`yield` だけの行（文の yield）は構文エラー（invalid syntax）になっていた。Lezer は文の `yield` にも幅 0 のエラーノードを作るので、式のときと同じく誤りとみなさないようにした（`src/engine/parse.js`）。テストは `tests/cases/generator_bare_yield.py`（CPython と比べる。直す前は構文エラーで失敗した）
