# CLAUDE.md

<!-- 反映済み: ADR-053 -->

このファイルは、Claude Code がこのリポジトリで作業する際のガイドです。

## プロジェクト概要

**PyVisualizer** は、[JSVisualizer](../JSVisualizer)（JavaScript プログラムの実行過程を可視化する教育用 Web アプリ）の Python 版です。将来 C++・Java も追加できる「多言語の実行可視化基盤」に育てることを前提に設計します。

方針の要点（詳細は [docs/development-plan.md](docs/development-plan.md)）：

- **評価器は Python 用に新しく書く**。JS の AST に変換して [JSInterpreter](../JSInterpreter) の評価器で動かす方式は、Python と意味が違う（`[1,2]+[3]`、`-7 % 3`、`if []:` など）ため採らない
- **共通化はトレース（実行状態の配列）より上の層で行う**。JSInterpreter の `Recorder`・ステップ操作・TraceEvent 形式と、JSVisualizer のビュー・BhvVisualizer 連携を共有する
- **実行時の状態はすべて配列に記録する**（オムニシェント・デバッグ。JSInterpreter と同じ方式）
- AST のノード型名は、意味が同じ構文には JS（ESTree）の名前を流用し、Python 固有の構文には新しい型を足す
- 言語ごとの差（ノードの分類・値の表示・エディタ・サンプル）は **LanguageProfile** でフロントエンドに渡す
- パーサーは `@lezer/python` ＋ 自前の AST 変換（インデントの検査と構文エラーの説明は自前）で確定（Phase 0 で評価）

[BhvVisualizer](../BhvVisualizer)（学習ログの収集・分析）と組み合わせて授業で使えるようにすることも目標です。

**現在のステータス**（2026-12-01）: **Phase 0〜5 は済み**。https://tntetsu.github.io/PyVisualizer/ に公開している（**公開はワークフローの手動の実行（workflow_dispatch）だけ**で、main への push ではテストとビルドだけ。手動の実行は、実行する前に確認を取る）。Phase・公開後の修正（ADR-008〜）の内容と報告書は [docs/development-plan.md](docs/development-plan.md) の 3 節の表（経緯はそちらを正とし、ここには書き足さない）。ハーネス（hooks・印・わざと壊す確認。CppVisualizer の写し）は [docs/harness/](docs/harness/README.md)。今の作業の状態と次にやることは [docs/handoff.md](docs/handoff.md)。どの文書が正で、どれが写しかは [docs/sources-of-truth.md](docs/sources-of-truth.md)。

## 関連リポジトリ

| リポジトリ | 役割 | PyVisualizer との関係 |
|---|---|---|
| [../JSInterpreter](../JSInterpreter) | JS インタプリタ（`JSDebugger`・`Recorder`） | 共通コア `js-interpreter/core` をここに切り出して共有する（Phase 1 完了。作業ブランチ `feature/interp-core`、worktree `../JSInterpreter-core`） |
| [../JSVisualizer](../JSVisualizer) | 可視化フロントエンド（ビュー 20 種前後） | フロントエンドを言語非依存にして共有する（Phase 3） |
| [../BhvVisualizer](../BhvVisualizer) | 学習ログ収集・分析（Firebase） | `codes.language` を追加して Python のコードも扱う（Phase 6） |

## リポジトリ全体の地図

Visualizer のファミリーと、その記事・論文・ノートのリポジトリの一覧・作った順番・依存と参照の関係は、[../agentic-coding-notes/docs/projects-map.md](../agentic-coding-notes/docs/projects-map.md)（非公開）にまとめている。ここには写さず、このリポジトリに要る依存先だけを書く。新しいリポジトリを作ったら、地図に 1 行足す。

**他のリポジトリの参照と更新**（正は地図の同じ名前の節）：他のリポジトリの内容は自由に参照してよい。更新（書き換え・コミット）は田中さんが許可したときだけ行い、push・公開はそのたびに確認を取る。ただし、授業で稼働中の JSVisualizer・JSInterpreter・BhvVisualizer の main は、学期中は許可があっても更新しない（多言語化の変更は `../JSVisualizer-multilang`・`../JSInterpreter-core` に足す）。コード・テスト・CI を変えるときは、そのリポジトリで起動したセッションで行う（別のセッションからでは、そのリポジトリの CLAUDE.md と hooks が効かない）。agentic-coding-notes・作業ブランチの worktree は、ほかのセッションも同じ作業ツリーを使う。コミットするときは `git -C <リポジトリ> status --short` を見て、自分が変えたファイルだけを名指しして `git add` する（`git add -A`・`git commit -a` は hook `command-guard.py` が止める。HAR-007、台帳 XR-013）。push の前は `git -C <リポジトリ> log --oneline @{u}..HEAD` で出ていくコミットが自分のものだけかを見て、push だけのコマンドで、確かめた先頭のコミットを名指しして行う（`git -C <リポジトリ> push origin <コミット>:main`。ほかのコマンドとつなぐ・名指ししないと hook が止める。HAR-011・HAR-018）。

**共通コア・JS のエンジンのタグを上げる依頼**（2026-12-08、田中さんが決めた）：JSInterpreter の feature/js-lezer のセッション（jsinterpreter-lezer）から、共通コア（multilang-core-*）・JS のエンジン（multilang-lezer-*）のタグを上げる依頼が来たら、次までは田中さんに尋ねずに進めてよい：deploy.yml のタグ（INTERP_CORE_REF・INTERP_LEZER_REF）と CLAUDE.md のタグの一覧の書き換え、いつもの確認（重い確認は、ほかのセッションと重ならないよう 1 つずつ）、このリポジトリへのコミット、台帳 XR-037 への 1 行のコミット（台帳は push しない）。
共通コアが変わるときは、いつもの確認に加えて、古いタグの共通コアと新しいタグの共通コアで、このリポジトリの題材とテストのプログラムの止まり方（humanStep の停止点・ステップ数・出力・エラーの文面）を比べる（いつもの確認は、前も後も手元の今の共通コアで比べるので、共通コアの違いが見えない）。依頼に書かれていない違いがあれば、「想定していないこと」として田中さんに尋ねる。
済んだら依頼元に、コミットの番号と確かめたこと（test:dom の結果と、依頼に書かれた振る舞いの変化を確かめた結果）を返す。
**push・公開は、依頼元のセッションが田中さんの許可を取って、コミットを名指しした形で行う**（このセッションでは push しない）。push の後の CI の結果は、依頼元のセッションが見て、このリポジトリのセッションに一言返す（成功なら run の番号、落ちたらその知らせ。落ちたときに直すのはこのリポジトリのセッション）。
想定していないこと（ハーネスの新しい HAR でコミットが止まる、画面や止まり方が意図せず変わるなど）は、これまでどおり田中さんに尋ねる。

## リポジトリ構成

```
PyVisualizer/
├── src/app.js                # PyVisualizer の入口（register-python.js → JSVisualizer の app.js の順に import）
├── src/register-python.js    # JSVisualizer のフロントエンドに Python の言語プロファイルを登録する
├── src/lang/python.js        # Python の言語プロファイル（エンジン・エディタ・色分け・実行トレースの行・valueModel。ADR-004）
├── src/engine/               # Python エンジン（Phase 0 のスパイクで作成、Phase 2 の土台）
│   ├── parse.js              # Lezer の木 → AST、インデントの検査、構文エラーの日本語説明
│   ├── interpreter.js        # 評価器（LEGB スコープ・Python の演算）。ジェネレーター関数で、js-interpreter/core の Recorder・Scope、駆動役 drive()（ADR-015）・書き込みの追跡 TrackingRecorder（ADR-016）を使う。中身を書き換えたら noteHeapWrite()（台帳 XR-030）
│   ├── builtins.js           # 組み込み関数・list/str/dict・int/float（ADR-025）のメソッド・f 文字列の書式指定
│   ├── values.js             # 値の表現（int の number/BigInt・PyFloat・tuple・set・PyDict・PyRange。ADR-002・005）、repr/str、比較、反復、インスタンスの __dict__（ADR-027）
│   ├── objects.js            # クラス（PyClass・C3 の MRO）・インスタンス・例外のクラスの階層・特殊メソッドの呼び出し（ADR-006）
│   ├── flows.js              # 記録器 PyRecorder：共通コアの FlowRecorder（ジェネレーター関数を実行の流れ flow・flows として記録する。ADR-018、台帳 XR-026）の派生。記録の深さのずらしだけを足す
│   ├── modules.js            # import できるモジュール（実行ごとに作る。ADR-007・013）
│   ├── asyncio.js            # async／await のイベントループ（仮の時計）・タスク・Future と asyncio のモジュール（ADR-020）。タスク 1 つを実行の流れ 1 本にする
│   ├── threads.js・race.js   # スレッドのスケジューラー（止まる所でだけ切り替える・仮の時計・デッドロックの検出）とデータ競合の候補（ベクトル時計）。JavaVisualizer の写し（ADR-048）。モジュールは lib/threading.js（段階 2 の Event・Condition・Semaphore も）・lib/queue.js・lib/futures.js（concurrent.futures）
│   ├── lib/                  # math 以外のモジュール：random.js（CPython と同じ MT19937）・datetime.js（datetime・time）・collections.js（collections・copy・statistics・string）。ADR-013。classlib.js（enum・dataclasses・abc。ADR-021。IntEnum・StrEnum は ADR-024、class C(str, Enum) は ADR-029）。heapq.js（ADR-013 の追記）・itertools.js・functools.js（lru_cache・partial は呼び出しを任される「呼べる物」。cached_property は ADR-026、singledispatch は ADR-030、singledispatchmethod は ADR-033）・typing.js（型の値 PyTypeExpr と __future__。ADR-022）。namedtuple.js（名前付きタプル：tuple にクラスの印 pyCls を付けた値。ADR-023）。json.js（dumps・loads・JSONDecodeError。ADR-040）・re.js と re-core.js（正規表現。re-core.js は CPython の re/_parser.py の写しとバックトラックの照合。ADR-041）。sys.js（標準入出力・exit・setrecursionlimit。ADR-044）・bisect.js と operator.js（ADR-045）
│   ├── dir-names.js          # dir() の名前の表（CPython 3.12 の dir(object())・組み込みの型・例外。ADR-036）
│   ├── signatures.js         # 組み込み関数・メソッドの引数の決まりの表と照合（多い・足りない・知らない名前・まだ使わない引数。ADR-049）。関数を足したら 1 行書く
│   ├── unsupported.js        # まだ対応していない名前と書き間違いを見分ける。まだ呼ばない特殊メソッドを知らせる（ADR-051）
│   ├── special.js            # 自作のクラスの特殊メソッドのうち、値の変換（__int__・__index__ など）と object の既定の動き（ADR-052）
│   ├── known-names.js        # CPython 3.12 にある名前の表。手で書かず tests/tools/known_names.py で作る。対応するモジュールを足したら作り直す（ADR-051）
│   ├── text.js               # 文字列の切り分け・検索（split・rsplit・splitlines・find など）と大文字・小文字の変換（title・capitalize・swapcase。ADR-053）の計算
│   ├── messages-en.js        # エラーメッセージの英語化（日本語の文型 → CPython と同じ英語。ADR-010）
│   └── py-debugger.js        # PyDebugger（TraceDebugger の派生、PY_NODE_CATEGORIES。流れのあるトレースの「人」の停止点を足す（ADR-018）。debugger-adapter.js が使う名前でも export）
├── src/lib/                  # インタープリター単体（py-interpreter）の入口（ADR-019）：py-interpreter.js（約束する export だけ。投げない run・createDebugger・traceToJSON）・to-json.js（値の JSON の形・切り離した repr）・version.js（版）
├── lib/example.html          # インタープリター単体の最小の利用例（ビルドが web/lib/ にコピーする）
├── samples/                  # Python のサンプル 31 本（JSVisualizer の組み込みサンプルに対応）と samples.json（表示名・分類・既定。ビルドが食い違いを検出する）
├── manual/                   # 利用者向けマニュアル（manual.html・manual.en.html と ja/・en/ のスクリーンショット）。ビルドが web/ にコピーする
├── .github/workflows/deploy.yml  # CI（push・PR で coverage:check とビルド）と GitHub Pages への公開（手動の実行だけ）。兄弟リポジトリはタグで固定して clone
├── .claude/                  # ハーネス：settings.json（権限・hooks の登録）と hooks/（運用中の main を守る・危ないコマンド・コミットの前の印・台帳・引継ぎ）。docs/harness/README.md
├── tests/
│   ├── oracle.test.js        # CPython（python3）を正解とした比較（samples/ と tests/cases/）
│   ├── parse.test.js         # 構文エラーの検出と説明、AST の形
│   ├── trace-builder.test.js # トレースを JSVisualizer の TraceBuilder に通す
│   ├── trampoline.test.js    # 駆動役と、評価器の yield の付け忘れ（ソースを読む。ADR-015）
│   ├── ui-deep-recursion.test.js # 呼び出しの深さの上限の再帰でも、画面が最後まで進み全タブでエラーが出ない（ブラウザ。HAR-012）
│   ├── write-tracking.test.js # 書き込みの追跡のあり・なしでトレースが同じか（ADR-016。全部は scripts/compare-tracking.mjs）
│   ├── debugger.test.js      # PyDebugger と共通コアの組み合わせ（LoopBinding・tuple のクローン・出力の断片）
│   ├── line-state.test.js    # 変数の状態の変化の列を CPython と比べる（tools/trace_states.py が CPython 側）
│   ├── adr-examples.test.js  # 利用者に見える ADR の例をそのままテストにしたもの（テスト名に ADR 番号）
│   ├── messages-en.test.js   # エラーメッセージの英語化。エンジンのソースからメッセージを集めて訳し漏れを検出する（ADR-010）
│   ├── format.test.js        # 書式指定（f 文字列・format()）と小数の repr を CPython と比べる（ADR-011）
│   ├── precedence.test.js    # 演算子の優先順位と結合の向きを、乱数で作った 1150 個の式で CPython と比べる（ADR-014）
│   ├── value-model.test.js   # CPython と比べられない所（画面への値の見せ方・id()・今の時刻・種のない random）
│   ├── harness.test.js       # hooks・設定・CI のタグ・画面の取り込みの部品のテスト
│   ├── docs.test.js          # 文書の約束（ADR の例のテスト・リンク・HAR の索引・反映済みの印・引継ぎの大きさ・台帳の番号）
│   ├── manual.test.js        # マニュアルの画像・リンク、日英の節・画像・使える範囲の表のコードの並び
│   ├── library.test.js       # インタープリター単体の配布物そのものを Node とブラウザで import する（export の一覧・結果の形・値の JSON・CLI・利用例・Known Limitations の例。ADR-019）
│   ├── coverage-allowlist.json  # テストが通っていない行と、届かない理由（npm run coverage:check）
│   ├── tools/known_names.py  # 名前の表 src/engine/known-names.js を CPython から作る（ADR-051）
│   ├── tools/trace_states.py # CPython で sys.settrace を使い、変数の状態の変化の列を JSON で出す
│   ├── messages/             # 例外の文面をまとめて CPython と比べるプログラム（messages-en.test.js が英語表示で動かす。ADR-052）
│   └── cases/                # 意味論・例外の比較用の Python プログラム
├── scripts/
│   ├── build.mjs             # web/ にビルド（JSVisualizer のフロントエンド＋Python のプロファイル。CodeMirror の重複を避ける）
│   ├── capture-spike.mjs     # 全サンプル × 全タブのスクリーンショットとブラウザのエラーを収集
│   ├── capture-manual-screenshots.mjs  # マニュアルのスクリーンショットを manual/ja・manual/en に撮り直す
│   ├── compare-js-core.mjs   # JSInterpreter の master と作業ブランチで JS のトレースを 1 件ずつ比べる
│   ├── capture-js-dom.mjs    # JSVisualizer（JS 版）の全サンプル・全タブの画面の状態を記録し、2 つのビルドを比べる（Phase 3）
│   ├── capture-dom.mjs       # 画面の回帰テスト（npm run test:dom）。HEAD と作業中のソースで、全サンプル × 5 位置 × 全タブの表示を比べる
│   ├── build-lib.mjs・lib-releases.mjs・compare-lib-release.mjs  # インタープリター単体：配布物を作る（--release）・Release に出した版を Pages の lib/ に取ってくる・前の Release とトレースを比べる（ADR-019）
│   ├── compare-traces.mjs    # 全サンプル・テストケースのトレースを控えて、前と後で比べる（土台を替えるとき。CppVisualizer の写し）
│   ├── coverage-check.mjs・mutation-check.mjs・harness-stamp.mjs  # カバレッジの抜け・わざと壊す確認（mutation）・確認の印
│   ├── test.mjs              # npm test・test:alone（深い再帰の画面のテストだけを単独で流す。一覧は lib/alone-tests.mjs。HAR-020）
│   ├── doctor.mjs・shot.mjs・run.mjs  # 環境の点検・1 つの場面の撮影・エンジンだけで実行
│   └── lib/                  # 画面の取り込み（dom-capture.mjs・page-snapshot.mjs）・配信（serve-free.mjs）・撮影（py-page.mjs）・作業ツリー（worktree-overlay.mjs）
├── web/                      # ビルド出力（gitignore 対象）
├── docs/
│   ├── development-plan.md   # 開発計画書（アーキテクチャ・フェーズ・リスク・決定事項）
│   ├── multilang-plan.md     # 多言語化の計画（Java・C／C++・Go・TypeScript・JS の Lezer 化。各リポジトリの計画書の出発点）
│   ├── phase0-report.md      # Phase 0 の報告書（共通化の検証、ビューごとの問題、Lezer の評価）
│   ├── phase1-report.md      # Phase 1 の報告書（共通コアの中身、Phase 0 の項目の解消、検証の方法）
│   ├── phase2-report.md      # Phase 2 の報告書（辞書・大きな整数・連続代入、変数の状態の比較テスト）
│   ├── phase3-report.md      # Phase 3 の報告書（言語プロファイル、JS 版の画面の一致の確認、Python 版の画面）
│   ├── phase4-report.md      # Phase 4 の報告書（サンプル、マニュアル、デプロイの準備）
│   ├── phase5-report.md      # Phase 5 の報告書（基本の拡張・例外・class・import math と input()）
│   ├── phase0/               # 報告書のスクリーンショット
│   ├── harness-plan.md       # ハーネス・コンテキストの計画（2026-11-30）
│   ├── harness/              # ハーネスの記録（ルール → 仕組み → テストの表、HAR-001〜）
│   ├── handoff.md            # 引継ぎ（今の状態だけ。古い分は handoff-history.md）
│   ├── sources-of-truth.md   # 事柄ごとの正の文書と写し
│   ├── library.md・library.en.md  # インタープリター単体の使い方（API・トレースの形式・値の JSON の形・Known Limitations・変更の記録）
│   ├── library-plan.md       # インタープリター単体の配布の計画（エンジン・共通コアが変わったときの手順は 7 節）
│   └── adr/                  # Architecture Decision Records（ADR-001〜）
├── CLAUDE.md                 # このファイル
├── README.md / README.en.md
└── LICENSE
```

## コマンド

```bash
npm install                            # 兄弟ディレクトリに ../JSInterpreter-core・../JSVisualizer が必要（file: 依存。下記）
npm test                               # 全テスト（node:test。CPython との比較に python3 が必要。約 10 秒）
npm run coverage:check                 # カバレッジの抜けの確認：テストが通っていない行のうち、理由（tests/coverage-allowlist.json）のないものを一覧にする
npm run test:alone                     # 単独で流すテスト（深い再帰の画面）だけ。coverage:check・mutation:check を -- --defer-alone で流したあとに（HAR-020）
npm run test:dom                       # 画面の回帰テスト：HEAD（--base で変更可）と作業中のソースで、全サンプル × 5 位置 × 全タブの表示を比べる（約 4 分）
node scripts/capture-dom.mjs --base-visualizer <画面のタグ>   # 比べる相手だけ古い画面でビルドする（画面のタグを上げるとき）
node scripts/capture-dom.mjs --base-core <共通コアのタグ>   # 比べる相手だけ古い共通コアでビルドする（共通コアのタグを上げるとき）
npm run mutation:check                 # わざと壊す確認（mutation）：表の壊し方をテストが見つけるか（前に通ってから壊すファイル・テストのファイル・壊し方が変わった通りだけ。-- --all で全部（約 3 分））
npm run doctor                         # 開発環境の点検（python3・兄弟の worktree のタグ・Chromium・hooks）
node scripts/run.mjs program.py [--lang ja] [--trace out.json]   # エンジンだけで実行（インタープリター単体の CLI の元。既定は英語。同じ名前の .stdin を input() が読む）
node scripts/build-lib.mjs [--release] # インタープリター単体の配布物を dist/ に作る（--release は版の付いた名前。Release の作成は確認を取ってから。docs/library.md）
node scripts/compare-lib-release.mjs   # 前に Release に出した配布物と今のソースで、全サンプル・テストケースのトレースを比べる（約 75 秒。版を出す前）
node scripts/shot.mjs 14_binary_tree --human 6 --tab memory -o <出力.png>   # 1 つの場面の撮影
node scripts/harness-stamp.mjs check coverage｜test-dom   # 印が今のソースと合うか（わざと壊す確認は node scripts/mutation-check.mjs --status [ファイル…]）
node scripts/build.mjs --serve         # http://127.0.0.1:8123/ で確認（ふさがっていれば次のポート）
node scripts/capture-manual-screenshots.mjs   # 画面を変えたらマニュアルのスクリーンショットを撮り直す
node scripts/capture-spike.mjs <出力先> [サンプルid...]   # スクリーンショットの収集
node scripts/compare-js-core.mjs       # JSInterpreter の master と作業ブランチで JS のトレースが一致するか
node scripts/compare-traces.mjs --save｜--check <記録.json>   # 全サンプル・テストケースのトレース（同一性の形まで）・出力・エラーを控えて、前と後で比べる（土台を替えるとき。台帳 XR-030）
node scripts/compare-tracking.mjs      # 書き込みの追跡（ADR-016）のあり・なしで、全サンプル・テストケースのトレースが同じか（約 20 分（2026-12-29 に計測。深い再帰の題材が遅い）。ファイルを渡せば一部だけ。評価器に書き換えの所を足したら）
```

> **依存先**：`js-interpreter` は JSInterpreter の作業ブランチ `feature/interp-core` を指す（`file:../JSInterpreter-core`。`git -C ../JSInterpreter worktree add ../JSInterpreter-core feature/interp-core` で作る）。共通コア（`js-interpreter/core`）は main（master）にはまだない（学期後にマージ）。`js-visualizer` は JSVisualizer の作業ブランチ `feature/multilang` を指す（`file:../JSVisualizer-multilang`。`git -C ../JSVisualizer worktree add ../JSVisualizer-multilang feature/multilang` で作る。言語プロファイルは main にはまだない）。CI（`.github/workflows/deploy.yml`）は、兄弟リポジトリをブランチの最新ではなくタグ（ワークフローの `env`）で固定して取得する。いまの最新は JSInterpreter の `multilang-core-2026.12.15`・`multilang-master-2026.11.25.2`・`multilang-lezer-2026.12.29`（共通コアは 2026-12-15 に上げた。JS のエンジンは 2026-12-29 に上げた。台帳 XR-037：画面の `build:interp` が JS のエンジンを feature/js-lezer（`../JSInterpreter-lezer`）から作る。CI はそこを取って `npm ci` してから画面を作る。master は画面の package.json の `file:../JSInterpreter` のために残す。手元の作業ツリーの点検は `npm run doctor`）、JSVisualizer の `multilang-2026.12.12`（2026-12-15 に上げた。言語プロファイルの `messages` を使うため。CI のタグと同じことを `tests/harness.test.js` が確かめる）。土台を変えたら兄弟リポジトリに新しいタグを付け、`env` を書き換える（[docs/multilang-plan.md](docs/multilang-plan.md) 3.1 節）。

> テストは Jest ではなく Node 標準の `node:test` を使う（ES modules のまま追加の設定なしで動くため）。

## 作業上の注意

### 本番稼働中の兄弟リポジトリへの変更

JSVisualizer と BhvVisualizer は「ソフトウェア基礎論」（2026-09-30〜）で本番稼働中。BhvVisualizer は JSVisualizer の公開版を `<iframe>` で埋め込んでいるため、JSVisualizer の main への push はその日のうちに学生の画面を変える。

- JSInterpreter・JSVisualizer・BhvVisualizer への変更（共通コアの切り出し、フロントエンドの言語非依存化など）は**ブランチで進め、main へのマージは学期後（2027年2月以降）**。マージの前には必ず確認を取る
- 作業ブランチは `git worktree` で別ディレクトリ（例：`../JSInterpreter-core`、`../JSVisualizer-multilang`）に取り出す。元の作業ディレクトリは main のまま残す（授業中の修正用）。PyVisualizer の `file:` 依存は worktree 側を指す
- 変更する場合は、それぞれのリポジトリの CLAUDE.md の手順（回帰テスト・ドキュメント更新・評価計画への記録）に従う
- 運用中の 3 つのリポジトリ（`../JSVisualizer`・`../JSInterpreter`・`../BhvVisualizer`）は書き換えない（**hook が強制する**：`.claude/hooks/protect-production.py`）

### 確認を取ること

- push、GitHub のリポジトリの作成・公開設定の変更、タグの push、公開（ワークフローの手動の実行）につながる操作は、実行する前に確認を取る（**hook が強制する**：`.claude/settings.json` の `permissions.ask` と `.claude/hooks/command-guard.py`）
- **CI を無駄に走らせない**（HAR-008。利用者の依頼）：文書だけ（`docs/`・直下の `*.md`）の push では CI は走らない（`deploy.yml` の `paths-ignore`）。公開の結果を引継ぎに書くだけのコミットは、すぐには push せず、次の作業のコミットと一緒に出す。公開の手動の実行の最中に push しない
- **引継ぎは、頼まれなくても応答を終える前に今の状態にする**（利用者がいつセッションを終えても、次のセッションで続きができるように）。[docs/handoff.md](docs/handoff.md) の「0. 最新」に、済んだこと・コミットしていない変更・push や公開の有無・確認待ちのこと・次にやることを書く（**hook が強制する**：Stop の hook `.claude/hooks/handoff-gate.py`。セッションの始まりには、SessionStart の hook `.claude/hooks/handoff-show.py` が「0. 最新」を表示する）
- ADR を足したら、写しの文書（[docs/sources-of-truth.md](docs/sources-of-truth.md) の 2 節）を読んで追いつかせ、「反映済みの印」を上げる（`tests/docs.test.js` が失敗して知らせる）

### ドキュメント

- ドキュメントは日本語で書く
- 設計上の決定は `docs/adr/ADR-NNN-*.md` に記録する（JSVisualizer と同じ流儀）
- 計画・方針を変えたら [docs/development-plan.md](docs/development-plan.md) とこのファイルのステータスを更新する

### テスト

**利用者に見える ADR には例とテストを付ける**（2026-11-25、JSVisualizer と同じ約束）：画面やステップ実行で何が表示される／されないかを決める・直す ADR には、利用者に見える例（入力のプログラムと「表示される／されない」）を実装用語なしで書き、同じ例をテストにする（テスト名に ADR 番号を入れる。`tests/adr-examples.test.js`）。テストは、直す前のコードで失敗することを確かめてから足す。内部の構造だけの ADR には求めない。

Python の意味論の正しさは、同じプログラムを CPython（`python3`）でも実行して比較するテストで確認する（[docs/development-plan.md](docs/development-plan.md) 4.3 節）。出力と例外の種類（`tests/oracle.test.js`。英語表示でも実行し、出力と例外のメッセージを CPython と比べる。ADR-010）と、変数の状態の変化の列（`tests/line-state.test.js`）の 2 つを比べる。`samples/` と `tests/cases/` に置いた `.py` は自動で両方の対象になる（`error_`（例外で終わる）・`output_`（`sorted` が特殊メソッドを呼ぶ順序など、変数の状態を比べられない）で始まるテストケースは出力の比較だけ）。`input()` で読む行は、同じ名前の `.stdin` ファイルに書く（CPython 側は `tests/tools/run_echo.py` で、読んだ行を表示する形にそろえる）。1 行に複数の文を書くと変数の状態の比較が合わなくなるので書かない。

**コミットの前の確認**（**hook が強制する**：`.claude/hooks/commit-gate.py` が、確認が通ったときに書かれる印 `.harness/*.json` を照らし合わせる。[docs/harness/README.md](docs/harness/README.md)）：

- `src/`・`tests/`・`samples/` を変えたら `npm run coverage:check`。テストが通っていない行のうち、`tests/coverage-allowlist.json` に理由のないものが出たら、CPython と比べられるものは `tests/cases/` に、比べられないものは `tests/*.test.js` にテストを足す。届かない守りの行だけ、理由を書いて登録する。CI も同じものを流す
- 画面に出るもの（エンジン・言語プロファイル・画面の入口・サンプル）を変えたら `npm run test:dom` を流し、出た違いが意図どおりかを読む。表示が変わったときは、コミットのメッセージに「test:dom」と意図を書く
- テスト・hook を変えたら `npm run mutation:check`（わざと壊す確認（mutation）。壊し方の表は `scripts/mutation-check.mjs`。テストを弱めていないかの確認）。ふだんは変わった通りだけを流す（コミットするファイルに関わる通りの印を hook が照らし合わせる）。全部の通り（`-- --all`）は高々 1 日 1 回、人の手で流す。CI には載せない（HAR-015、台帳 XR-034）
- 文書（CLAUDE.md・`docs/`・README・`manual/`）を変えたら、hook がその場で `tests/docs.test.js`・`tests/manual.test.js` を流す
- 3 つの確認が要るときは、1 つのコマンドで `&` と `wait` で同時に流し、`run_in_background` で終わりの知らせを待つ（わざと壊す確認は作業ツリー 4 つで並べる。2026-12-05 に 3 つ同時で約 5 分）。`coverage:check` と `mutation:check` には `-- --defer-alone` を付け、3 つとも終わってから `npm run test:alone` を流す（深い再帰の画面のテストは、同時に流すとメモリが足りずに時間切れになりうるので単独で流す。流すまでコミットの印が付かない。HAR-020）。終わりを `while pgrep -f …` で待たない（自分に当たって抜けない。hook が止める。HAR-013）
