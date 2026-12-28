# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-29。特殊メソッドと str・dict・math の関数。ADR-052）

### 今の状態

- **自作のクラスの特殊メソッド（`__del__`・`__getattribute__` 以外）と `str.translate` などに対応した（版 0.1.26）**（12-29、田中さん「特殊メソッドと str.translate などの対応を進めてください」）
  - 作ったもの：`src/engine/special.js`、`super().__init__()`、`str.upper` のように型から取り出したメソッド、`tests/messages/`（例外の文面をまとめて CPython と比べる）、ADR-052 例1〜7、わざと壊す確認（mutation）の表
  - 確かめたこと：軽いテストは全種類通過（題材 4 本の出力と `tests/messages/` の文面は CPython と同じ）。ADR-052 の例は直す前の 7aa0a7f で 7 つとも失敗。書き込みの追跡のあり・なしは関係する題材 5 本で同じ
  - 重い確認（12-29、田中さん「重い確認を流してください」）：coverage:check 理由のない行 0（15421/15431）、test:dom 31 本・2201 件同じ。わざと壊す確認（mutation）は 115 通り中 2 通りを見逃した（`__new__` が別のクラスの物を返す・`__set__` のあるディスクリプター。題材が足りなかった）ので、`semantics_special_attributes.py` に例を足した
  - 流し直し：わざと壊す確認（mutation）は残りの 2 通りも検出、coverage:check 理由のない行 0（15421/15431）、test:alone 通過（コミットの印は 3 つとも今のソースと合う）
  - compare-lib-release（0.1.25 と 528 件）：違いは 12 件で、すべて意図どおり（新しい題材 4 本と、`dir(math)` に増えた名前、`|=` のエラーの文面。どれも日英で 2 件ずつ）
  - compare-tracking：264 本・237154 イベントがすべて同じ（約 20 分かかった）
  - **次にやること（田中さんの許可は 12-29 にすべてもらった）**：コミット → 台帳 XR-074 に Python の追加の対応を書いてコミット（open のまま）→ PyVisualizer を push（CI を見る）→ 台帳を push → 0.1.26 の Release → 公開（Pages の sha256 を比べる）
  - 見つけたが直していないもの：`raise` した例外の自作の `__str__` が CPython より 1 回多く呼ばれる。`math.prod()` の引数なしの文面（at least／exactly）。関数の属性（`f.count = 0`）・`f.__doc__` はまだ対応していない

- **台帳 XR-074 の Python の分を作ってコミットした（版 0.1.25）**（12-29、田中さんの依頼）
  - 作ったもの：`src/engine/unsupported.js`・`known-names.js`（`tests/tools/known_names.py` が作る）、まだ対応していない構文を `NotImplemented` に、まだ呼ばない特殊メソッドを知らせる。ADR-051 例1〜8、`tests/cases/semantics_inplace_ops.py`・`semantics_percent_int.py`、わざと壊す確認（mutation）の表に 8 通り、文書
  - 依頼にない直し（調べていて見つけた、エラーなしで違う答え）：複合代入がその場で書き換わらない、辞書の `|`・`Counter` の `&`・`|`、`%#x`・`%.3d`、文字列の中の `#` と行継続、`s = 'abc` を見逃す
  - 確かめたこと：ADR-051 の例は直す前の 329a280 で 8 つとも失敗。標準ライブラリ 498 ファイルで、正しいコードを書き間違いと言うものは 6 → 0 件
  - 重い確認（田中さん「重い確認を流してください」）：test:dom 31 本・2201 件同じ、わざと壊す確認（mutation）92 通りすべて検出。coverage:check 理由のない行 0（15085/15095。1 回目の 2 行はテストを足して埋めた）、test:alone 通過
  - compare-lib-release（0.1.24 と 520 件）：違いは 8 件で、すべて意図どおり（import できないモジュールの文面、`functools.cached_property` の属性の誤りに付いた補足、新しい題材 2 本）
  - 済み（12-29、田中さんの許可）：7aa0a7f を push（CI 52396040897 成功）、台帳 XR-074 に Python の済み（agentic-coding-notes 702560c、push 済み。Java・C++ がまだなので open のまま）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.25 、公開 run 52396347157 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.25.js は手元の配布物と同じ sha256）
  - コミットしていない変更：この引継ぎだけ（HAR-008。次の作業のコミットと一緒に出す）。このリポジトリの分は終わり
  - 次に対応する候補（田中さんに聞く）：`__getattr__`・`__iadd__`・`__int__`・`__index__`・`__new__`・`__setattr__`・`__reversed__`、`str.translate`・`dict.fromkeys`・`math.prod` など、開発で使うもの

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

### 次にやること

1. この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
2. （済み）台帳 XR-053 への段階 1 の記録（agentic-coding-notes 5c5e388）
3. **段階 2 をコミットした（push していない）**（田中さん「次へと進めてください」「進めてください」、12-15）：threads.js（Event・Condition・Semaphore・queue の待ち合わせ、main の終わりの処理 exitHooks）、lib/threading.js（Event・Condition・Semaphore・BoundedSemaphore）、lib/queue.js、lib/futures.js（ThreadPoolExecutor は CPython の thread.py と同じ手順・Future・as_completed・wait）、ドットを含む import、for 文が各回で待つ口（pyNextG）、with の終わりで待つ口（pyExitG）。★9（executor.map・as_completed の待ち方）・★10（既定の max_workers は 8）は案 a に決まった。前からのバグ：`str(KeyError("k"))` を `'k'` に、文が空のエラーを「Empty」だけに。tests/cases 9 本、サンプル 31_queue_pool.py、ADR-048 例9〜13、わざと壊す確認（mutation）の表に 6 通り
   - 確かめたこと：npm test 通過。compare-traces は 458 件のうち 16 件が違い、すべて意図どおり（スレッドの題材 7 本は threading モジュールの中身が 4 つ増えただけ、error_import_unknown は一覧に queue・concurrent.futures）。compare-tracking 237 本同じ。coverage:check 理由のない行 0。test:dom 30 本すべて同じ（新しいサンプル 31 は比べる相手なし）。わざと壊す確認（mutation）見逃しなし
   - 途中で直したこと：サンプル 31 とテストケース threads_executor.py は、CPython 側でプールのどのスレッドが仕事をするかが揺れたので sleep で決まるようにした。わざと壊す確認（mutation）が見逃した「空いているスレッドがあってもスレッドを足す」は、プールのスレッドの名前の一覧を表示して検出するようにした。coverage の抜け 12 行は threads_wait_for_join.py・error_futures_wait_return_when.py で埋めた
   - 田中さん「進めてください」（12-15）で、push・0.1.23 の版上げと Release・公開・台帳 XR-053 への記録を進めている。dab2aa7 は push 済み
   - 0.1.23 の版上げ（コミットしていない）：compare-lib-release は 0.1.22 と 28 件違い、すべて意図どおり（段階 2 の題材 11 本、error_import_unknown、RLock の repr が owner=0 になった 2 本）。変更の記録に書いた。版上げの後の確認：coverage:check 理由のない行 0、test:dom 31 本すべて同じ、わざと壊す確認（mutation）変わった 2 通り検出。版上げをコミットした（c2884b7）。台帳 XR-053 に段階 2 を書いた（agentic-coding-notes 2a9b365。台帳は push しない）。push 済み（c2884b7 まで。CI 49407429366・49409672025 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.23 、公開 run 49410872076 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.23.js は手元の配布物と同じ sha256、画面にサンプル「Queue and thread pool」が入っている）。この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
   - scratchpad の HEAD の worktree（head2）は消した
4. （済み）田中さん「次へ」で選んだ「台帳 XR-053 を閉じる」：status: done にして、Java・C++・Python のコミットを「済み」に書いた（agentic-coding-notes d578f8a。台帳は push しない）。docs/feature-parity.md の Py の列（`✗ threading`）は、ほかのセッションが書き換え中（コミットしていない変更がある）なので触っていない
5. 次の候補：学期後に XR-001（作業ブランチのマージ）・XR-009（ハーネスの共有の置き場）・Phase 6。わざと壊す確認（mutation）の全部の通りは最後が 2026-12-07（流すかは田中さんに聞く）

### 利用者とのやり取りで決まっていること

- 使う場面が限られるもの（複素数・@ 演算子・bytes・except*・型引数・type 文・ABCMeta 以外の metaclass・Flag・eval/exec・ascii など）は、今は実装しない。ファイルの読み書き（open）は、ほかの言語と一緒に検討する（2026-12-14、田中さん）
- 開発でよく・ときどき使うものの残り（`import os.path`・`os`、async ジェネレーター・async の内包表記・aiter／anext、dataclass の kw_only・slots と field の kw_only・metadata、functools.partialmethod、vars() のクラス・モジュール、dir() の関数）は今は扱わず「まだ対応していません」の扱い（2026-12-14、田中さん。ADR-044）。decimal・fractions・textwrap も今は扱わない
- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
