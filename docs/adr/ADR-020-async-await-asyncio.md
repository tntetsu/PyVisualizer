# ADR-020: async／await と asyncio — タスクを実行の流れにし、自前のイベントループと仮の時計で CPython と同じ順に動かす

- ステータス: 採用（2026-12-11。★ の 5 点とも推奨の案。田中さん「5 点とも推奨の案で進めてください」）
- 日付: 2026-12-11
- 関係：[ADR-015](ADR-015-evaluator-trampoline.md)（ジェネレーター＋駆動役）・[ADR-018](ADR-018-generators-as-flows.md)（ジェネレーターを流れに。コルーチンの作りの手本）・[ADR-019](ADR-019-interpreter-library.md)（インタープリター単体の版）。
  JSInterpreter の feature/js-lezer の ADR-105（async／await と Promise）・ADR-106 の決定 9〜12（流れと Promise の見せ方）、GoVisualizer の ADR-008（流れ）・ADR-009（ゴルーチンの順・仮の時計）。
  台帳 XR-029（JS の async。済み）。agentic-coding-notes の 06 章 8 節の表（Python の行）

## 背景

`async def`・`await`・async の内包表記は、パーサーが「まだ対応していません」の構文エラーにしている（`parse.js`。開発計画の 4 節で MVP の対象外、[ADR-012](ADR-012-decorators-with-match.md)・library.md の Known Limitations）。

その後、評価器はジェネレーター＋駆動役になり（ADR-015）、ジェネレーター関数は共通コアの `FlowRecorder` の流れとして記録している（ADR-018）。JS のエンジン（feature/js-lezer）は同じ土台の上に、本物の Node と同じ順で動く async／await・Promise・タイマーを作り（ADR-105）、画面は流れの種類ごとの言葉（`generatorFlows.words`）と「待ったまま終わった」の印（`flowEnd`）を持った（ADR-106）。Python に足す前提はそろっている。

CPython 3.12 で確かめたこと（2026-12-11）：

- **async 関数を呼んでも本体は動かない**（JS と違う）。`c = f()` はコルーチン `<coroutine object f at 0x…>` を返すだけで、`await c` で初めて動く。`await コルーチン` は、同じタスクの中で関数を呼ぶのと同じ（待ち行列を通らない。`yield from` と同じ）
- 待ち行列を通るのはタスクだけ。`asyncio.create_task(f())` は作った時には動かず、今のタスクが `await` で止まったときに、作った順に動き出す。`asyncio.run(main())` の `main()` もタスク（`Task-1`）
- `asyncio.sleep(0)` は 1 回だけ待ち行列の後ろに回る。`sleep(秒)` は時刻の順に起きる。`gather(...)` は渡した順にタスクにし、結果は渡した順のリスト
- **タスクの中で捕まえなかった例外は、プログラムを止めない**（Node と違う）。誰も結果を取りに来なければ、後で（タスクが捨てられたときに）標準エラーに `Task exception was never retrieved` と表示する。`await` しなかったコルーチンは `RuntimeWarning: coroutine 'f' was never awaited`
- 関数の外の `await` は `SyntaxError: 'await' outside function`、ふつうの `def` の中は `'await' outside async function`
- 表示：`<coroutine object f at 0x…>`・`<Task pending name='Task-2' coro=<f() running at …:2>>`・`<Task finished name='Task-2' coro=<f() done, defined at …:2> result='aa'>`
- 待っているタスクがあるのに進めるものがない（誰も `set()` しない `Event` を待つ）と、CPython は止まったまま終わらない

## 対象の範囲

| 段 | 入れるもの | 理由 |
|---|---|---|
| **A（必須）** | `async def`・`await`・コルーチン、`asyncio.run`・`sleep`・`create_task`・`gather`、タスクの `done()`・`result()`・`cancel()`・`cancelled()`、`CancelledError`、`asyncio.wait_for`・`TimeoutError` | 入門の教材（「同時に待つと速い」「create_task と await の順」）に要る最小。CPython と出力の順まで比べられる |
| **B（推奨）** | `asyncio.TaskGroup`（`async with`）、`asyncio.Queue`（生産者と消費者）・`Lock`・`Event`、`async with`・`async for`（利用者のクラスの `__aenter__`・`__aexit__`・`__aiter__`・`__anext__`）、`asyncio.as_completed` | Go のチャネル・JS の Promise の例と並べられる。`async with` は TaskGroup・Lock に要る |
| **C（あとで）** | async ジェネレーター（`async def` の中の `yield`）・async の内包表記、`asyncio.wait`・`shield`・`Semaphore`・`Condition`・`timeout()` | 教材での出番が少ない。A・B の作りに乗るので、例が出たら足す |
| **対象外** | イベントループの低い層（`get_event_loop`・`call_soon`・`Future` を直接作る）、`run_in_executor`・`to_thread`・スレッド、ネットワーク（streams）・subprocess、`time.sleep` で本当に待つこと | 1 本の評価器で真似る意味が薄い、またはブラウザでできない |

★ 範囲は「A＋B」（田中さんの決定。JS は基本＋async ジェネレーターまで入れたが、Python の async ジェネレーターは教材での出番が少ない）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-020 例1〜8）。8 件とも、入れる前のコード（`2597cb4`）で失敗することを確かめた。CPython との比較は `tests/cases/async_*.py`（7 本）とサンプル `29_asyncio.py`。

`work(name, n)` は、`print("start", name)`・`await asyncio.sleep(n)`・`print("end", name)`・`return name * 2` の async 関数とする（1 行目が `import asyncio`、3〜7 行目が `work`）。

1. `asyncio.run(main())` の `main` で `r = await asyncio.gather(work("b", 0.1), work("c", 0))` とすると、出力は `start b`・`start c`・`end c`・`end b`、`r` は `['bb', 'cc']`（以前は構文エラー「async def はまだ対応していません」）
2. `t = asyncio.create_task(work("a", 0.2))` の直後の行ではまだ `start a` は出ず、`main` が `await` で止まったときに出る（出力は `made`・`start a`・`end a`）
3. `c = work("x", 0)` は本体を動かさず、`print(c)` は `<coroutine object work>`。`await c` で初めて `start x` が出る
4. 例 1 で `c` のタスクが `end c` を出す所（6 行目）では、`b` のタスクは、5 行目の `await` で待っている流れ `task: work('b', 0.1)`（種類 `async`）で、変数 `name = 'b'`・`n = 0.1` を持つ。メモリのビューの箱の見出しは「タスク work（5 行目で待っている（await））」
5. 例 1 を「人」の単位で進めると、`b` のタスクが 5 行目の `await` で止まる直前にも止まり、次の 1 歩は、待ち行列で次に動く `c` のタスクの 4 行目になる
6. `def h(): await g()` は構文エラー「await は async def の関数の中でだけ使えます」（英語は CPython と同じ `'await' outside async function`）
7. 誰も `set()` しない `Event` を `main` が待つと、「RuntimeError: すべてのタスクが待ったままで、進められるものがありません」で止まる（CPython は終わらない）
8. `bad()` を呼んだだけで `await` しないコルーチンと、`create_task(bad())` で作って結果を取り出さないタスクの `ValueError` は、プログラムの終わりのコンソールに、CPython の標準エラーと同じ文（`Task exception was never retrieved`・`future: <Task finished name='Task-2' coro=<bad()> exception=ValueError('boom')>`・`RuntimeWarning: coroutine 'bad' was never awaited`）と、日本語の説明で出る（`print` の出力とは分けて、`level` が `'warn'`）

## 決定

1. **コルーチン**：`async def` の関数を呼ぶと、引数を結んだだけで本体を動かさずに `PyCoroutine` を返す（ADR-018 の `PyGenerator` と同じ作り。1 呼び出しに 1 つの Trampoline）。`await` は合図で止まり、待つ物が決まったら続ける。`await コルーチン` は待ち行列を通らず、その場で中に入る（`yield from` と同じ）
2. **★ 流れはタスクごと**：`asyncio.run`・`create_task`・`gather` が作ったタスク 1 つを流れ（`kind: 'async'`、名前は `task: work('a', 0.2)`）にし、`await` で止まると `state: 'waiting'`・`wait: 'await'`。タスクの中で `await` したコルーチンは、その流れのコールスタックの上に積む（CPython のタスクのスタックと同じ。本物のデバッガーでも、1 つのタスクの中にコルーチンのフレームが重なる）。流れ 1（`main`）は `asyncio.run` の中で待つ
   - 選ばなかった案：JS と同じく async 関数の呼び出しごとに流れにする（Python では `await` したコルーチンは別に動かないので、流れの数が本物の並行の数と合わなくなる）
3. **自前のイベントループ**（`src/engine/asyncio.js`。評価器の部品を使うので、ADR-013 の `lib/` ではなく `src/engine/` に置いた）：待ち行列（`call_soon` に当たるもの）と、時刻の順のタイマーを持つ。1 回りで、回りの初めに待ち行列にあった物だけを順に動かす（CPython の `_run_once` と同じ）。ホストの Promise・タイマーは使わない（記録は最後まで同期で作る）
4. **★ 仮の時計**（JS の ADR-105 の決定 3・Go の ADR-009 と同じ）：本当には待たない。タイマーは「起きる時刻、同じなら作った順」に動かし、動かすときに時計を進める。`loop.time()` は仮の時計、`time.time()`・`time.monotonic()` は始めの時刻＋仮の時計。長い計算をはさむと本物と順が変わることがある（本物は計算の間も時計が進む）。同じ時刻に起きるタイマーの順に頼る例は、CPython との比較に入れない
5. **★ タスクの中で捕まえなかった例外と、await しなかったコルーチン**：CPython と同じくプログラムは止めない。プログラムの終わりに、出力の欄に CPython の標準エラーと同じ文（`Task exception was never retrieved` と例外、`RuntimeWarning: coroutine 'f' was never awaited`）を、日本語の説明を付けて出す
   - 選ばなかった案：何も出さない（学生が例外を見落とす）・Node のように止める（Python と違う）
6. **進めるものがないとき**：待っているタスクがあるのに、待ち行列もタイマーも空なら、例 7 のエラーで止める（CPython は終わらない。Go のデッドロックの知らせと同じ考え。CPython と違うところとして文書に書く）
7. **「人」の単位の停止点**：`await` で止まる直前にも止める（ADR-018 の決定 4 の `yield`、JS の ADR-105 の決定 9 と同じ）。流れごとの計算は ADR-018 の作りを使う
8. **呼び出しの深さ**：タスクの再開は待ち行列から動くので、深さはタスクの流れの中で数える（JS の ADR-105 の決定 6 と同じ）
9. **★ 画面**：言語プロファイルの `generatorFlows.words` に `async: { ja: 'タスク', en: 'task' }` を足す（メモリのビューの止まっている流れの箱の見出しが「タスク」）。`flowEnd` は JS と同じく、終わったときに `await` で待ったままのタスクに「待ったまま終わった」の印（ジェネレーターは今までどおり印なし）。タスクの値は、ジェネレーターと同じく `valueModel.flowOf` でタスクの流れの番号を返し、メモリのビューが変数からタスクの箱へ矢印を引く（JS の Promise のような「決める流れ」のマスは作らない。Python ではタスクそのものが流れなので）。コルーチンの値は `<coroutine object f>`（アドレスは付けない。ADR-006・018 と同じ）
   - 選ばなかった案：言葉を「コルーチン」にする（Python の用語としては正しいが、待ち行列で動く単位はタスクで、Go の iter.Pull の「コルーチン」とも紛れる）
10. **表示**：`<coroutine object f>`・`<Task pending name='Task-2' coro=<f()>>`・`<Task finished name='Task-2' coro=<f()> result='aa'>`（CPython の位置とアドレスは付けない）。Queue・Lock・Event・TaskGroup は CPython の `repr` からアドレスを除いた形（`<Queue maxsize=2 _queue=[0, 1] tasks=2>`・`<asyncio.locks.Lock object [locked, waiters:1]>` など）。asyncio の組み込みのコルーチンの名前は CPython の `__qualname__`（`Queue.get`・`as_completed.<locals>._wait_for_one` など）
11. **本物との比べ方**：`tests/cases/async_*.py` を出力（順まで）と変数の状態の変化（`tests/line-state.test.js`）で CPython と比べる。CPython 側の `tests/tools/trace_states.py` が、コルーチンの再開を ADR-018 のジェネレーターと同じく扱えるかは、骨組みのときに確かめる。仮の時計の限界（4）に当たる例は比べる例に入れない
12. **async を使わないプログラムのトレースは変わらない**（`scripts/compare-traces.mjs` で前と後を比べる）。共通コアは変えない見込み（変える必要が出たら、田中さんに尋ねて台帳に回す）

## ★ 田中さんが決めたこと（2026-12-11。5 点とも推奨の案）

1. 対象の範囲：A＋B（推奨）／A だけ／A＋B＋C
2. 流れの単位：タスクごと（推奨。決定 2）／JS と同じく async 関数の呼び出しごと
3. 時計：仮の時計（推奨。決定 4）／本当に待つ
4. 捕まえなかった例外・await しなかったコルーチン：終わりに CPython の文を説明付きで出す（推奨。決定 5）／出さない
5. 画面の言葉：「タスク」（推奨。決定 9）／「コルーチン」／「async 関数」（JS と同じ）

## 影響

- サンプルを 1 本足した（`29_asyncio.py`。`gather` で同時に待つ・`create_task` の順・`Queue` の生産者と消費者）。マニュアル（日英）・README（日英）の使える範囲の表と「CPython と違うところ」（仮の時計・進めるものがないときのエラー・終わりの知らせ）
- インタープリター単体（ADR-019）：扱える構文が増えるので、版の決まり（library.md）どおり PATCH の 0.1.2 にした（案では 0.2.0 と書いたが、MINOR は API・トレースの形を前と合わない形に変えたときだけ）。library.md・library.en.md の Known Limitations から async の行を外し（async ジェネレーター・async の内包表記の行を足した）、変更の記録に書いた。トレースの流れの種類に `async` が加わる（JS と同じ名前）。Release は田中さんの確認を取ってから
- 画面：言語プロファイル（このリポジトリの `src/lang/python.js`）の `generatorFlows.words`・`flowEnd`・`flowOf` だけで足りた（画面の作業ブランチは変えていない。このリポジトリで直す）
- 開発計画の 4 節の対象外の一覧に、`async` を ADR-020 で入れたと書いた

## 結果（2026-12-11）

- `src/engine/asyncio.js`：自前のイベントループ（待ち行列・時刻の順のタイマー・仮の時計。`time.time()` なども同じだけ進む）、Future・Task（CPython の `Task.__step`・`__wakeup` と同じ順。取り消しは `cancel()` の数を数え、`wait_for`・`TaskGroup` が取り下げる）、`run`（終わったら残りのタスクを取り消して回す）・`sleep`・`create_task`・`ensure_future`・`gather`（`return_exceptions` も）・`wait_for`（3.12 と同じく、今のタスクを取り消して `TimeoutError` にする）・`as_completed`・`current_task`、`Queue`・`Lock`・`Event`・`TaskGroup`（3.12 の `asyncio.taskgroups` と同じ手順。例外は `ExceptionGroup` にまとめる）。値は、その時の状態の写し（`pySnapshot`）を記録する
- 評価器（`interpreter.js`）：`async def` の関数はコルーチンを返す（本体の作りはジェネレーター関数と同じ `fnBody`）。`await` は `awaitValue`（コルーチンはその場で中に入る。Future は決まるまで止まる）。`async for`・`async with`（自作のクラスの `__aiter__`・`__anext__`・`__aenter__`・`__aexit__` と、Lock・TaskGroup）。`resumeGenerator` に「例外を投げ入れる」を足した。プログラムの終わりに知らせを書く（決定 5）
- 組み込みの例外に `OSError`・`TimeoutError`・`StopAsyncIteration`・`BaseExceptionGroup`・`ExceptionGroup` を足した（`ExceptionGroup` の `str` は CPython と同じ「msg (1 sub-exception)」、`exceptions`・`message` を読める）。`asyncio.CancelledError` などは組み込みの名前にしない（`objects.js` の `MODULE_EXCEPTIONS`）
- 作る中で直した 3 つ：
  - タスクの中で `await` したコルーチン（流れを持たない）は、止まっている間も自分のフレームがタスクのスタックに残るので、再開した時に記録の深さのずらしを数え直すと 1 段深くなった。最初に動いた時のずらしを使う（`tests/debugger.test.js` の ADR-018 の深さのテストが見つけた）
  - 値の写しを、`__type__` のない「クラスの物」にすると、共通コアの写しの共有（SnapshotSharer）が参照のまま残す値と見なし、前のイベントの写しに差し替えた（タスクが終わっても `pending` のまま）。写しに `__type__: 'PySnapshot'` と表示の文字列を列挙される欄として持たせた（変数の状態の比較が見つけた）
  - CPython 側の道具（`tests/tools/trace_states.py`）：コルーチンのフレームもジェネレーターと同じく扱う。Task・Future は PyVisualizer と同じ形の表示にする。`__dict__` を持つ物を中までたどるのは `__main__` のクラスだけにする（asyncio の Queue からイベントループまでたどって終わらなかった）
- 変数の状態の比較（`tests/line-state.test.js`）では、Queue・Lock・Event の待っているタスクの数（`waiters:N`・`_getters[N]`・`_putters[N]`）を両方の側で除いて比べる。CPython はフレームが止まった後（自分が待ちの列に入った後）に状態を見るが、PyVisualizer は止まる前の最後のイベントで見るため
- 同じ理由で、タスクが別のコルーチンを `await` して（その中で）止まっている間に、外側のフレームの変数が指すものが変わる書き方は、変数の状態の比較が合わない（CPython は止まるたび・再開するたびに外側のフレームも見る）。サンプル `29_asyncio.py` は、生産者と消費者を `asyncio.gather` で両方タスクにして、`main` が待っている間に `main` のフレームを見ない形にした
- 始まる前に取り消したコルーチン（`create_task` の直後の `cancel()`・`wait_for(…, 0)`）は、PyVisualizer では一度も実行しない。CPython は例外を投げ入れるときにフレームを作るので、変数の状態の比較では引数が 1 回見える。テストケース `async_edges.py` は、その場面に引数のないコルーチンを使う
- TaskGroup が `__aexit__` で止まっている間の状態（`<TaskGroup tasks=1 cancelling>`）も、同じ理由で変数の状態の比較が合わない。TaskGroup の取り消しの場面は、出力だけを比べるテストケース `output_async_taskgroup_errors.py` に分けた
- カバレッジの抜けを埋めるテストで、TaskGroup が CPython と違うことを見つけて直した：ExceptionGroup にまとめずにそのまま投げ直すのは SystemExit・KeyboardInterrupt だけ（CPython 3.12 の `_is_base_error`）。前は BaseException の派生をすべてそのまま投げ直していた
- `as_completed` にコルーチンを渡したとき、CPython 3.12 は集合（set）に入れてからタスクにするので、タスクが始まる順はメモリの番地しだいで決まらない（手元の 3.12.3 と CI の 3.12 で変わり、CI が落ちた）。PyVisualizer は渡した順に始める。テストケースは先にタスクにして渡す形にした
- 限界：`await` で入れ子にした再帰（`return 1 + await f(n - 1)`）の上限は、CPython より少し深い。CPython は asyncio の中の関数（`run`・`_run_once`・タスクの 1 歩など）のフレームも数えるので `f(990)` の次あたりで `RecursionError` になるが、こちらは数えないので `f(998)` まで動く（Node で確かめた。入れ子のコルーチン 1 段ごとにホストの JavaScript の呼び出しが重なるが、1000 段ではあふれなかった）
