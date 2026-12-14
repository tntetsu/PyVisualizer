# ADR-048: スレッド（threading）— 扱う範囲と見せ方

- ステータス: 採用（2026-12-14。田中さんが ★1〜★8 を勧める案（案 a）のとおりに決めた。段階 1 は 2026-12-15 に作った（下の「段階 1 で決めたこと」）。段階 2 も 2026-12-15 に作り、★9・★10 は案 a に決めた（下の「段階 2」））
- 日付: 2026-12-14（段階 1：2026-12-15）
- 台帳: XR-053（スレッドを Java・Python・C++ にも足すかを決める）。**田中さんの決定（2026-12-14）**：C++ と Python の両方で扱う。C++ を先に作り、Python は C++ が済んでから、Java と C++ を手本に作る（C++ は 12-14 に段階 1〜3 を公開した）
- 関係：[ADR-015](ADR-015-evaluator-trampoline.md)（ジェネレーター＋駆動役。段階 1 の前に、取り出したメソッドの呼び出しも駆動役の上で動くように直した：ADR-015 の追記）・[ADR-018](ADR-018-generators-as-flows.md)（流れ）・[ADR-020](ADR-020-async-await-asyncio.md)（asyncio：自前のイベントループと仮の時計）・[ADR-013](ADR-013-more-modules.md) の `time.sleep`（仮の時計）。
  手本：JavaVisualizer の ADR-023 と `src/engine/threads.js`（スケジューラー）・`src/engine/race.js`（ベクトル時計。GoVisualizer の写し）、CppVisualizer の ADR-048（★1〜★6 は案 a で決まった）

## 背景

いまは `import threading`・`import queue` が `ModuleNotFoundError`、`import concurrent.futures` が「ドットを含むモジュールの名前はまだ対応していません」の構文エラーで止まる。`time.sleep()` は待たずに仮の時計を進めるだけ（ADR-013）。

土台はそろっている：評価器はジェネレーター＋駆動役（ADR-015）なので、どの式の途中でも止まって、ほかの流れへ移り、あとで続けられる。流れは共通コアの `FlowRecorder` で記録し（ADR-018）、asyncio はタスク 1 つを流れ 1 本にした自前のイベントループと仮の時計で、すでに CPython と同じ順に動いている（ADR-020）。Java はこの形でスレッドを段階 1・2 まで作った（ADR-023）。

Python に固有のことは **GIL**（グローバルインタープリターロック）。CPython 3.12 では、ふつうの書き方の `count += 1` で値がほとんど失われない（下の表）。見せたいものが Go・Java・C++（値が失われる・未定義動作）と違う。

### 本物（CPython 3.12.3、手元の比べている版）で確かめたこと（2026-12-14）

**1. 2 つのスレッドで数を足す**（`a.start(); b.start(); a.join(); b.join()`。各 5 回実行）

| ループの本体（`global count`） | 回数（1 スレッドあたり） | 結果（期待は 2 倍） |
|---|---|---|
| `count += 1` | 1000・10 万・100 万 | 15 回とも失われない |
| `tmp = count` ／ `count = tmp + 1`（2 行に分ける） | 1000・10 万・100 万 | 15 回とも失われない |
| `c.n += 1`（属性）・`d['k'] += 1`（辞書）・`inc()`（関数の中で `count += 1`） | 10 万（`sys.setswitchinterval(1e-6)` でも） | 失われない |
| `count += 1`・`c.n += 1` | 10 万、`setswitchinterval(1e-6)` | 失われない |
| `tmp = count` ／ `f()`（何もしない関数）／ `count = tmp + 1` | 10 万 | 5 回のうち 2 回失われた（191516・195469） |
| 同じ | 10 万、`setswitchinterval(1e-6)` | 5 回とも約 35 % 失われた（127237〜133962） |
| `tmp = count` ／ `print(end='')` ／ `count = tmp + 1` | 10 万 | 5 回とも失われた（100000〜179422） |
| `tmp = count` ／ `time.sleep(0)` ／ `count = tmp + 1` | 1000 | ほぼ半分が失われた（1000〜1001 ／ 2000） |

- 切り替えの間隔は `sys.getswitchinterval()` = 0.005 秒。ただし 3.12 の CPython は、間隔が来ても**どの命令の後でも切り替えるのではなく、関数の呼び出しの入口やループの戻りなど決まった所でだけ切り替える**（入出力・`time.sleep` では GIL を手放す）。そのため、読みと書きの間に関数の呼び出し・入出力がなければ、間隔を 1 マイクロ秒にしても失われなかった（上の表からの読み取り。CPython の実装の細部で、言語の約束ではない）
- 言語としては `count += 1` はスレッドに安全ではない（Python の FAQ「What kinds of global value mutation are thread-safe?」：`L.append(x)`・`D[x] = y` などの 1 つの操作は GIL で安全、`i = i + 1`・`D[x] = D[x] + 1` は安全でない）。**GIL のない free-threaded 版（3.13t 以降、PEP 703）では失われうる**（この環境に 3.13t がないので確かめていない）

**2. 名前・順・終わり方**

- スレッドの名前は作った順に `Thread-1 (w)`・`Thread-2 (w)`（1 から数え、括弧に `target` の関数の名前。Java は `Thread-0` から）。`main` は `MainThread`。`repr` は `<Thread(Thread-1 (w), initial)>`・`<Thread(Thread-1 (w), started 139768998225600)>`
- `start()` は待たない。`join()` を忘れると、`main` は結果を待たずに先へ進む（`print("main sees", results)` が `main sees []`、そのあと `worker 0`・`worker 2`・`worker 1` と順が実行ごとに変わる）
- **`main` が終わっても、daemon でないスレッドが終わるまでプログラムは終わらない**（Java と同じ。Go・C++ と違う）。**daemon のスレッドは、そのとき途中でも打ち切られる**（`tick 0〜2` の後 `main done` で終わり、`tick 3` は出ない。終わりのコードは 0）
- `main` が捕まえない例外で終わっても、daemon でないスレッドは最後まで動く（トレースバックの後に `worker done` が出て、終わりのコードは 1）
- スレッドの中の捕まえない例外は、標準エラーに `Exception in thread Thread-1 (bad):` とトレースバックを出し、そのスレッドだけが終わる。`main` は続き、終わりのコードは 0（`threading.excepthook`）

**3. 誤り**

- **デッドロック**（2 つの `Lock` を逆の順で取る）：止まったまま返らない。Ctrl-C で `main` の `join()` に `KeyboardInterrupt` が出るが、終わりの処理で daemon でないスレッドをまた待つので、それでも終わらない（SIGKILL が要った）
- **同じスレッドが `Lock` を 2 回 `acquire()`**：止まったまま（`Lock` は入り直せない。`RLock` は入り直せる）
- **`release()` を忘れる**：スレッドが `Lock` を持ったまま終わっても何も出ない（`Lock` には持ち主がなく、ほかのスレッドが `release()` してもよい）。次にほかのスレッドが `acquire()` すると止まったまま
- **誰も `set()` しない `Event` を daemon でないスレッドが待つ**：`main` の出力は全部出るが、終わりの処理で止まったまま
- 文面：持っていない `Lock` の `release()` は `RuntimeError: release unlocked lock`、`RLock` は `RuntimeError: cannot release un-acquired lock`、鍵なしの `Condition.wait()` は `RuntimeError: cannot wait on un-acquired lock`、`start()` 前の `join()` は `RuntimeError: cannot join thread before it is started`、2 回目の `start()` は `RuntimeError: threads can only be started once`。`acquire(timeout=0.01)`・`acquire(blocking=False)` は取れなければ `False`
- `repr`：`<unlocked _thread.lock object at 0x…>`・`<locked _thread.RLock object owner=… count=2 at 0x…>`・`<threading.Event at 0x…: unset>`・`<threading.Semaphore at 0x…: value=2>`・`<Condition(<unlocked _thread.RLock object owner=0 count=0 at 0x…>, 0)>`

**4. ThreadPoolExecutor と queue**

- プールのスレッドの名前は `ThreadPoolExecutor-0_0`・`ThreadPoolExecutor-0_1`（2 つ目のプールは `-1_0`）
- `submit` したタスクの例外はその場では何も出さず、`result()` が投げる。`map` は渡した順の結果
- **`shutdown()` を忘れても、プログラムは終わる**（3.9 から、終わりの処理がプールのスレッドを待って閉じる）。Java の ★8（`shutdown()` を忘れると終わらない）に当たる誤りは Python にはない
- `queue.Queue().get(block=False)` は空なら `queue.Empty`

## 決定（★は田中さんが決めた所。2026-12-14、すべて案 a）

### ★1 扱う範囲（段階に分ける）

| 段階 | 扱うもの | 理由 |
|---|---|---|
| 1 | `threading.Thread`（`target`・`args`・`kwargs`・`name`・`daemon`、`Thread` を継いだクラスの `run`）、`start`・`join`・`join(timeout)`・`is_alive`・`name`・`daemon`、`current_thread()`・`main_thread()`・`active_count()`、`Lock`・`RLock`（`acquire`・`acquire(blocking, timeout)`・`release`・`locked`・`with`）、スレッドの中の `time.sleep`（仮の時計）、スレッドの中の捕まえない例外 | 授業と開発の定番（作る・待つ・競合と `Lock`） |
| 2 | `Event`・`Condition`（`wait`・`wait_for`・`notify`・`notify_all`）・`Semaphore`・`BoundedSemaphore`、`queue.Queue`（`put`・`get`・`task_done`・`join`・`Empty`・`Full`。`LifoQueue`・`PriorityQueue` も）、`concurrent.futures.ThreadPoolExecutor`（`submit`・`map`・`shutdown`・`with`）・`Future`（`result`・`exception`・`done`）・`as_completed`・`wait` | 開発でよく使う（2026-12-12 の方針）。生産者と消費者・プールの題材。`concurrent.futures` は、ドットを含む `import` を読めるようにする所から |
| 扱わない | `Barrier`・`Timer`・`threading.local`・`excepthook` の差し替え・`settrace`、`ProcessPoolExecutor`・`multiprocessing`、asyncio とスレッドをつなぐもの（`asyncio.to_thread`・`run_in_executor`）、free-threaded 版の振る舞い | `Timer`・`local` は段階 2 のあとで、例が出たら足す。プロセスは別の話（メモリを共有しない）。`to_thread` は 2 種類の流れが 1 つのプログラムに混ざるので、段階 2 のあとで要るかを決める（ADR-020 の対象外の一覧に入っている） |

- **案 a（勧める）**：上の表のとおり、段階 1 → 2 の順に作る（段階ごとに確かめてコミットし、報告する）
- 案 b：段階 1 だけにする（`queue`・`ThreadPoolExecutor` は扱わない）

### ★2 データ競合の見せ方（本物を正解にできるか）

本物を正解にはできない：CPython 3.12 では `count += 1` はほぼ失われない（上の表で 0 ／ 30 回）が、関数の呼び出しや `print` を間にはさむと失われ、free-threaded 版では GIL がない。**同じプログラムの結果が、書き方の細部と CPython の版で変わる**。Java（`count++` が実行ごとに変わる）とも、C++（未定義動作）とも違う。

- **案 a（勧める）**：**Java・Go と同じ「競合の候補の印」（⚠）**。止まる所だけで切り替える（★4）ので値は失われないが、2 つのスレッドが同期（`Lock`・`join`・`start`・段階 2 の `Queue` など）による「先に起きた」の関係なしに同じ場所を読み書きした組に印を付ける。仕組みは Java の `race.js`（ベクトル時計）を写す。説明は Python の言葉にする（「データ競合の候補：ほかのスレッドが同期なしで読み書きします。今の CPython では GIL のためにたまたま値が失われないことが多いが、言語は約束していません（Lock を使います）」）。値が失われる様子は、★4 の `time.sleep(0)` で見せられる
- 案 b：C++ と同じく、エラーで止める（本物の Python は止まらず、言語としても未定義動作ではないので、本物と違う止まり方になる）
- 案 c：印を付けない（GIL があるので失われないように見え、危なさが伝わらない）
- **本物との比べ方**：同期のない共有の読み書きの結果（`count` の値）は CPython と比べない。印の位置は、決めた例でエンジンのテストにする（Java・Go と同じ。本物の Python には Go の `-race`・C++ の TSan に当たる道具がない）

### ★3 何を「同じ場所の読み書き」に数えるか（Python の FAQ との関係）

- **案 a（勧める）**：**変数（`global`・`nonlocal` で共有したもの）・属性（`obj.n`）・添字（`d[k]`・`a[i]`）の読みと代入**を数える（Go・Java と同じ規則）。**組み込みのメソッドの 1 回の呼び出し**（`results.append(n)`・`d.update(…)`・`L.pop()` など）は、FAQ が GIL で安全と書いている 1 つの操作なので数えない（数えると、Python の授業・開発でふつうに書く「スレッドが結果をリストに `append` する」に印が付き、印が意味を失う）
- 案 b：Java の段階 2 と同じく、コレクションのメソッドの呼び出しも読み書きに数える（FAQ と食い違う）
- 案 c：読んでから書く形（`count += 1`・`d[k] = d[k] + 1`）だけを数える（`x = 1` と `print(x)` の順が決まらない組は見逃す）

### ★4 切り替える順：止まる所だけ（Go・Rust・Java・C++ と同じ）と `time.sleep(0)`

- 動いているスレッドは、止まる所まで動き続ける。止まる所：まだ終わっていない `join`・取れない `Lock`／`RLock`・**`time.sleep`（0 も）**・スレッドの終わり、段階 2 の `Event.wait`・`Condition.wait`・`Semaphore.acquire`・`Queue.get`／`put`・`Future.result`。`start()` は流れを足すだけで切り替えない。止まったら、動ける列（先入れ先出し）の先頭へ移る。いつも同じ順なので、ステップ実行で戻っても同じ
- **`time.sleep(秒)` は仮の時計**：全員が止まったら時計を進め、起きる時刻の順に動かす（Go・Java・ADR-020 と同じ）。今の `time.sleep` が進めている仮の時計（`rt.clockOffset`）と、asyncio の仮の時計を、スレッドのスケジューラーと同じ 1 つの時計にそろえる。**`time.sleep(0)` は動ける列の後ろに回る**（CPython も GIL を手放して譲る。asyncio の `sleep(0)` と同じ）
- こうすると、`tmp = count` ／ `time.sleep(0)` ／ `count = tmp + 1` を 2 つのスレッドで N 回ずつ行うと、いつも N（半分が失われる）になる。CPython も上の表で 1000〜1001 ／ 2000。**値が失われる様子を、設定を足さずに、本物とほぼ同じ結果で見せられる**
- **案 a（勧める）**：上のとおり
- 案 b：CPython に寄せて、`print` などの入出力・関数の呼び出しでも切り替える（本物の切り替えの所に近いが、順が本物と合うわけではなく、ほかの言語とそろわず、ステップ実行で見る順が細かく入れ替わって追いにくい）
- 案 c：式ごとに切り替える設定を画面に足す（Java ADR-023 の ★2 の案 b と同じ。Java も保留している）

### ★5 `main` の終わりと daemon のスレッド

- **案 a（勧める）**：本物と同じ。`main` が終わったら（捕まえない例外で終わっても）、daemon でないスレッドを最後まで動かしてから終わる（Java の 0.1.5 と同じ）。そのとき残っている daemon のスレッドは打ち切り、出力に注意を出す（「daemon のスレッド Thread-3 (w) は、main とほかのスレッドが終わったので途中で止まりました」。C++ の ★5 と同じ考え。`level: 'warn'`）
- 案 b：daemon のスレッドも最後まで動かす（本物と出力が変わる）
- 案 c：注意を出さずに打ち切る（本物と同じだが、なぜ出力が途中で終わったかが分からない）

### ★6 誤りの形（デッドロック・`release()` 忘れ・`join()` 忘れ）

本物は止まったまま返らない（上の 3）ので、何かで終える必要がある。

- **案 a（勧める）**：**Go・Java にそろえる**。誰も動けず、仮の時計で起きるものもないときは「どのスレッドも進めません（デッドロック）」で終え、どのスレッドが何を待っているかを並べる（英語は Java と同じ `deadlock: no thread can proceed (MainThread waits for join Thread-1 (t1); Thread-1 (t1) waits for Lock … held by Thread-2 (t2); …)`）。インタープリター単体では `status: 'runtime-error'`・`error.type: 'Deadlock'`（Go ADR-012・Java ADR-023 の追記と同じ。Python の例外ではないので `try` では捕まえられない）。説明に次を足す：
  - 同じスレッドが持っている `Lock` をもう一度 `acquire()` した：「Lock は入り直せません（同じスレッドで何度も取るなら RLock）」
  - 待っている `Lock` の持ち主がもう終わっている：「Thread-1 (w) が Lock を持ったまま終わりました（release() を忘れていないか。with lock: を使います）」
  - 誰も `set()` しない `Event`：待っているものだけを並べる
- 案 b：asyncio（ADR-020 の決定 6）と同じく `RuntimeError` で止める（Python の例外の形で `try` に見えるが、本物はこの例外を投げない。Go・Java とそろわない）
- **`join()` 忘れはエラーにしない**：本物も止まらず、結果を待たずに進むのが本物の振る舞い。`main` は止まる所まで動くので、`main sees []` が先に出て、そのあとスレッドが動く（本物の 1 行目と同じ）。トレースで「`main` が先に読んだ」ことが見える。`Lock` を持ったままスレッドが終わること自体も、本物と同じくエラーにしない（上の説明で知らせる）
- asyncio の「すべてのタスクが待ったまま」（ADR-020）は `RuntimeError` のまま変えない（決めたこと。違いは文書に書く）
- 本物と同じく、`RuntimeError` の文面（上の 3）は CPython と同じにする

### ★7 asyncio の流れとスレッドの流れの見分け

- **案 a（勧める）**：流れの種類を分ける。スレッドは種類 `thread`、見出しは本物の名前（`Thread-1 (work)`・`ThreadPoolExecutor-0_0`。Java と同じく本物の `name` で、もともと区別できる）。asyncio は今の `async`（見出し `task: work('a', 0.2)`）のまま。言語プロファイルの `generatorFlows.words` に `thread: { ja: 'スレッド', en: 'thread' }` を足し、メモリのビューの止まっている流れの箱の見出しを「スレッド」にする（asyncio は「タスク」）。止まっているスレッドの変数も描く（`flowStacks: true`。Go・Rust・Java と同じ）。画面の「ゴルーチン」の言葉は、Java と同じ `messages` の 3 つのキー（`race-var`・`flow-follow-title`・`memoryview-flow-not-started`）で「スレッド」に差し替える。待ちの説明は本物の名前の短い英語（`join Thread-1 (work)`・`Lock … held by Thread-2 (w)`・`sleep 0.1 s`。Java と同じ形）
- 案 b：見出しに種類の印を付ける（`🧵 Thread-1 (work)`・`⏳ task: …`）。見出しが本物の名前と変わる
- 1 つのプログラムで両方を使うこと（`asyncio.to_thread`）は ★1 で扱わない。スレッドの中で `asyncio.run` を呼ぶ形も段階 1・2 では「まだ対応していません」にする

### ★8 組み込みの関数が呼ぶ関数の中で止まる形（`list(map(lambda t: t.join(), ts))`）

組み込みの側から利用者の関数を呼び戻す所（`map`・`sorted` の `key`・特殊メソッド）は入れ子の駆動役で動く（ADR-015 の決定 4）ので、その中では止まれない（Java の ★5・C++ の ★6 と同じ）。

- **案 a（勧める）**：その中で止まる操作（まだ終わっていない `join`・取れない `Lock`・`time.sleep`）をしたら、「組み込みの関数（map・sorted など）が呼ぶ関数の中では、まだスレッドを止められません（for 文で書き直します）」で止める。止まらずに済む場合（終わっているスレッドの `join`・空いている `Lock`）は動く。`for t in ts: t.join()` と内包表記 `[t.join() for t in ts]`（評価器が自分で回す）は動く
- 案 b：入れ子の駆動役もスケジューラーに乗せる（範囲が大きい）

## 案のまま進める所

- **しくみ**：Java の `threads.js`（スケジューラー。スレッドごとに駆動役を持ち、止まる所で合図を `yield` して切り替える）と `race.js` を写し、`src/engine/threads.js`・`src/engine/race.js` に置く。記録は今の `PyRecorder`（`FlowRecorder` の派生）のまま。asyncio のイベントループ（`asyncio.js`）とは、仮の時計だけを共有する。`with lock:` は評価器が止まる所として扱う（`__enter__` を入れ子の駆動役で呼ばない）
- **流れ 1 の見出し**：今の `main` のまま（asyncio のトレースを変えない）。`threading.current_thread().name` は本物と同じ `'MainThread'` を返す
- **スレッドの中の例外**：出力に、CPython の標準エラーと同じ `Exception in thread Thread-1 (bad):` と最後の行 `ValueError: boom` を `level: 'warn'` で書き（トレースバックの中の行は書かない。ADR-020 の知らせと同じ扱い）、そのスレッドだけが終わる
- **呼び出しの深さ**：スレッドごとに数える（CPython の再帰の上限もスレッドごと）
- **値の見せ方**：`Thread`・`Lock`・`RLock`・`Event` などは、本物の `repr` からアドレスを除いた形（`<Thread(Thread-1 (w), started)>`・`<locked _thread.lock object>`・`<locked _thread.RLock object owner=Thread-1 (w) count=2>`。`owner` は本物では数なので、名前にするかは段階 1 の設計で決める）
- **本物との比べ方**：
  - 出力は、順が同期（`join`・`Lock`・段階 2 の `Queue`・`Event`）で決まる題材は順まで。決まらない題材は Java と同じく名前に `_anyorder` を付けて行を並べ替えて比べる（`tests/oracle.test.js` に足す）。共有する数の結果（★2）は比べない
  - 変数の状態の変化：`tests/tools/trace_states.py` を `threading.settrace` でスレッドごとに広げ、スレッドごとのローカル変数の変化の列を比べる（共有する変数は、割り込みの順で変わるので比べない）。ADR-020 の決定 11 と同じく、骨組みのときに確かめる
- **インタープリター単体**：段階ごとに版を上げる（いつもの手順で、出すのは確認を取ってから）。トレースの `flows`・`races`、`Deadlock` は go-interpreter・java-interpreter と同じ欄の名前・同じ形にする

## 利用者に見える例（作るときに `tests/adr-examples.test.js` に入れ、直す前のコードで失敗することを確かめる）

1. **止まる所だけで切り替える**：`a`・`b` の 2 つのスレッドがそれぞれ `print("A")`・`print("B")` し、`main` が `a.start(); b.start(); print("main waits"); a.join(); b.join(); print("done")` とすると、出力はいつも `main waits`・`A`・`B`・`done`（本物は 3 行の順が変わるので、行を並べ替えて比べる）
2. **競合の候補**：2 つのスレッドが `count += 1`（`Lock` なし）と `with lock: safe += 1` を 3 回ずつ行うと、結果はどちらも 6。`count` には ⚠ が付き、ぶつかった 2 つの行が状態のビューに出る。`safe` には付かない。`results.append(n)` にも付かない（★3）
3. **値が失われる**：`tmp = count` ／ `time.sleep(0)` ／ `count = tmp + 1` を 2 つのスレッドで 3 回ずつ行うと、結果は 3（本物の 3.12 も、多くの回で半分になる）
4. **デッドロック**：2 つの `Lock` を逆の順で取り合うと、「どのスレッドも進めません（デッドロック）。Thread-1 (t1) は Lock（Thread-2 (t2) が持っている）を、…」で終わる。同じスレッドが `Lock` を 2 回 `acquire()` すると、説明に「Lock は入り直せません（同じスレッドで何度も取るなら RLock）」
5. **daemon と `main` の終わり**：daemon のスレッドが `time.sleep(0.02)` をはさんで `tick` を 5 回出し、`main` が `time.sleep(0.05)` の後に `main done` を出すと、出力は `tick 0`・`tick 1`・`tick 2`・`main done`（本物と同じ）と、打ち切りの注意
6. **スレッドの中の例外**：出力に `Exception in thread Thread-1 (bad):`・`ValueError: boom`（`level: 'warn'`）が出て、`main` は続く
7. **asyncio との見分け**：スレッドの止まっている箱の見出しは「スレッド Thread-1 (work)」、asyncio のタスクは今までどおり「タスク work（…）」

## 影響（段階 1 の見込み）

- 新しく：`src/engine/threads.js`・`src/engine/race.js`（Java の写し）、`src/engine/lib/threading.js`
- `src/engine/interpreter.js`：止まる所での合図、`with lock:`、共有する場所の読み書きの知らせ（★3）。中身を書き換えたら `noteHeapWrite()`（台帳 XR-030）は今までどおり
- `src/engine/lib/datetime.js`：`time.sleep` を仮の時計の止まる所にする（スレッドのないプログラムでは今と同じに時計を進めるだけ）
- `src/engine/modules.js`：`threading`（段階 2 で `queue`・`concurrent.futures`）
- `src/lang/python.js`：`generatorFlows.words.thread`・`flowLabel`・`flowStacks`・`messages`
- **画面のタグを上げる**：`messages` の口は JSVisualizer-multilang の `multilang-2026.12.12` から（Java が足した）。このリポジトリの CI は `multilang-2026.12.07.3` なので、段階 1 の前に `VISUALIZER_REF` を上げる（`node scripts/capture-dom.mjs --base-visualizer` で、今の 29 本の画面が変わらないことを確かめる）
- 共通コア：変えない見込み（変える必要が出たら、台帳 XR-053 に書き足してから作業ブランチに足す）
- テスト：`tests/cases/threads_*.py`（出力・スレッドごとの変数の状態）、ADR の例、わざと壊す確認（mutation）の表、`scripts/compare-traces.mjs` でスレッドのないプログラムのトレースが変わらないこと、test:dom
- サンプル：2 つのスレッドの `join` と `Lock` の数え上げ（★2・★4 の `time.sleep(0)` で失われる様子）。段階 2 で `queue.Queue` の生産者と消費者・`ThreadPoolExecutor`
- 文書：library.md 日英（Known Limitations・変更の記録）・README 日英・マニュアル日英（使える範囲の表と「CPython と違うところ」：GIL・止まる所だけで切り替える・デッドロックで止まる・daemon の打ち切りの注意）・開発計画・反映済みの印

## 段階 1 で決めたこと（2026-12-15）

★1 の表の段階 1（`Thread`・`Lock`・`RLock`）を作った。しくみは JavaVisualizer の `threads.js`・`race.js` を写した（`src/engine/threads.js`・`src/engine/race.js`、モジュールは `src/engine/lib/threading.js`）。

### 段階 1 の前に直したこと（ADR-015 の追記）

`obj.m(…)` は、取り出したメソッドを入れ子の駆動役で呼んでいた。メソッドの中で待つ形（`with self.lock:`・`self.helper()` の中の `join`）が ★8 のエラーになり、メソッドの再帰も約 550 段で止まっていた（CPython では動く `self.m(990)` が `RecursionError`）。取り出したメソッドは、元の関数を self 付きで同じ駆動役の上で呼ぶようにした。`with` の `__enter__`・`__exit__` も同じく駆動役の上で呼ぶ（自作の文脈管理の中で待てる）。全サンプル・テストケースのトレースは前と同じ（`scripts/compare-traces.mjs`）。

### 扱うもの

- `threading.Thread`（`target`・`args`・`kwargs`・`name`・`daemon`・`group=None`、`Thread` を継いだクラスの `run`・`super().__init__(…)`）、`start`・`join`・`join(timeout)`・`run`・`is_alive`、属性 `name`・`daemon`（代入できる）、`repr`
- `threading.Lock()`・`RLock()`（`acquire()`・`acquire(blocking, timeout)`・`release`・`locked`・`with`）、`current_thread()`・`main_thread()`・`active_count()`・`enumerate()`
- スレッドが動いているときの `time.sleep`（仮の時計。0 は譲る）
- エラー：CPython と同じ `RuntimeError`（2 回目の `start()`・`start()` 前の `join()`・自分自身の `join()`・動き始めたスレッドの `daemon` の変更・ロックされていない `Lock` の `release()`・持っていない `RLock` の `release()`）、`ValueError`（`blocking=False` と `timeout`・-1 でない負の `timeout`）、`Thread.__init__()` を呼ばずに `start()` したとき

### しくみで決めたこと

- **スレッドを使わないプログラムは今までと同じ**：main の駆動役を 1 回動かすだけ。流れは最初の `start()` で足す。`time.sleep` は、スレッドが動いていなければ今までどおり時計を進めるだけ
- **流れの番号はジェネレーター・タスクと同じ数え方**（`rt.flowCount`）。main の流れ（`main`）は今のまま（asyncio のトレースを変えない）。`threading.current_thread().name` は本物と同じ `MainThread`
- **待ちの説明**は本物の名前の短い英語：`join Thread-1 (work)`・`Lock held by Thread-2 (w)`・`RLock held by …`・`sleep 0.1 s`
- **Lock を手放したら、待っている列の先頭に渡す**（先入れ先出し。本物の順は決まっていないが、ステップ実行で何度戻っても同じ順にする）
- **競合の候補（★2・★3）**：共有する変数（スコープと名前）・インスタンスの属性（インスタンスの `__dict__` にある物。メソッドを引くのは数えない）・リストと辞書の要素（スライスは数えない）の読み書きを知らせる。組み込みのメソッドの呼び出し（`append` など）は知らせない。同期は `start`・`join`・`Lock`／`RLock`。候補の名前は `count`・`self.n`・`d['k']`（式の形）
- **止まっているスレッドの変数も描く**（`flowStacks`）のは、`threading` を使うプログラムだけ（言語プロファイルの `flowStacks` が、最後に実行したプログラムで決まる）。ジェネレーター・asyncio だけのプログラムの見え方は変えない
- **画面の言葉**（`messages`）：「データ競合の候補：ほかのスレッドが同期なしで読み書きする（今の CPython では GIL のためにたまたま値が失われないことが多いが、言語は約束していない）」、流れを追うボタンの説明は「この流れ（スレッド・タスク・ジェネレーター）」、まだ動いていない流れは「{line} 行目で作られ、まだ動いていない」。後ろの 2 つは、これまでジェネレーター・タスクにも Go の言葉（ゴルーチン・go 文）が出ていたのを直した
- **スレッドの値**：`Thread` のインスタンスの属性には利用者が入れた物だけが見え、`repr` は `<Thread(Thread-1 (work), started)>`（本物の ident の数は書かない）。`Lock` は `<locked _thread.lock object>`、`RLock` は `<locked _thread.RLock object owner=Thread-1 (w) count=2>`（本物の `owner` は ident の数なので、スレッドの名前にした）
- **知らせ**：スレッドの中の捕まえなかった例外は、出力に `Exception in thread Thread-1 (bad):` と `ValueError: boom` を `level: 'warn'` で書く（CPython のトレースバックの中の行は書かない）。`SystemExit` は何も書かない（本物と同じ）。daemon の打ち切りの注意は、表示言語の説明だけ（本物は何も書かない）
- **デッドロック**：エラーの種類は `Deadlock`（Python の例外ではないので `try` では捕まえられない）。日本語は「どのスレッドも進めません（デッドロック）。待っているもの：MainThread → join Thread-1 (t1)、…」、英語は `Deadlock: no thread can proceed (MainThread waits for join Thread-1 (t1); …)`。位置は最後に動いていた所（Java と同じ）。インタープリター単体では `status: 'runtime-error'`・`error.type: 'Deadlock'`

### 利用者に見える例

テストは `tests/adr-examples.test.js` の「ADR-048 例1〜8」と「ADR-048（ライブラリ）」。直す前のコードで 9 件とも失敗することを確かめた。CPython との比較は `tests/cases/threads_*.py`（5 本。`threads_sleep_anyorder.py` は行を並べ替えて比べる）と `tests/cases/error_threads_*.py`（6 本）。

1. **止まる所だけで切り替える**：`a`・`b` の 2 つのスレッドがそれぞれ `A`・`B` を表示し、`main` が `a.start()`・`b.start()`・`print("main waits")`・`a.join()`・`b.join()`・`print("done")` とすると、出力はいつも `main waits`・`A`・`B`・`done`（本物は順が変わる）
2. **競合の候補**：2 つのスレッドが `count += 1`（`Lock` なし）・`with lock: safe += 1`・`results.append(n)` を 3 回ずつ行うと、結果は `6 6 6`。`count` にだけ ⚠ が付く（`safe` と `results` には付かない）
3. **値が失われる**：`tmp = count`・`time.sleep(0)`・`count = tmp + 1` を 2 つのスレッドで 3 回ずつ行うと `3`
4. **デッドロック**：2 つの `Lock` を逆の順で取り合うと「どのスレッドも進めません（デッドロック）。待っているもの：MainThread → join Thread-1 (t1)、Thread-1 (t1) → Lock held by Thread-2 (t2)、Thread-2 (t2) → Lock held by Thread-1 (t1)」で止まる。同じスレッドが `Lock` を 2 回 `acquire()` すると「…MainThread は、自分が持っている Lock をもう一度 acquire() しました（Lock は入り直せないので、同じスレッドで何度も取るなら RLock を使います）」。持ち主が終わった `Lock` を待つと「Thread-1 (w) は Lock を持ったまま終わりました（with を使うと release() を忘れません）」
5. **daemon**：daemon のスレッドが `time.sleep(0.02)` をはさんで `tick` を 5 回出し、`main` が `time.sleep(0.05)` の後に `main done` を出すと、出力は `tick 0`・`tick 1`・`tick 2`・`main done` と「（daemon のスレッド Thread-1 (tick) は、main とほかのスレッドが終わったので、途中で止まりました）」
6. **スレッドの中の例外**：出力に `Exception in thread Thread-1 (bad):`・`ValueError: boom`（`warn`）が出て、`main` は続く
7. **見出し**：スレッドの流れは種類 `thread`、見出しは `Thread-1 (work)`。`main` が `join` で待つ間の待ちは `join Thread-1 (work)`。メモリのビューの止まっている流れの箱の見出しは「スレッド」（asyncio は「タスク」のまま）
8. **★8**：`list(map(lambda t: t.join(), ts))` は「組み込みの関数（map・sorted など）が呼ぶ関数や、ジェネレーター・コルーチンの中では、まだスレッドを止められません（for 文で書き直します）」（`NotImplementedError`）。`for t in ts: t.join()` は動く

### 本物との比べ方（作って決めたこと）

- 出力（`tests/oracle.test.js`）：標準エラーに書くもの（`warn`）は標準出力の比較から外し、スレッドの中の例外の組（`Exception in thread 名前:` と最後の行）は、CPython の標準エラーから取り出して別に比べる。名前に `_anyorder` を含む題材は行を並べ替えて比べる
- 変数の状態の変化（`tests/line-state.test.js`・`tests/tools/trace_states.py`）：CPython 側は `threading.settrace` でほかのスレッドも追い、main 以外の変化に「スレッドの名前|」を付ける。比べる側はスレッドごとの列を比べる。スレッドを使うプログラムでは、モジュールの変数を比べない（スレッドが共有して書き換えるので、main が見る時点が本物と違う）。`Thread` を継いだクラスのインスタンスは、`Thread` の中の属性を除き、スレッドの `repr` の ident の数を除いて比べる
- 共有する数の結果（★2）と daemon の打ち切り（本物は時間で決まる）は CPython と比べず、ADR の例のテストで確かめる


## 段階 2（2026-12-15。★9・★10 は田中さんが勧める案（案 a）のとおりに決めた）

★1 の表の段階 2（`Event`・`Condition`・`Semaphore`・`BoundedSemaphore`・`queue`・`concurrent.futures`）を作った。CPython 3.12.3 で、名前・文面・順を確かめた。

### CPython で確かめたこと（段階 2）

- `ThreadPoolExecutor` は、submit のたびに「空いているスレッドがなければ、上限まで 1 つ足す」（`_adjust_thread_count`）。スレッドの名前は `ThreadPoolExecutor-0_0`（2 つめの Executor は `-1_0`。`thread_name_prefix="w"` なら `w_0`）。仕事の列から 1 つずつ取る
- 既定の `max_workers` は `min(32, CPU の数 + 4)` で、機械で変わる（手元の機械では 20）
- main が終わると、shutdown していない Executor のスレッドにも終わりの印が送られ、プログラムは終わる（`threading._register_atexit`）
- `Executor.map` はすぐに戻り、結果は取り出すたびに待つ（仕事の例外は、その結果を取り出した所で投げる）。`as_completed` も取り出すたびに待つ
- `Future` の repr は `<Future at 0x… state=finished returned int>`。`queue.Empty`・`queue.Full` は引数のない例外（`Empty()`）。`concurrent.futures.TimeoutError` は組み込みの `TimeoutError`
- 文面：`cannot wait on un-acquired lock`・`cannot notify on un-acquired lock`・`Semaphore released too many times`・`task_done() called too many times`・`cannot schedule new futures after shutdown`・`max_workers must be greater than 0`・`Invalid return condition: 'x'`

### ★9 `executor.map` と `as_completed` の待ち方

評価器は、組み込みの関数（`list()`・`sorted()` など）が回すイテレーターの中では止まれない（★8）。本物は取り出すたびに待つので、そのまま写すと `list(ex.map(f, xs))`（よく書く形）が ★8 のエラーになる。

- **案 a（勧める）**：`map` は、呼んだ所ですべての仕事が終わるまで待ち、結果を順に返す（例外は本物と同じく、その結果を取り出した所で投げる）。`as_completed` は、for 文の各回で待つ（終わった順に 1 つずつ。画面では main が「as_completed」で待つ）。`list(as_completed(fs))` のように組み込みの関数で回して、まだ終わっていない物があれば ★8 と同じエラー。結果と順は本物と同じで、違うのは main の仕事と、ほかのスレッドの仕事の交ざり方だけ（本物でも決まらない）
- 案 b：`map` も `as_completed` も、呼んだ所ですべてを待つ（どの書き方でも動くが、`as_completed` で「終わった物から順に処理する」様子が見えない）
- 案 c：どちらも for 文の各回で待つ（本物の交ざり方に近いが、`list(ex.map(...))` が ★8 のエラーになる）

### ★10 既定の `max_workers`

本物は機械の CPU の数で変わる（スレッドの名前と、同時に動くスレッドの数が変わる）。

- **案 a（勧める）**：8（CPU が 4 つの機械と同じ。`min(32, 4 + 4)`）。どの機械でも同じ結果になる
- 案 b：`max_workers` を書かないと、エラーにして書かせる（本物では動くプログラムが動かない）
- 案 c：ブラウザの CPU の数（`navigator.hardwareConcurrency`）を使う（本物に近いが、機械で結果が変わる）

### 案のまま進めた所（段階 2）

- 待ちの説明は `Event.wait`・`Condition.wait`・`Semaphore.acquire`・`Queue.get`・`Queue.put`・`Queue.join`・`Future.result`・`as_completed`・`wait`。デッドロックの説明にもそのまま出る
- 同期（競合の候補の「先に起きた」）：`Event.set` → `wait`、`notify` → `wait`、`Semaphore.release` → `acquire`、`Queue.put` → `get`、`task_done` → `join`、仕事の終わり → `result`
- `PriorityQueue` は CPython と同じく heapq の手順（同じ優先度の物の順も CPython と同じ）
- repr はアドレスを書かない：`<threading.Event: set>`・`<threading.Semaphore: value=2>`・`<threading.BoundedSemaphore: value=1/2>`・`<Condition(<unlocked _thread.RLock object owner=0 count=0>, 0)>`・`<queue.Queue object>`・`<Future state=finished returned int>`。段階 1 の `RLock` の repr も、ロックされていないときの `owner=None` を CPython と同じ `owner=0` に直した
- `add_done_callback` の関数は、もう終わっていれば呼んだスレッドで、まだなら仕事を終えたスレッドで呼ぶ（本物と同じ）。関数の例外は、本物の logging と同じく出力に `exception calling callback for <Future …>` と例外の行を `warn` で書き、続ける
- `import concurrent.futures`・`from concurrent.futures import …`・`import concurrent.futures as cf` を読めるようにした（ドットを含むモジュール名。`import os.path` は今までどおり `os` がないので ModuleNotFoundError）。相対の import（`from . import x`）は扱わない
- 扱わないもの：`ThreadPoolExecutor` の `initializer`（「まだ対応していません」）、`Future.set_result` など Executor を作る側の API、`queue.SimpleQueue`、`threading.Barrier`・`Timer`・`local`（★1 のとおり）

### 段階 2 で見つけて直した、前からのバグ

- `str(KeyError("k"))` が `k` だった（CPython は `'k'`。引数が 1 つの KeyError の str は repr）。自分で作った KeyError だけを直した（エンジンが投げる KeyError の文は、もとから `'k'` の形）
