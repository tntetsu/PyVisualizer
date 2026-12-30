# 引継ぎの履歴

[handoff.md](handoff.md) の古い「0. 最新」を、新しいものから順に置く（今の状態は handoff.md だけを見る）。

## 2026-12-28。台帳 XR-068・XR-075（版 0.1.24）、深い再帰の画面のテストを単独で流す（HAR-020）、JS のエンジンのタグ 2026.12.27

2026-12-30 に handoff.md から移した（80 行の上限。HAR-021）。

### 今の状態（当時）

- **台帳 XR-068 の全部と XR-075 の PyVisualizer の分を直してコミットした（版 0.1.24）**（12-28、田中さんの依頼）。push・Release・公開まで済み
  - 直したもの：引数の決まりの表 `src/engine/signatures.js` と、呼ぶ 1 か所での照合（ADR-049）、`src/engine/text.js`（split・rsplit・find など）、大きな整数の `pow`・`round`・`range`・`enumerate`・`math.log`・小数との比較・辞書のキー、`90.` の小数、関数ごとに違う字下げ、`__call__`（ADR-050）
  - 依頼にない直し：大きな整数の `round`・`range`・比較などは、`pow` と同じ「エラーなしで違う答え」を探して見つけたもの。小数にできない大きな整数の計算は `inf` から `OverflowError` に
  - 確かめたこと：引数の探査 1,380 通りで、黙って捨てる所はない（残りは同じ種類のエラーの文面の違い）。大きな整数の式 110 個が CPython と同じ。テストは種類ごとに分けて流してすべて通過。ADR の例は `e161c82` のコードで失敗することを確かめた（ADR-050 例3・4 は守り）
  - 重い確認（すべて通過）：coverage:check 理由のない行 0（14762/14772。1 回目の 14 行は題材の追加で埋めた）、test:dom 31 本・2201 件同じ、わざと壊す確認（mutation）変わった 119 通り検出（見逃した「インスタンスの属性の `__call__` も呼ぶ」は題材を強めて検出）、test:alone 通過
  - 済み（12-29）：329a280 を push（CI 52321477291 成功）、台帳 XR-068 を done・XR-075 の PyVisualizer の行にチェック（agentic-coding-notes 3be91d0、push 済み）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.24 、公開 run 52323111728 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.24.js は手元の配布物と同じ sha256）
  - compare-lib-release（0.1.23 と 516 件）：前からある題材の違いは、引数の数の誤りの文面だけ（日本語 3 件と、`abs()` の英語が CPython と同じ「exactly one argument」に）
  - 呼び出しの木の件を台帳 XR-076 に足した（田中さんの依頼、12-29。agentic-coding-notes ecd5b60、push 済み）
  - ADR-050 に台帳の番号を書き足した 1 行は、XR-074 のコミットと一緒に出す
  - 見つけたが直していないもの：呼び出しの木で、`sorted` の key など組み込み関数から続けて呼ばれた呼び出しが 1 つの箱にまとまり、戻り値に `sorted` の結果が出る（普通の関数でも前から同じ。画面は JSVisualizer と共有。台帳 XR-076 に載せた）。`re` の引数の誤りの文面が CPython と違う。`math.prod`・`lcm`・`dist` がない
- **深い再帰の画面のテストを単独で流す形にした（HAR-020。Cpp-HAR-043 の写し、台帳 XR-066。e161c82。push 済み、CI 52248744166 成功。公開はしていない）**（12-28、田中さん「xrをお願い」）：`scripts/lib/alone-tests.mjs`・`scripts/test.mjs`、`--defer-alone`、`npm run test:alone`、途中の印 `coverage-part`、ハーネスのテスト、わざと壊す確認（mutation）の表に 3 通り、CLAUDE.md・ハーネスの README
  - 確かめたこと（新しい形で同時に流した）：coverage:check 理由のない行 0、test:dom 31 本・2201 件同じ、わざと壊す確認（mutation）変わった 43 通り検出、続けて test:alone 通過。npm test 1185 本＋単独 1 本
  - 台帳 XR-066 の PyVisualizer の行は「済み」（agentic-coding-notes 66349a2 と、CI の結果を書いたコミット）。JavaVisualizer がまだなので open のまま。このリポジトリの分は終わり。この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
- **JS のエンジンのタグを `multilang-lezer-2026.12.27`（8e60ac0）に上げた（dc2db72。push 済み、CI 52124250993 成功。公開はしていない）**（12-27、JSInterpreter の feature/js-lezer のセッションの依頼。CLAUDE.md の「タグを上げる依頼」の範囲。台帳 XR-037・XR-063）：共通コア `.12.15`・画面 `multilang-2026.12.12` は変えていない（依頼の画面 `.12.15` は依頼文の誤り。そのままでよい）。台帳 XR-037 に 1 行（agentic-coding-notes 89923e1、push 済み）。この件は終わり
  - 確かめたこと：4 つのタグだけの環境で CI と同じ手順でビルドし、エンジンの新旧で Python のサイト（75 ファイル）が 1 バイトも違わない（なので test:dom は流し直していない）。JS の then・catch の this は、旧は反応の記録、新は Node と同じ（globalThis、strict は undefined）。タグだけの環境の coverage:check は理由のない行 0（14146/14156）

## 2026-12-15。共通コア・JS のエンジンのタグ 2026.12.15、トレースを比べる道具の直し、スレッド（ADR-048）の段階 1・2（0.1.22・0.1.23）

2026-12-29 に handoff.md から移した（80 行の上限。HAR-021）。

### 今の状態（当時）

- **共通コア・JS のエンジンのタグを 2026.12.15 に上げた（b31f67d。push 済み、CI 49484490826 成功。公開はしていない）**（12-15、JSInterpreter の feature/js-lezer のセッション「XR-060 他言語とのレベル統一」の依頼。CLAUDE.md の「タグを上げる依頼」の決まりの範囲）：`multilang-core-2026.12.08` → `.12.15`、`multilang-lezer-2026.12.08.3` → `.12.15`。画面のタグは変えていない
  - 確かめたこと（すべて違いなし）：古い共通コアと新しい共通コアで 478 件（239 本 × 日英）のトレース・停止点・出力・エラーの文面。test:dom 31 本・2201 件（`--base-core multilang-core-2026.12.08 --base-visualizer multilang-2026.12.12`）。compare-lib-release 478 件（0.1.23 と同じなので、ライブラリの新しい版は要らない）。npm test 1184 本、タグだけの環境で CI と同じ手順、わざと壊す確認（mutation）変わった 2 通り検出
  - 台帳 XR-037 に 1 行書いた（done のまま。台帳は push しない）
  - 画面の新しいタグ `multilang-2026.12.15`（JS の入力欄。JS のプロファイルと文書だけの変更）ができた。Python の画面は変わらないので、`VISUALIZER_REF` は急いで上げなくてよい（依頼元の知らせ）。次に画面のタグを上げるときに一緒に上げる
- **トレースを比べる道具が、エラーで終わる題材の途中までのトレースを比べていなかったのを直した（26720b0。push 済み、CI 49521551112 成功）**（田中さん「直してください」、12-15）：`scripts/compare-traces.mjs`・`scripts/compare-tracking.mjs`・`tests/debugger.test.js` の ADR-018 のテストが `e.trace`（ない欄）を読んで、空どうしを比べていた → `ExecutionError` の `partialTrace`・`partialConsoleLogs` を読む（CppVisualizer・JavaVisualizer は前から正しい）。テストを `tests/library.test.js` に、わざと壊す確認（mutation）の表に 1 通り足した。前に `compare-traces --save` で控えた記録は、直した後の道具とは比べられない（控え直す）。確かめたこと：compare-tracking 239 本・214930 イベント同じ（12 分ほどかかる。semantics_sys.py の 3,000 段の再帰が遅い。CLAUDE.md とスクリプトの「約 30 秒」は「約 12 分」に直した（tests/write-tracking.test.js のコメントには残っている。次にそのファイルを変えるときに直す））、エラーの題材 238 件で 27740 イベントを記録（2 回流して同じ）、coverage:check 理由のない行 0、わざと壊す確認（mutation）変わった 20 通り検出。全題材の compare-traces の控えと比べ直しは、時間がかかるので途中で止めた
- **7c5b6d7 スレッド（threading）の段階 1（ADR-048）と、取り出したメソッドを駆動役の上で呼ぶ直し（ADR-015 の追記）をコミットした（push していない）**。田中さん「Cppのスレッドを進めました」「Javaのスレッドも参照してください」（2026-12-15）で、JavaVisualizer の threads.js・race.js を写して作った
  - 作ったもの：src/engine/threads.js・race.js・lib/threading.js（Thread・Lock・RLock・current_thread など）、競合の候補の知らせ、`time.sleep` をスレッドの待ちに、デッドロック・スレッドの中の例外・daemon の打ち切りの文面（日英）、言語プロファイル（`thread`・見出し・`flowStacks`・`messages`）、サンプル 30_threads.py、tests/cases 13 本、ADR-048 例1〜8・ライブラリの例・ADR-015 例3（追記）、わざと壊す確認（mutation）の表に 5 通り。CI の画面のタグを `multilang-2026.12.12` に上げた
  - 前からのバグ：`obj.m(…)` を入れ子の駆動役で呼んでいて、メソッドの中で待てず、メソッドの再帰も約 550 段で止まっていた → 直した（`with` の `__enter__`・`__exit__` も。記録の深さと位置は前と同じ）
  - 確かめたこと（田中さん「流してください」で重い確認）：npm test 通過。compare-traces は 430 件のうち error_import_unknown の日英 2 件だけ違う（一覧に threading）。compare-tracking 228 本同じ。coverage:check 理由のない行 0（1 回目に出た 19 行は threads_lock_handoff.py と ADR-048 例4 の追加で埋めた）。わざと壊す確認（mutation）：1 回目は Lock を待つスレッドに渡す所の 1 通りを見逃した → 同じテストの追加で、流し直しで 20 通り検出。test:dom：28_generators・29_asyncio の流れを追うボタンの説明が「この流れ（スレッド・タスク・ジェネレーター）」に変わった（意図どおり）だけ
- **田中さん「１，２，３，すべて進めてください」（12-15）**：台帳 XR-053 に段階 1 を書いた（agentic-coding-notes 5c5e388。台帳は push しない）。0.1.22 の版上げをコミットした。compare-lib-release：0.1.21 との違いはスレッドの題材 13 本と error_import_unknown（一覧に threading）の日英 28 件だけ。版上げの後の確認：coverage:check 理由のない行 0、test:dom 30 本すべて同じ、わざと壊す確認（mutation）変わった 2 通り検出。push 済み（9583976 まで。CI 49396192819 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.22 、公開 run 49396618872 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.22.js は手元の配布物と同じ sha256）
- 依頼元（agentic-coding-notes のセッション）は終わっていたので、知らせる代わりに、田中さんの許可で台帳 XR-053 に段階 1 を書いた（agentic-coding-notes 5c5e388。台帳は push しない）

### 次にやること（当時）

1. この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
2. （済み）台帳 XR-053 への段階 1 の記録（agentic-coding-notes 5c5e388）
3. **段階 2 をコミットした（push していない）**（田中さん「次へと進めてください」「進めてください」、12-15）：threads.js（Event・Condition・Semaphore・queue の待ち合わせ、main の終わりの処理 exitHooks）、lib/threading.js（Event・Condition・Semaphore・BoundedSemaphore）、lib/queue.js、lib/futures.js（ThreadPoolExecutor は CPython の thread.py と同じ手順・Future・as_completed・wait）、ドットを含む import、for 文が各回で待つ口（pyNextG）、with の終わりで待つ口（pyExitG）。★9（executor.map・as_completed の待ち方）・★10（既定の max_workers は 8）は案 a に決まった。前からのバグ：`str(KeyError("k"))` を `'k'` に、文が空のエラーを「Empty」だけに。tests/cases 9 本、サンプル 31_queue_pool.py、ADR-048 例9〜13、わざと壊す確認（mutation）の表に 6 通り
   - 確かめたこと：npm test 通過。compare-traces は 458 件のうち 16 件が違い、すべて意図どおり（スレッドの題材 7 本は threading モジュールの中身が 4 つ増えただけ、error_import_unknown は一覧に queue・concurrent.futures）。compare-tracking 237 本同じ。coverage:check 理由のない行 0。test:dom 30 本すべて同じ（新しいサンプル 31 は比べる相手なし）。わざと壊す確認（mutation）見逃しなし
   - 途中で直したこと：サンプル 31 とテストケース threads_executor.py は、CPython 側でプールのどのスレッドが仕事をするかが揺れたので sleep で決まるようにした。わざと壊す確認（mutation）が見逃した「空いているスレッドがあってもスレッドを足す」は、プールのスレッドの名前の一覧を表示して検出するようにした。coverage の抜け 12 行は threads_wait_for_join.py・error_futures_wait_return_when.py で埋めた
   - 田中さん「進めてください」（12-15）で、push・0.1.23 の版上げと Release・公開・台帳 XR-053 への記録を進めている。dab2aa7 は push 済み
   - 0.1.23 の版上げ（コミットしていない）：compare-lib-release は 0.1.22 と 28 件違い、すべて意図どおり（段階 2 の題材 11 本、error_import_unknown、RLock の repr が owner=0 になった 2 本）。変更の記録に書いた。版上げの後の確認：coverage:check 理由のない行 0、test:dom 31 本すべて同じ、わざと壊す確認（mutation）変わった 2 通り検出。版上げをコミットした（c2884b7）。台帳 XR-053 に段階 2 を書いた（agentic-coding-notes 2a9b365。台帳は push しない）。push 済み（c2884b7 まで。CI 49407429366・49409672025 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.23 、公開 run 49410872076 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.23.js は手元の配布物と同じ sha256、画面にサンプル「Queue and thread pool」が入っている）。この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
   - scratchpad の HEAD の worktree（head2）は消した
4. （済み）田中さん「次へ」で選んだ「台帳 XR-053 を閉じる」：status: done にして、Java・C++・Python のコミットを「済み」に書いた（agentic-coding-notes d578f8a。台帳は push しない）。docs/feature-parity.md の Py の列（`✗ threading`）は、ほかのセッションが書き換え中（コミットしていない変更がある）なので触っていない

## 2026-12-14。開発でよく・ときどき使うものの片づけ（0.1.19〜0.1.21、ADR-042〜047）

### 今の状態（当時）

- **0.1.19（田中さん「進めてください」で push・Release・公開）**：fd3aa93（ADR-042）・b866ac1（ADR-043）・版上げ 3aaaad9。compare-lib-release：0.1.18 との違いは新しいテストケース 5 本 × 日英の 10 件だけ（semantics_genexp_tuple_target は 0.1.18 で読み取りが止まらないので、このとき足した --skip で除いた）。push 済み（CI 49226862924 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.19 、公開 run 49227169021 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.19.js は手元の配布物と同じ sha256）
- **田中さん「「開発でよく・ときどき使うもの」の片づけをお願いします」→「進めてください」**（このセッション）。1 つずつ ADR・テスト・重い確認 3 つ・コミットで進める
  - fd3aa93 ADR-042 f 文字列の入れ子の書式指定（`f"{x:>{w}.{p}f}"`）と、括弧のないジェネレーター式の受け手が組のとき（`sum(v for k, v in d.items())`）に読み取りが止まらなかった前からのバグの直し。重い確認 3 つが通ってからコミットした（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）36 通り検出）
  - ADR-043 書式化の `__format__`（自作のクラス・date・datetime。書式指定が空でも呼ぶ）、数・文字列でない値の書式指定は TypeError、書式のエラーの文面と順・`z`・小数の `#` を CPython と同じに。tests/format.test.js をエラーの文面まで比べるように強めた。tests/cases の 3 本、ADR-043 例1〜4（fd3aa93 のエンジンで失敗を確かめた）、わざと壊す確認（mutation）の表に 2 通り足し、1 通りを書き換えた行に合わせた。文書：ADR-043、写し 6 つの印、README・manual・開発計画書。npm test 1030 件通過。重い確認 3 つが通ってからコミットした（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）49 通り検出）

- **田中さん「A1,A2,B3をこのセッションで片づけて，他は今はやらない（「まだ対応していません」扱いにする）」**：ADR-044 sys（stdin・stdout・stderr・exit・setrecursionlimit・maxsize・argv。aiter／anext・functools.partialmethod を NotImplemented にそろえた）、ADR-045 bisect・operator、ADR-046 datetime.time。tests/cases 8 本（.stdin 2 本。run_echo.py が sys.stdin で読んだ行も表示する形にした）、ADR-044〜046 の例 10 件（613ce25 のエンジンで失敗を確かめた）、わざと壊す確認（mutation）の表に 4 通り。評価器：UnaryExpression を unaryOp に、compare を export、組み込みの ctx に callDepth。1 回目の重い確認：test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）75 通り検出、coverage:check で sys.js の 4 行（readline の文字数・writelines）にテストがなかった → semantics_sys_stdin_iter.py に readline(0)・read(0)・read(None)・writelines を足し、error_sys_readline_size.py を足した。そのとき readline(None) を CPython と同じ TypeError に直した（read(None) は全部読む）。流し直した重い確認 3 つが通ってからコミットした（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）1 回目 75 通り・流し直し 1 通り検出）

### 次にやること（当時）

1. **0.1.20（田中さん「進めてください」で push・Release・公開）**：65eb507（ADR-044〜046）・版上げ 3b98449。compare-lib-release：0.1.19 との違いは新しいテストケース 9 本と error_import_unknown（一覧に sys・bisect・operator）の日英 20 件だけ。push 済み（CI 49233578253 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.20 、公開 run 49233848408 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.20.js は手元の配布物と同じ sha256）。この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
2. 開発でよく・ときどき使うものの片づけは、これで区切り（残りは今は扱わない。下の「決まっていること」）
3. **0.1.21（田中さん「A-2も手間は小さそう」→「進めてください」で push・Release・公開）**：2288e3d ADR-047（`exit("文")` の文を出力（warn）に書く、エラーの文面の型の名前を CPython と同じ `datetime.date`・`re.Pattern` などに。`typeName()`・値の JSON は変えない）、版上げ 4c9c94c。わざと壊す確認（mutation）の全部の通り 160 通りをすべて検出（922 秒。compare-lib-release と重なった。重ならなければもっと短い）。compare-lib-release：0.1.20 との違いは error_datetime_type_name（新規）と semantics_coverage（捕まえた例外の文面の型の名前）の日英 4 件。push 済み（CI 49239310108 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.21 、公開 run 49239526937 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.21.js は手元の配布物と同じ sha256）。この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
4. **スレッドの ADR の案（2026-12-14、agentic-coding-notes のセッションから田中さんの指示で依頼）**：田中さんが C++ と Python の両方でスレッドを扱うと決めた（台帳 XR-053。C++ が先、Python は C++ が済んでから）。案を [docs/adr/ADR-048-threads.md](adr/ADR-048-threads.md) に書いた（実装はまだ。CPython 3.12.3 で確かめた結果つき。★1〜★8 は田中さんが 12-14 に案 a のとおりに決めた）。台帳 XR-053 に Python の段落を足した（agentic-coding-notes では未コミット。依頼元のセッションに任せる）。C++ の段階 1 の後に Python の段階 1 を作る（その前に CI の画面のタグを `multilang-2026.12.12` 以降に上げる）
5. 次の候補：学期後に XR-001（作業ブランチのマージ）・XR-009（ハーネスの共有の置き場）

## 2026-12-14。0.1.9〜0.1.18 を Release・公開（ADR-024〜041）

### 今の状態（当時）

- **出したもの**（どれも push・CI 成功・Release・公開済み。経緯は handoff-history.md の 2026-12-13〜14）：IntEnum・StrEnum（ADR-024、0.1.9）〜 itertools.tee（ADR-028、0.1.13）、0.1.14（ADR-029 class C(str, Enum)・ADR-030 singledispatch）
- **0.1.15（田中さん「次の候補を順にお願いします」→「お願いします」で push・Release・公開）**：21c0cb8 dict.update のキーワード引数・組の並び（ADR-031）、178b142 locals()・globals()・引数のない vars()・dir()、`__name__`（ADR-032）、36312b2 functools.singledispatchmethod（ADR-033）、版上げ a2cc5c0。どのコミットも重い確認 3 つが通ってからコミットした（版上げの後は coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）2 通り検出）。compare-lib-release：0.1.14 との違いは新しいテストケース 8 本 × 日英の 16 件だけ。push 済み（CI 49193340572 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.15 、公開 run 49193846248 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.15.js は手元の配布物と同じ sha256）
- **0.1.16（田中さん「お願いします」で push・Release・公開）**：2f90f6b 辞書の ** 展開（ADR-034）、98ea9ec dir(obj)（ADR-035）、f5321aa ADR-034 の戻りの直し（compare-lib-release で見つけた：d.update(obj) が値を全部読んでから入れていた）、版上げ f4a9ebe（どのコミットも重い確認 3 つが通ってからコミットした。中身は各 ADR とコミットのメッセージ）。compare-lib-release：0.1.15 との違いは新しいテストケース 5 本 × 日英の 10 件だけ。push 済み（CI 49199864398 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.16 、公開 run 49200244684 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.16.js は手元の配布物と同じ sha256）
- **田中さん「次の候補 2 つを進めてください」（コミットした・push していない。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）41 通り検出）**
  - ADR-036 dir() の組み込みの値・例外・dataclass・抽象基底クラス・列挙型：src/engine/dir-names.js（新規。CPython 3.12 の dir() の表を python3 で出して写した）、builtins.js の classDirNames（MRO のクラスごとに名前を足す）・enumClassDir・enumMemberDir。関数・int/str を混ぜた列挙型・名前付きタプル・__slots__ は NotImplemented（文面を変えた）。tests/cases/semantics_dir_builtins.py（CPython と同じ）、ADR-036 例1〜5（f4a9ebe のエンジンで 5 件とも失敗）、ADR-032 例4・ADR-035 例3〜4 をまだ扱わないものに変えた。文書：ADR-036、ADR-032・035 に追記、写し 6 つの印、README・manual・library.md／en・開発計画書・CLAUDE.md の構成。npm test 917 件通過
  - coverage-allowlist の古い登録（parse.js のデコレーターの unsupported）：届いたらファイルに書く印を入れて全テストを流し、0 回だった（本当に届かない。測り方のぶれ）。外すと失敗する回が出るので残し、"unstable": true を付けて、coverage-check.mjs が古い登録として出さないようにした（c656557）
- **0.1.17（田中さん「おねがいします」で push・Release・公開）**：c656557 カバレッジの unstable の印、4057c58 dir() の組み込みの値・例外・dataclass・列挙型（ADR-036）、版上げ ded8d23（どれも重い確認 3 つが通ってからコミット）。compare-lib-release：0.1.16 との違いは semantics_dir_builtins（新規）と semantics_dir_object（0.1.16 の dir(object()) が 27 個を返していたバグが直った分）の日英 4 件。push 済み（CI 49205190375 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.17 、公開 run 49205387540 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.17.js は手元の配布物と同じ sha256）
- この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）

### 次にやること（当時）

1. 田中さん「開発でよく使う re・json のモジュールと frozenset・slice・%(name)s から進めてください」は済んだ（ADR-037〜041。0.1.18 で push・Release・公開。経緯は上の「今の状態」）。fb0feab（引継ぎだけ）は push していない（次の作業のコミットと一緒に出す）
2. **次の作業**（田中さん「「開発でよく・ときどき使うもの」の片づけをお願いします」、2026-12-14。新しいセッションで始める）：Known Limitations の残りの「開発でよく・ときどき使うもの」を片づける：import os.path のようなドットを含むモジュール名、f 文字列の入れ子の書式指定、async ジェネレーター・async の内包表記・aiter／anext、dataclass の kw_only・slots と field の kw_only・metadata、functools.partialmethod、vars() のクラス・モジュール、dir() の関数など。sys・os などのモジュールも候補

## 2026-12-13〜14。heapq（0.1.5）・__iter__/__next__（0.1.6）・itertools・functools・typing（0.1.7）・名前付きタプル（0.1.8）を Release・公開。IntEnum・StrEnum（ADR-024）をコミット 97cd3de・push）

### 今の状態（当時）

- **前のセッションまで**：ADR-021（enum・dataclasses・abc）を 5ca2103・1a5df1d、Release py-interpreter-v0.1.4・公開
- **heapq（ADR-013 の追記、台帳 XR-049）**：コミット 77551ad（push 済み、CI 49076604694 成功）。heappush など 8 個、sorted・list.sort の reverse=True を安定に。tests/cases に 6 本、ADR-013 例7・8、わざと壊す確認 3 通り。parse.js のデコレーターの守りの行を coverage-allowlist に登録し直した（5ca2103 で測り方のぶれのため外していた。どのテストも届かないことを確かめた）
- **0.1.5**：コミット 975ba21（push 済み、CI 49077288504 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.5 、公開 run 49077436019 成功
- **台帳 XR-049**：Py の分を済みと書き足し、feature-parity の Py の行を ✓ に（agentic-coding-notes b2ec94d。push していない。前のセッションの 6df110e も未 push）。C++ の分が残るので status は open
- **__iter__/__next__（ADR-006 の追記、台帳 XR-048）**：コミット 88d52f1（push 済み、CI 49079216624 成功）。values.js の `iterate` に自作のクラスの道（`__iter__` は反復を始める時にすぐ呼ぶ、`__getitem__` だけのクラスも）、builtins.js の `iter`・`next`。tests/cases に 5 本、ADR-006 例6・7、わざと壊す確認 3 通り
- **0.1.6**：コミット e627aaf（push 済み、CI 49079942972 成功。0.1.5 との違いは今回足した 3 本 × 日英の 6 件だけ）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.6 、公開 run 49080090539 成功（Pages の lib/ は 0.1.0〜0.1.6、py-interpreter.js は 0.1.6。公開の 0.1.6 で自作の反復が動くことを確かめた）
- 見つけたこと（前からある）：`for v in xs:` の後に同じ名前の内包表記 `[v * 2 for v in ys]` があると、変数の状態の変化の列が CPython 3.12 と食い違う（CPython 3.12 の内包表記の展開の影響と思われる）。ADR-006 の追記に書いた
- **台帳 XR-048**：Py の分を済みと書き足し、feature-parity の Py の行を ✓ に（利用者「台帳 XR-048 を済みにしてコミットしてください」。agentic-coding-notes 393fd16。push していない。b2ec94d・6df110e も未 push）。C++ の分が残るので status は open
- この引継ぎの更新は文書だけなので、コミット・push せず次の作業と一緒に出す（HAR-008）

- **itertools・functools・typing（ADR-022）**：コミット f4d14fe（push 済み、CI 49108587106 成功）。重い確認 3 つは通った（npm test 768 件、test:dom 29 本・2059 件同じ）
- **0.1.7**：コミット 4866178（push 済み、CI 49109411391 成功。0.1.6 との違いは新しい 9 本と error_import_unknown（モジュールの一覧）だけ）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.7 、公開 run 49110024288 成功（Pages の lib/py-interpreter.js は 0.1.7。手元の配布物と同じバイト列で、functools・itertools・typing が動くことを確かめた）

- **名前付きタプル（ADR-023）**：コミット 8aa6ea0（push 済み、CI 49113332471 成功）。**0.1.8**：コミット d70a227（CI 49114230699 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.8 、公開 run 49114409880 成功（Pages の lib/py-interpreter.js は手元の 0.1.8 と同じ。名前付きタプルと値の JSON の class・fields を確かめた）
- **比較表**（agentic-coding-notes の docs/feature-parity.md）の Python の 2 行を書き換えた（f6e5633。push していない。6df110e・b2ec94d・393fd16 も未 push）
- **IntEnum・StrEnum（ADR-024。利用者「IntEnum・StrEnum を進めてください」）**：コミット 97cd3de（push 済み、CI 49116120491 成功）
  - エンジン：classlib.js に IntEnum・StrEnum の基底（印 enumMixinBase、`__str__`・`__format__` は値）、値の検査（IntEnum は int() と同じ、StrEnum は文字列だけ）、StrEnum の auto() は名前の小文字。values.js の `mixinValue` で、truthy・pyEq・richCompare・pyCmp・iterate・contains・辞書のキーの入口で値に読み替え。interpreter.js：binop・単項・getItem・setItem。builtins.js：isinstance・数を受け取る組み込み関数（int・len・range など 13 個）・sum・hash・join・% 書式・format・属性（値の属性を引く）。messages-en に 1 つ
  - テスト：tests/cases に 3 本、ADR-024 例1〜3（入れる前のエンジンで 3 件とも失敗）、ADR-021 例7 を Flag に、わざと壊す確認（mutation）3 通り。`npm test` 803 件通過、compare-tracking 147 本すべて同じ
  - 文書：ADR-024（新規）、写し 6 つの印を ADR-024 に（README・manual の enum の行と「まだ使えないもの」）、library.md／en の扱えないものの例を Flag に、ADR-021 に「ADR-024 で入れた」
  - 重い確認 3 つは通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）57 通りすべて検出）。田中さん「コミットしてください」「push してください」

### 次にやること（当時）

1. **0.1.9**：コミット cdc2147（push 済み、CI 49117135304 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.9 （手元の配布物と同じ sha256。CLI で IntEnum・StrEnum が CPython と同じ出力）。compare-lib-release：0.1.8 との違いは新しい 3 本 × 日英の 6 件だけ。公開 run 49117410508 成功（Pages の lib/py-interpreter.js は手元の 0.1.9 と同じ sha256、IntEnum が動く）。この引継ぎの更新は文書だけなのでコミットしていない（HAR-008）。メモ：`class C(int, Enum)` は「まだ対応していません」ではなく `TypeError: bases must be classes`、`(5).bit_length()` は AttributeError（Release の本文にそう書いた）
2. **int・float のメソッド（ADR-025。田中さん「int のメソッドを進めてください」）**：builtins.js に INT_METHODS・FLOAT_METHODS（bit_length・bit_count・as_integer_ratio・is_integer・conjugate）と INT_PROPS・FLOAT_PROPS（real・imag・numerator・denominator）。引数を渡すと CPython と同じ TypeError。messages-en に 4 つ。tests/cases に 6 本、ADR-025 例1〜3（cdc2147 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）3 通り。写し 6 つの印を ADR-025 に、ADR-024 に「ADR-025 で入れた」。npm test 817 件通過。重い確認 3 つは通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）35 通りすべて検出）。田中さん「流してコミットしてください」「push してください」でコミット 104c36b・push（CI 49123423858 成功）。**0.1.10**：コミット 4e054d6（push 済み、CI 49124264270 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.10 （手元の配布物と同じ sha256）、公開 run 49125904779 成功（Pages の lib/py-interpreter.js は 0.1.10 と同じ。int のメソッドが動く）
3. **functools.cached_property（ADR-026。田中さん「公開が済んだら functools.cached_property を進めてください」）**：functools.js に PyCachedProperty、builtins.js の getAttr でインスタンスの属性の後に見て、初めて引いたときだけ呼んで attrs に入れる（noteHeapWrite）。tests/cases に 3 本、ADR-026 例1・2（4e054d6 のエンジンで 2 件とも失敗）、わざと壊す確認（mutation）2 通り。写し 6 つの印を ADR-026 に、ADR-022・library.md／en の「ない」から外した。npm test 823 件通過、compare-tracking 156 本同じ。重い確認は通った（coverage:check 理由のない行 0。初めに知らせた functools.js の 2 行は、__doc__ の行を消し、属性がないときのテストを足した。test:dom 29 本・2059 件同じ、mutation 37 通り＋流し直しの 1 通り検出）。田中さん「流してコミットしてください」「push してください」でコミット・push。コミット ebf2fa1・push（CI 49162615126 成功）。**0.1.11**：コミット 5513f75（push 済み、CI 49163127093 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.11 （手元と同じ sha256）、公開 run 49163427212 成功（Pages の lib/py-interpreter.js は 0.1.11 と同じ）。気づいたこと（前から）：type(partial(f)).__name__ が functools.partial（CPython は partial）
4. **vars() とインスタンスの __dict__（ADR-027。田中さん「公開が済んだら vars() を進めてください」）**：values.js に instanceDict（インスタンスごとに 1 つの辞書。書き換えは dictSet・dictDelete・clearKeys の viewOf で attrs に書き戻す）と refreshInstanceDict（setAttr・delAttr・cached_property・dataclass の __init__ で呼ぶ）。前は obj.__dict__ が写しで、self.__dict__.update(...) が黙って何もしなかった。builtins.js に vars（引数なし・クラス・モジュール・列挙型のメンバーは「まだ対応していません」）。messages-en に 4 つ。tests/cases に 2 本、ADR-027 例1〜3（5513f75 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）2 通り足し、古くなった 2 通り（属性への代入の知らせ・cached_property）の壊す場所を直した。写し 6 つの印を ADR-027 に、library.md／en の扱えないものの行を直した。npm test 835 件通過、compare-tracking 158 本同じ。重い確認は通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、mutation 50 通りすべて検出）。田中さん「流してコミットしてください」「push してください」でコミット 6a96107・push（CI 49169174728 成功）。**0.1.12**：コミット aa2b9e4（push 済み、CI 49170880411 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.12 （手元と同じ sha256）、公開 run 49171067423 成功（Pages の lib/py-interpreter.js は 0.1.12 と同じ sha256）
5. **itertools.tee（ADR-028。田中さん「公開が済んだら itertools.tee を進めてください」）**：itertools.js に tee（共有の控え、いちばん遅いものより前を捨てる）。ついでに、組み込みの型の __name__ がモジュールの名前を付けたままだった（itertools.chain・functools.partial）のを、builtins.js の getAttr で最後の . より後にした（repr・エラーの文面は付けたまま）。cached_property の型の名前を functools.cached_property に戻した。messages-en に 1 つ。tests/cases に 3 本、ADR-028 例1〜3（aa2b9e4 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）3 通り。写し 6 つの印を ADR-028 に、ADR-022・ADR-026・library.md／en を直した。npm test 844 件通過、compare-tracking 161 本同じ。重い確認は通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、mutation 42 通りすべて検出）。田中さん「流してコミットしてください」でコミット 2f82085、「お願いします」で push 済み（CI 49174131712 成功）。**0.1.13**（田中さん「おねがいします」：版の書き換え・重い確認・コミット・push・CI の後に Release・公開まで）：版を 0.1.13 に、変更の記録に 0.1.13 の行。compare-lib-release：0.1.12 との違いは新しい 3 本 × 日英の 6 件と、cached_property の 3 本 × 日英の 6 件（型の名前が functools.cached_property に。値の JSON の type とエラーの文面。意図どおり）。重い確認は通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、mutation 2 通り検出）。コミット df07e82（push 済み、CI 49179864794 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.13 （手元と同じ sha256）、公開 run 49180082503 成功（Pages の lib/py-interpreter.js は 0.1.13 と同じ sha256）。この引継ぎの更新は文書だけなのでコミットしていない（HAR-008）
6. **class C(str, Enum)・class N(int, Enum)（ADR-029。田中さん「次の候補に挙がっているものを順に進めてください」。候補は「まだ対応していません」にそろえるだったが、開発でよく使うので動くようにした）**：classlib.js の builtinTypeBase（基底の int・str を列挙型と一緒なら隠れたクラスに置き換え。MRO は CPython と同じ）、印 enumStrValue（IntEnum・StrEnum だけ str()・format()・%s が値。auto() の名前の小文字も StrEnum だけ）、values.js の mixinStrValue。列挙型のない class MyInt(int) は「まだ対応していません」。tests/cases に 2 本、ADR-029 例1〜3（df07e82 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）3 通り、古くなった 1 通り（StrEnum の auto()）を直した。写し 6 つの印を ADR-029 に、ADR-024 に「ADR-029 で入れた」。npm test 851 件通過、compare-tracking 163 本同じ。重い確認は通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、mutation 68 通りすべて検出）。田中さん「お願いします」でコミットした（push していない）。push・Release は尋ねてから
7. 残りの候補（田中さん「順に進めてください」）：`functools.singledispatch`、`dict.update` のキーワード引数・組の並び、引数のない `vars()`・`locals()`・`dir()`

## 2026-12-12。async／await と asyncio（ADR-020）を入れて py-interpreter 0.1.2、抜け 2 つと XR-058 を直して 0.1.3 を push・Release・公開した）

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
