<!-- 反映済み: ADR-053 -->
# PyVisualizer 開発計画（初版 2026-11-24）

JSVisualizer の Python 版を作る。将来 C++・Java も追加できる「多言語の実行可視化基盤」に育てることを前提に設計する。

## 1. 結論：できるか

**できる。ただし「レクサーとパーサーだけ差し替える」は不可**で、共通化の単位を「評価器」ではなく「トレース（実行状態の配列）とそれを扱う層」に置く必要がある。

### 1.1 パーサー差し替えだけでは済まない理由

Python のコードを JS の AST に変換して JSInterpreter の評価器で実行すると、「Python の見た目で JS の意味」になる。教育用ツールでは誤った意味を見せること自体が致命的。

| 例 | Python の結果 | JS 評価器で動かした結果 |
|---|---|---|
| `[1, 2] + [3]` | `[1, 2, 3]` | `"1,23"` |
| `-7 % 3` / `7 // 2` | `2` / `3` | `-1` / `//` が存在しない |
| `if []:` | 偽 | 真（JS の `[]` は truthy） |
| `[1] == [1]` | `True` | `false` |
| `1 < x < 10` | 連鎖比較 | `(1 < x) < 10` |
| `print(1.0)` | `1.0` | `1` |
| ブロックスコープ | なし（関数単位、`global`/`nonlocal`） | `let` のブロックスコープ |
| デフォルト引数 | `def` 時に 1 回だけ評価 | 呼び出しごとに評価 |

### 1.2 共通化できる範囲・できない範囲

調査（JSInterpreter `85025c0`、JSVisualizer `b2d6060`）で確認した結合点：

| 層 | 現状 | Python 版での扱い |
|---|---|---|
| `Recorder`（`interpreter.js` 40–168行） | enter/exit を `trace` 配列に記録。言語非依存 | **そのまま共通化** |
| `JSDebugger` のステップ操作（stepIn/Over/Out/Back/continue） | `trace` の cursor 操作だけ | **そのまま共通化** |
| `JSDebugger.humanStep` の停止点ルール | `'CallExpression'` などの nodeType 名を直接参照 | 言語ごとの**ノード分類表**で差し替え |
| `Environment` / スナップショット | ブロックスコープ前提。`deepClone` は `__type__` を見て値を判別 | 基底クラスを共通化し、スコープ規則と値のクローン方法を言語ごとに渡す |
| `evaluate` 本体（約1000行） | JS の意味論そのもの | **言語ごとに書く**（if/while/return/break など制御構造の骨格は共通ヘルパーにできる） |
| 組み込み（`console`, `Math`, `Array`…） | ホストの JS オブジェクトをそのまま渡している | **言語ごとに書く**（`print`, `range`, `len`, list/dict のメソッド…） |
| JSVisualizer の各ビュー | `trace-builder.js`（nodeType 参照 54 箇所）、`expr-trace`・`subst-trace`・`trace-table`・`line-trace`・`exec-trace` が nodeType 名を直接参照。`format.js`・`memory-view` などが `Array.isArray` やオブジェクトのキーで値を判別し、JS の表記（`undefined`, `{a: 1}`）で表示 | **言語プロファイル**（ノード分類表＋値の表示方法）経由に書き換える |
| `debugger-adapter.js` | `JSDebugger` を包む 1 ファイル。エンジンとの境目 | エンジンを差し込む場所にする |

つまり「パーサー＋評価器（＋組み込み）」を言語ごとに書き、**それより上（トレース・デバッガー・ビュー・BhvVisualizer 連携）はすべて共通**にする。ビューは 1 万行超あるので、ここを共通にできれば言語追加のコストは大きく下がる。

## 2. アーキテクチャ

```
┌─────────────────────────────────────────────────────────────┐
│ 可視化フロントエンド（JSVisualizer の src を言語非依存化）        │
│   views / components / step-controller / trace-builder       │
│   ↑ LanguageProfile（ノード分類・値の表示・エディタ・サンプル）  │
├─────────────────────────────────────────────────────────────┤
│ interp-core（JSInterpreter から切り出す）                      │
│   Recorder / DebuggerBase / EnvironmentBase / 制御シグナル     │
│   TraceEvent スキーマ / ExecutionError                         │
├───────────────┬───────────────┬──────────────┬──────────────┤
│ JS エンジン     │ Python エンジン │ (Java)       │ (C++)        │
│ 既存 lexer/    │ Lezer→AST 変換 │              │              │
│ parser/評価器  │ 評価器・組み込み │              │              │
└───────────────┴───────────────┴──────────────┴──────────────┘
```

### 2.1 共通の契約（ここを固めるのが計画の中心）

1. **TraceEvent スキーマ**：現行の `{phase, nodeType, loc, end, depth, callDepth, callStack, env, frameEnvs, globalBlockVars, value, matchIdx}` をそのまま全言語の共通形式にする。Python 版も**実行時の状態をすべて配列に記録する方式**（オムニシェント・デバッグ）をそのまま使う。
2. **AST のノード型名**：意味が同じ構文は JS（ESTree）の名前を使う。そうすれば既存ビューの多くが無改造で動く。
   - そのまま使える例：`IfStatement`（`elif` は else 側の入れ子 If）、`WhileStatement`、`ReturnStatement`、`BreakStatement`、`CallExpression`、`BinaryExpression`、`ConditionalExpression`、`BlockStatement`（suite）、`FunctionDeclaration`（`def`）、`ForOfStatement`（`for x in ...`）
   - Python 固有の型を追加する例：`CompareChain`、`SliceExpression`、`TupleExpression`、`ListComprehension`、`WithStatement`、`GlobalStatement`、`Assign`（Python の代入は文なので）
3. **LanguageProfile**（フロントエンドに渡す言語ごとの設定）
   - `nodeCategories`：nodeType → 意味の分類（`loop` / `branch` / `call` / `assign` / `return` / `funcDef` / `block` …）。trace-builder・humanStep・各ビューはこの分類を見る
   - `valueModel`：値を「プリミティブ / シーケンス（list, tuple, 配列）/ マップ（dict, オブジェクト）/ インスタンス / 関数」に分類し、要素を取り出す
   - `repr(value)`：表示用の文字列（Python は `None`, `True`, `'abc'`, `(1, 2)`, `{'a': 1}`）
   - エディタの言語モード、サンプル、エラー種別、ビューの有効・無効（DOM モードは JS のみ、など）

### 2.2 パーサーの選定：Lezer（`@lezer/python`）に確定

| 候補 | 評価 |
|---|---|
| **`@lezer/python`＋自前の AST 変換** | **推奨**。JSVisualizer が使っている CodeMirror 6 の公式パーサーで、インデント・f 文字列・演算子の優先順位などが実績あり。**`@lezer/java`・`@lezer/cpp` も同じ仕組み**なので、将来の言語追加でも同じ作り方ができる。位置情報（from/to）が正確に取れるので `loc`/`end` を作れる。弱点は構文エラーの説明が「ここで解析に失敗した」程度しか出ないことで、初学者向けの日本語メッセージは自前で補う |
| 手書き（JSInterpreter と同じ方式） | 日本語エラーを細かく出せるが、Python の文法（インデント、内包表記、f 文字列…）を一から書いて保守する負担が大きい。Java/C++ でも同じことを繰り返すことになる |
| Pyodide（CPython の WASM 版） | 約 10MB。`sys.settrace` で取れるのは行単位で、式単位の状態は取れない → **実行には使えない**。ただし**テストの正解（オラクル）**としては有用（4.3節） |
| Skulpt / Brython | Python を JS にコンパイルして実行する方式で、式単位の状態を配列に記録する仕組みを差し込みにくい |
| tree-sitter-python（WASM） | 能力は Lezer と同等だが、WASM の読み込みが増え、エディタとも共有できない |

> 前提条件「実行時の状態をすべて配列に記録できる」を満たすのは評価器の側なので、パーサーは既存品で問題ない。評価器は自作が必須。

### 2.3 Python の値の表現

| Python | 表現 | 理由 |
|---|---|---|
| `int` | 安全な整数の範囲は JS の `number`、超えたら `BigInt`（Phase 2 で実装） | 棒グラフ・タイムライン・配列の添字など既存ビューが数値を前提にしている |
| `float` | `PyFloat` ラッパー | `1.0` と `1` を区別して表示するため |
| `str` / `bool` / `None` | `string` / `boolean` / `null` | |
| `list` | JS の `Array` | 配列ビュー（color-box, array-grid）をそのまま使える |
| `tuple` | 印付きの `Array` | 不変であることと表示 `(1, 2)` のため |
| `dict` | `PyDict`（キーと値の配列。キーの型と挿入順を保持する。Phase 2 で実装） | `{1: 'a'}` と `{'1': 'a'}` を区別するため。JS のオブジェクトではキーが文字列になってしまう |
| `set` | 未定（MVP の対象外） | |
| 関数・クラス・インスタンス | `__type__` 付きの値（JS 版と同じ流儀） | |

`deepClone` は値の種類ごとのクローン方法を受け取れるようにする（共通コア側の変更、Phase 1 で実装）。確定した表現は [ADR-002](adr/ADR-002-python-value-representation.md)。

### 2.4 リポジトリ構成：エンジンは別リポジトリ、フロントエンドは JSVisualizer のものを共有（推奨）

- **JSInterpreter**：`src/core/` に interp-core を切り出し、パッケージのサブパス（`js-interpreter/core`）として公開する。新しいリポジトリは作らない（必要になったら後で分ける）
- **JSVisualizer**：フロントエンドを言語非依存にし、`app.js` がエンジンと LanguageProfile を外から受け取れるようにする。JS 版の挙動・デプロイは変えない
- **PyVisualizer（このリポジトリ）**：Python エンジン（`src/engine/`）と Python 用の入口（`src/app.js`：JSVisualizer の src を `file:` 依存で読み込み、Python エンジンを登録するだけ）。サイトは別にデプロイする

依存は JSInterpreter ← JSVisualizer ← PyVisualizer の一方向になり、循環しない。Java/C++ も同じ形で追加できる。いずれ 1 つのサイトで `?lang=` を切り替える形にまとめる道も残る。

### 2.5 BhvVisualizer との連携

フロントエンドのコードが共通なので、postMessage の手順（init ハンドシェイク、run/step/visibility/lifecycle イベント、ADR-028）、URL クエリ（`exercise`/`code`/`view`、ADR-029/031/036）はそのまま動く。BhvVisualizer 側の変更は小さい：

- `codes` に `language`（`'javascript'` | `'python'`、省略時は `'javascript'`）を追加し、`firestore.rules` とルールのテストを更新
- `viewer-host.js` が `language` に応じて iframe の URL と許可するオリジンを選ぶ（現在は `jsvOrigin` 1 つ）
- postMessage の `source: 'jsvisualizer'` は互換のため残し、`language` フィールドを足す
- 教員向け編集画面に言語の選択欄を追加。分析（`analysis.js`）は言語非依存のイベントしか見ていないかを確認する
- 公開 API（`functions/`）の応答に `language` を含める

## 3. フェーズ計画

**運用上の制約**：JSVisualizer と BhvVisualizer は「ソフトウェア基礎論」で本番稼働中（2026-09-30〜）。JSInterpreter・JSVisualizer に手を入れるフェーズ（1・3）は**ブランチで進め、main へのマージは学期後（2027年2月以降）**とする（6 節の決定 3）。

| Phase | 内容 | 主な成果物 | 完了条件 |
|---|---|---|---|
| **0. スパイク**（どこまで共通化できるかの見極め）✅ 2026-11-24 完了 | Lezer→AST 変換と評価器を PyVisualizer 内で作り、JSInterpreter・JSVisualizer を改変せずに組み合わせて全ビューを確認した | [phase0-report.md](phase0-report.md) | **Go**：2.1 の契約で進めてよい。Lezer で確定 |
| **1. 共通コアの切り出し**（JSInterpreter）✅ 2026-11-24 完了 | `Recorder`・`TraceDebugger`（ステップ操作・humanStep をノード分類表で）・`Scope`・クローンの hook・出力の断片（`write()`）を `src/core/` に切り出した。JS の部品はその派生クラスにし、挙動は変えていない。Python エンジンは Phase 0 の回避策をすべて外してコアの API に乗せ換え、`for x in` の各回で止まるようにした（`LoopBinding`） | `js-interpreter/core`（作業ブランチ `feature/interp-core`、worktree `../JSInterpreter-core`。JSInterpreter の ADR-015）、[phase1-report.md](phase1-report.md) | JSInterpreter のテスト 284 件（既存 266＋コア 18）が通り、master と作業ブランチのトレースが 194 プログラム・約 24 万イベントで一致（`scripts/compare-js-core.mjs`） |
| **2. Python エンジン MVP**（PyVisualizer）✅ 2026-11-25 完了 | 4.1 節の範囲を実装。辞書を `PyDict` に作り直し（キーの型と挿入順）、大きな整数（BigInt）、連続代入。行単位の変数の状態を CPython と比べるテストを追加 | `src/engine/`、[phase2-report.md](phase2-report.md)、ADR-002・003 | CPython との比較（出力 31 件・変数の状態 23 件）を含む 95 件がすべて通る |
| **3. フロントエンドの言語非依存化**（JSVisualizer）✅ 2026-11-25 完了 | 言語プロファイル（エンジン・エディタ・サンプル・色分け・実行トレースの行・値の見せ方 `valueModel`）を入れ、コンソールが出力の断片を行にまとめるようにした。PyVisualizer は Python のプロファイルを登録して動く（停止点の統一はしなかった。理由は [phase3-report.md](phase3-report.md) 2.3 節） | JSVisualizer の作業ブランチ `feature/multilang`（worktree `../JSVisualizer-multilang`、JSVisualizer の ADR-055）、PyVisualizer の ADR-004、[phase3-report.md](phase3-report.md) | JS 版の画面の HTML が main と一致（`scripts/capture-js-dom.mjs`）、JSVisualizer のテスト 213 件・PyVisualizer のテスト 104 件が通る |
| **4. PyVisualizer アプリ** ✅ 2026-11-25 完了（公開は Phase 5 の後、2026-11-25） | サンプル 23 本（`samples/samples.json` で表示名・分類）、全サンプル × 全タブの確認、Python 版のマニュアル（日本語・英語）、GitHub Pages のワークフロー（手動実行のみ。公開は判断待ち） | [phase4-report.md](phase4-report.md) | 全サンプル × 全タブでブラウザのエラー 0 件、テスト 122 件が通る。公開は未実施 |
| **5. Python の対象拡大** ✅ 2026-11-25 完了 | 基本の拡張（内包表記・set・del・スライスへの代入・ループの else・% 書式・*args/**kwargs）、例外（try/except/else/finally・raise・assert）、class（継承・super()・特殊メソッド）、import math と input()（画面の入力欄）。ジェネレーターは対象外 | [phase5-report.md](phase5-report.md)、ADR-005〜007 | CPython との比較（出力 58 件・変数の状態 37 件）を含む 166 件がすべて通る |
| **公開後の修正・拡張**（2026-11-25〜） | 公開（2026-11-25、https://tntetsu.github.io/PyVisualizer/）の後の修正：コード表示のオレンジを式にだけ（ADR-008）、値の表記の細部・制御フローのループの else（ADR-009）、エラーメッセージを表示言語に（英語は CPython と同じ文面。ADR-010）、入門でよく使う書き方（ADR-011）、デコレーター・with・match（ADR-012）、random などのモジュール（ADR-013。2026-12-13 に heapq と sorted の reverse=True の安定性を追記。台帳 XR-049）、自作のクラスの反復（`__iter__`・`__next__`。2026-12-13 に ADR-006 に追記。台帳 XR-048）、小数の計算と not の優先順位（ADR-014）、評価器をジェネレーター＋トランポリンにして再帰を CPython と同じ 1000 段まで動かす（ADR-015。台帳 XR-018、GoVisualizer の ADR-005 の写し）、書き込みを数えて深い再帰の記録を速くする（ADR-016。台帳 XR-019、GoVisualizer の写し）、利用者の __hash__・__eq__ を dict・set のキーに使う（ADR-017）、ジェネレーター（yield・next・ジェネレーター式。ジェネレーター関数は実行の流れとして記録する。ADR-018。台帳 XR-028、GoVisualizer の ADR-008 の写し）。ファイル（open()）は見送った（2026-11-25） | `docs/adr/` | ADR ごとの例のテスト（`tests/adr-examples.test.js`）と CPython との比較が通る |
| **ハーネス・コンテキストの層**（2026-11-30〜） | CppVisualizer・JavaVisualizer と同じ成熟度にする（hooks・権限・印・わざと壊す確認・文書のテスト・引継ぎ・正の文書）。公開をワークフローの手動の実行だけにした | [harness-plan.md](harness-plan.md)、[harness/README.md](harness/README.md) | 計画書の 6 節 |
| **インタープリター単体の配布**（2026-12-11〜） | エンジンを画面とは別に「Python のインタープリター単体」（ライブラリ・CLI）として配る（ADR-019）。投げない `run`・`createDebugger`・値の JSON の形の表の層 `src/lib/`、共通コアと `@lezer/python` を含めた 1 つの ES モジュール、Pages の `lib/` には Release に出した版だけ、既定の言語は英語、版は 0.x。言語に依存しない手順は [multilang-plan.md](multilang-plan.md) の 8 節 | [library-plan.md](library-plan.md)・[library.md](library.md) | 配布物そのものを Node とブラウザで import するテスト（`tests/library.test.js`）が通る。0.1.0 を 2026-12-11 に Release・公開した。0.1.1 でエラーの文面の抜けを直した（ADR-010 の追記） |
| **async／await と asyncio**（2026-12-11〜） | `async def`・`await`・`async for`・`async with` と `asyncio`（`run`・`sleep`・`create_task`・`gather`・`wait_for`・`as_completed`・`Queue`・`Lock`・`Event`・`TaskGroup`）を、自前のイベントループと仮の時計で CPython と同じ順に動かす。タスク 1 つを実行の流れ 1 本にする（ADR-020、田中さんが 5 点とも推奨の案に決めた）。サンプル 29_asyncio | [ADR-020](adr/ADR-020-async-await-asyncio.md)、`src/engine/asyncio.js` | `tests/cases/async_*.py` の 7 本とサンプルが、出力の順と変数の状態の変化まで CPython と同じ |
| **enum・dataclasses・abc**（2026-12-13〜） | `enum`（`Enum`・`auto`・`unique`）・`dataclasses`（`dataclass`・`field`・`__post_init__`・`asdict` など）・`abc`（`ABC`・`abstractmethod`）と `...` を、ふつうのクラスとインスタンスの上に作る。作った `__init__` などは組み込みの関数（フレームを作らない）。`IntEnum`・`StrEnum` は別の段（ADR-021、台帳 XR-052） | [ADR-021](adr/ADR-021-enum-dataclasses-abc.md)、`src/engine/lib/classlib.js` | `tests/cases/` の 12 本（`semantics_enum`・`semantics_dataclasses`・`semantics_abc` と誤りの 9 本）が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **itertools・functools・typing**（2026-12-13〜） | `itertools`（遅延のイテレーター。渡した関数を呼ぶ順まで CPython と同じ）・`functools`（`lru_cache`・`partial` は評価器から呼び出しを任される「呼べる物」。`lru_cache` の再帰も CPython と同じ深さまで）・`typing`（型の値。repr は CPython 3.12 と同じ。型注釈は今までどおり評価しない）・`from __future__ import annotations`。`NamedTuple` は別の段（ADR-022） | [ADR-022](adr/ADR-022-itertools-functools-typing.md)、`src/engine/lib/itertools.js`・`functools.js`・`typing.js` | `tests/cases/` の 9 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ（`cmp_to_key` は出力だけ） |
| **名前付きタプル**（2026-12-13〜） | `collections.namedtuple`・`typing.NamedTuple`（クラスの書き方と `NamedTuple("P", [...])`）。値は tuple にクラスの印を付けたもの（添字・比較・ハッシュは tuple のまま）。メモリのビューはフィールドの名前で見せる。ライブラリの値の JSON は `type: "tuple"` に `class`・`fields` を足す | [ADR-023](adr/ADR-023-namedtuple.md)、`src/engine/lib/namedtuple.js` | `tests/cases/` の 5 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **IntEnum・StrEnum**（2026-12-13〜） | メンバーは列挙型のインスタンスのまま、演算・比較・hash・添字・`in`・反復・書式と数を受け取る組み込み関数の入口で値（int・str）に読み替える。`str()` は値、`repr` は `<P.HIGH: 3>`。StrEnum の `auto()` は名前の小文字 | [ADR-024](adr/ADR-024-intenum-strenum.md)、`src/engine/lib/classlib.js`・`values.js` の `mixinValue` | `tests/cases/` の 3 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **int・float のメソッド**（2026-12-13〜） | `bit_length()`・`bit_count()`・`as_integer_ratio()`・`is_integer()`・`conjugate()` と属性 `real`・`imag`・`numerator`・`denominator`。組み込みの型のメソッドの表に足し、引数を渡すと CPython と同じ `TypeError` | [ADR-025](adr/ADR-025-int-float-methods.md)、`src/engine/builtins.js` の `INT_METHODS`・`FLOAT_METHODS` | `tests/cases/` の 6 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **functools.cached_property**（2026-12-14〜） | 初めて引いたときだけメソッドを呼び、結果をインスタンスの属性（同じ名前）に入れる。次からはインスタンスの属性が先に見つかる（データでないデスクリプター）。`del` で消すと計算し直す | [ADR-026](adr/ADR-026-cached-property.md)、`src/engine/lib/functools.js` の `PyCachedProperty`・`builtins.js` の `getAttr` | `tests/cases/` の 3 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **vars() とインスタンスの __dict__**（2026-12-14〜） | `vars(obj)`・`obj.__dict__` は、インスタンスごとに 1 つの辞書（`vars(p) is p.__dict__`）。辞書を書き換えるとインスタンスの属性に書き戻し、属性を書き換えると辞書を作り直す（`self.__dict__.update(options)` が動く）。引数なし・クラス・モジュールはまだ | [ADR-027](adr/ADR-027-vars-instance-dict.md)、`values.js` の `instanceDict`・`refreshInstanceDict` | `tests/cases/` の 2 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **itertools.tee**（2026-12-14〜） | 元のイテレーターから取り出した値を共有の控えに入れ、n 個のイテレーターがそれぞれの位置から読む（いちばん遅いものより前は捨てる）。組み込みの型の `__name__` はモジュールの名前を除く（`chain`・`partial`） | [ADR-028](adr/ADR-028-itertools-tee.md)、`src/engine/lib/itertools.js` の `tee` | `tests/cases/` の 3 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **class C(str, Enum)・class N(int, Enum)**（2026-12-14〜） | 基底の `int`・`str` を、列挙型と一緒なら隠れたクラスに置き換える（MRO は CPython と同じ）。値としての振る舞いは IntEnum・StrEnum と同じで、`str()`・`format()`・`%s` は `C.RED`。列挙型のない `class MyInt(int)` は「まだ対応していません」 | [ADR-029](adr/ADR-029-enum-mixin-bases.md)、`src/engine/lib/classlib.js` の `builtinTypeBase` | `tests/cases/` の 2 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **functools.singledispatch**（2026-12-14〜） | 最初の引数の型の MRO の順に、register した関数を探す（組み込みの型は名前で数え、bool は int の派生）。`@f.register`（型注釈から）・`register(int)`・`register(int, g)`・`dispatch`・`registry`。型注釈は今までどおり評価せず、文字列を残して register のときに名前を引く | [ADR-030](adr/ADR-030-singledispatch.md)、`src/engine/lib/functools.js` の `PySingleDispatch`・`interpreter.js` の `resolveFirstAnnotation` | `tests/cases/` の 3 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **dict.update のキーワード引数・組の並び**（2026-12-14〜） | `d.update(b=2)`・`d.update([("c", 3)], a=0)`・`d.update(zip(...))`、`keys()` と `__getitem__` を持つ物（CPython と同じ順：位置引数の後にキーワード引数）。`dict(...)` と同じ関数で組み立てる。組の長さ・並びでない要素・位置引数 2 つの文面は CPython と同じ（何番目の要素かを書く） | [ADR-031](adr/ADR-031-dict-update-arguments.md)、`builtins.js` の `dictUpdateFrom` | `tests/cases/` の 4 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **locals()・globals()・引数のない vars()・dir()、__name__**（2026-12-14〜） | 関数の中の `locals()` は呼び出しごとに 1 つの辞書を呼ぶたびに合わせ直す（CPython 3.12。内包表記の中は内包表記の変数も）。`globals()` は書くと変数に届き、変数を書くと合わせ直す辞書。`dir()` は名前を並べ替えたもの。`__name__` は `'__main__'`。モジュールの最上位にはモジュールの名前（`__builtins__` など）を入れない。`dir(obj)`・クラスの本体の `locals()` はまだ | [ADR-032](adr/ADR-032-locals-globals-dir.md)、`builtins.js` の `namespaceDict`・`functionLocals`・`globalsDict` | `tests/cases/` の 2 本が、出力・英語のメッセージ（変数の状態の変化は 1 本）まで CPython と同じ |
| **functools.singledispatchmethod**（2026-12-14〜） | メソッドの self の次の引数の型で、register した関数を選ぶ。インスタンスから引くと関数（CPython 3.12 と同じく bound method ではない。`register` も持つ）。登録は singledispatch と同じ表で、派生クラスの本体の `@Base.m.register` は基底にも効く。classmethod・staticmethod に重ねる形はまだ | [ADR-033](adr/ADR-033-singledispatchmethod.md)、`src/engine/lib/functools.js` の `PySingleDispatchMethod`・`builtins.js` の `fromClass` | `tests/cases/` の 2 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **辞書の ** 展開**（2026-12-14〜） | `{**a, "k": 1, **b}`（CPython と同じく、`**` の前までの組を入れてから中身を入れる）。`**` の後ろは辞書か `keys()` と `__getitem__` を持つ物（関数の呼び出しの `f(**obj)` も同じ読み方にした）。辞書でなければ CPython と同じ `TypeError` | [ADR-034](adr/ADR-034-dict-unpacking.md)、`interpreter.js` の `DictExpression`・`builtins.js` の `mappingEntries` | `tests/cases/` の 2 本が、出力・英語のメッセージ・変数の状態の変化まで CPython と同じ |
| **dir(obj)**（2026-12-14〜） | 自作のクラス・そのインスタンスは CPython 3.12 と同じ名前の並び（`object` の 24 個・`__dict__`・`__module__`・`__weakref__`・MRO のクラスの属性・型注釈があれば `__annotations__`・インスタンスの属性）。`__dir__` があればその結果を並べ替えたもの。モジュールはエンジンにある名前だけ。組み込みの値・dataclass・例外・列挙型・抽象基底クラス・`__slots__` のあるクラスはまだ | [ADR-035](adr/ADR-035-dir-object.md)、`builtins.js` の `dirOf`・`classDirNames` | `tests/cases/` の 2 本が、出力・英語のメッセージ（変数の状態の変化は 1 本）まで CPython と同じ |
| **dir() の組み込みの値・例外・dataclass・列挙型**（2026-12-14〜） | 10 種の組み込みの値と型・組み込みの例外は CPython 3.12 の名前の表（`dir-names.js`）から。自作のクラスの名前に、例外・dataclass・抽象基底クラスの名前を MRO のクラスごとに足す。列挙型は CPython 3.12 の `__dir__` の規則。関数・`int`・`str` を混ぜた列挙型・名前付きタプル・`__slots__` はまだ | [ADR-036](adr/ADR-036-dir-builtins.md)、`builtins.js` の `classDirNames`・`enumClassDir`・`enumMemberDir` | `tests/cases/semantics_dir_builtins.py` が、出力・変数の状態の変化まで CPython と同じ |
| **% 書式の名前付きの形 %(名前)s**（2026-12-14〜） | 右側が辞書（と `__getitem__` を持つ物）なら名前で引く。名前で引いた後の名前のない `%` は値が足りない、名前がなければ `KeyError`、辞書でなければ `TypeError: format requires a mapping`（どれも CPython と同じ） | [ADR-037](adr/ADR-037-percent-mapping.md)、`builtins.js` の `percentFormat` | `tests/cases/` の 3 本が、出力・英語のメッセージ（変数の状態の変化は 1 本）まで CPython と同じ |
| **slice と、自作のクラスの添字の特殊メソッド**（2026-12-14〜） | `slice()`・属性・`indices()`・比べ方・ハッシュ。添字の書き方は lower・upper・step を評価した slice の値を通し、取り出し・代入・削除・複合代入はどれも添字の値で分ける。自作のクラスの `__getitem__`・`__setitem__`・`__delitem__`（スライス・組の添字も。前は `not subscriptable`）、`range` のスライスと `start`・`stop`・`step` | [ADR-038](adr/ADR-038-slice-and-subscript-methods.md)、`values.js` の `PySlice`・`sliceAdjust`、`interpreter.js` の `subscriptKey`・`getItem`・`setItem`・`delItem` | `tests/cases/` の 4 本が、出力・英語のメッセージ（変数の状態の変化は 2 本）まで CPython と同じ |
| **frozenset**（2026-12-14〜） | set と同じ配列に印を足して表し、`in`・反復・比べ方・画面の描き方を共有する。演算子とメソッドの結果は左の値と同じ種類、中身を変えるメソッドはない、辞書のキーは要素の順によらない。集合のメソッドの残り（`symmetric_difference`・`isdisjoint`・`*_update`）も入れた | [ADR-039](adr/ADR-039-frozenset.md)、`values.js` の `makeFrozenSet`・`setLike`、`builtins.js` の `FROZENSET_METHODS` | `tests/cases/` の 2 本が、出力・英語のメッセージ（変数の状態の変化は 1 本）まで CPython と同じ |
| **json**（2026-12-14〜） | `dumps`（indent・separators・sort_keys・ensure_ascii・default など）と `loads`（object_hook など）。読み方は CPython の C の scanner と同じ手順で、`JSONDecodeError` の文面・位置・属性までそろえる。あわせて、括弧で次の行に続く見出しの行の構文エラー・印字できない文字の `repr`・`\U` と 8 進のエスケープを直した | [ADR-040](adr/ADR-040-json.md)、`lib/json.js` | `tests/cases/` の 6 本が、出力・英語のメッセージ（変数の状態の変化は 4 本）まで CPython と同じ |
| **re**（2026-12-14〜） | 正規表現の読み取りは CPython の `re/_parser.py` の写し（構文・エラーの文面と位置）、照合は `_sre` と同じ順に試すバックトラック。Pattern・Match は CPython と同じ属性を持つ組み込みのクラスのインスタンス。1 文字の物などの繰り返しは回数を先に数えて深い再帰にしない | [ADR-041](adr/ADR-041-re.md)、`lib/re.js`・`lib/re-core.js` | `tests/cases/` の 4 本が、出力・英語のメッセージ（変数の状態の変化は 3 本）まで CPython と同じ |
| **f 文字列の入れ子の書式指定**（2026-12-14〜） | `f"{x:>{w}.{p}f}"` の書式指定の中の欄を、値の後・変換の前に作る（CPython 3.12 の順）。あわせて、括弧のないジェネレーター式の受け手が組のとき（`sum(v for k, v in d.items())`）に読み取りが止まらなかったのを直した | [ADR-042](adr/ADR-042-fstring-nested-spec.md)、`parse.js` の `formatPieces` | `tests/cases/` の 3 本が、出力・英語のメッセージ（変数の状態の変化は 2 本）まで CPython と同じ |
| **書式化の `__format__`**（2026-12-14〜） | 自作のクラス・`date`・`datetime` の `__format__`（書式指定が空でも呼ぶ）、数・文字列でない値の書式指定は `TypeError`、書式のエラーの文面と順を CPython と同じに、`z` の指定 | [ADR-043](adr/ADR-043-format-dunder.md)、`builtins.js` の `formatValue` | `tests/format.test.js` が値 × 書式指定をエラーの文面まで、`tests/cases/` の 3 本が出力・英語のメッセージまで CPython と同じ |
| **sys**（2026-12-14〜） | `stdin`（`input()` と同じ入力欄の行を分け合い、読んだ行を出力に書く）・`stdout`・`stderr`・`exit`・`setrecursionlimit`（実行ごとの呼び出しの深さの上限）・`maxsize`・`argv`。残りの「開発でよく・ときどき使うもの」は今は扱わず、「まだ対応していません」にそろえた | [ADR-044](adr/ADR-044-sys.md)、`lib/sys.js` | `tests/cases/` の 3 本（`.stdin` つき 2 本。CPython 側は `run_echo.py` が `sys.stdin` で読んだ行も表示する）が CPython と同じ |
| **bisect・operator**（2026-12-14〜） | 二分探索は CPython の `bisect.py` と同じ比べ方。`itemgetter`・`attrgetter`・`methodcaller` は呼べる物、演算子の関数は評価器の演算をそのまま使う | [ADR-045](adr/ADR-045-bisect-operator.md)、`lib/bisect.js`・`lib/operator.js` | `tests/cases/` の 3 本が CPython と同じ |
| **datetime.time**（2026-12-14〜） | `time` のクラス、`datetime` の `time()`・`combine()` | [ADR-046](adr/ADR-046-datetime-time.md)、`lib/datetime.js` | `tests/cases/` の 2 本が CPython と同じ |
| **exit() の文・C で書かれた型の名前**（2026-12-14〜） | `exit("文")` の文を出力（warn）に書く。エラーの文面の型の名前を `datetime.date`・`re.Pattern` などに（`type(x).__name__`・`typeName()`・値の JSON は変えない） | [ADR-047](adr/ADR-047-exit-message-and-c-type-names.md)、クラスの印 `qualifiedName` | `tests/cases/error_datetime_type_name.py` が CPython と同じ |
| **スレッド（threading）の段階 1**（2026-12-15〜） | `Thread`・`Lock`・`RLock`。止まる所でだけ切り替えるスケジューラー（仮の時計・デッドロックの検出）とデータ競合の候補（ベクトル時計）は JavaVisualizer の写し。前に、取り出したメソッドの呼び出しを駆動役の上に移した（ADR-015 の追記） | [ADR-048](adr/ADR-048-threads.md)、`threads.js`・`race.js`・`lib/threading.js` | `tests/cases/` の 11 本が CPython と同じ、ADR-048 例1〜8 |
| **スレッドの段階 2**（2026-12-15〜） | `Event`・`Condition`・`Semaphore`・`BoundedSemaphore`、`queue`（`Queue`・`LifoQueue`・`PriorityQueue`）、`concurrent.futures`（`ThreadPoolExecutor`・`Future`・`as_completed`・`wait`）。ドットを含む import。`ThreadPoolExecutor` は CPython の thread.py と同じ手順 | [ADR-048](adr/ADR-048-threads.md) の段階 2（★9・★10 は案 a）、`lib/queue.js`・`lib/futures.js` | `tests/cases/` の threads_queue_event・threads_executor と error_ 5 本が CPython と同じ、ADR-048 例9〜13 |
| **組み込み関数の引数・大きな整数**（2026-12-28〜） | 引数の決まりを表に持ち、呼ぶ 1 か所で照らし合わせる（黙って捨てない）。`split` の回数・`rsplit` など。大きな整数の `pow`・`round`・`range` などを正確に。`90.` の小数、関数ごとに違う字下げ（台帳 XR-068） | [ADR-049](adr/ADR-049-builtin-arguments.md)、`signatures.js`・`text.js` | `tests/cases/` の semantics_split_maxsplit・semantics_builtin_arguments・semantics_big_int_exact などが CPython と同じ、ADR-049 例1〜5 |
| **`__call__`**（2026-12-28〜） | 自作のクラスのインスタンスを関数のように呼ぶ。見せ方は普通のメソッドの呼び出しと同じ（台帳 XR-075） | [ADR-050](adr/ADR-050-call-dunder.md) | `semantics_call_dunder.py` が CPython と同じ、ADR-050 例1〜4 |
| **まだ対応していない名前と書き間違いの見分け**（2026-12-29〜） | CPython から作った名前の表で、Python にある名前は「まだ対応していません」、ない名前はつづりの間違いと知らせる。まだ対応していない構文を「構文エラー」と言わない。まだ呼ばない特殊メソッドを黙って無視しない。複合代入をその場で書き換える（台帳 XR-074） | [ADR-051](adr/ADR-051-unsupported-names.md)、`unsupported.js`・`known-names.js` | ADR-051 例1〜8、`semantics_inplace_ops.py`・`semantics_percent_int.py` が CPython と同じ |
| **特殊メソッドと str・dict・math の関数**（2026-12-29〜） | 自作のクラスの特殊メソッドを、`__del__`・`__getattribute__` 以外すべて呼ぶ。`super().__init__()`、`str.upper` のように型から取り出したメソッド、`str.translate`・`dict.fromkeys`・`math.prod` など | [ADR-052](adr/ADR-052-special-methods.md)、`special.js` | ADR-052 例1〜7、`tests/cases/` の semantics_special_operators・semantics_special_attributes・semantics_str_dict_math_more・output_special_methods と、`tests/messages/` の文面が CPython と同じ |
| **書式の 0 埋め・title・sum・`from __future__`**（2026-12-30〜） | CPython と違っていた所を直す：そろえ方と 0 埋めを両方書いた書式、`=` で始まる書式指定、0 埋めと桁区切り、`title`・`capitalize`・`swapcase`、`sum` の初めの値のリスト・タプル、`from __future__ import print_function, division`（台帳 XR-081） | [ADR-053](adr/ADR-053-format-zero-fill-title-sum-future.md)、`text.js` | ADR-053 例1〜6、`semantics_xr081_format_case_sum.py` などが CPython と同じ |
| **6. BhvVisualizer 連携** | 2.5 節の変更 | | 既存の e2e（exercise-flow・viewer-host・analysis-dashboard）＋ Python のコードを使う e2e が通る |
| 7.（将来）Java / C / C++ / Go / TypeScript | 同じ手順でエンジンを追加。計画の出発点は [multilang-plan.md](multilang-plan.md)（2026-11-25） | | |

Phase 2 と Phase 3 は並行して進められる。Phase 0 の結果、評価器の制御構造ヘルパーは共通化しない（Python の評価器は Recorder・シグナル・Environment を使うだけで十分簡潔に書けた）。

## 4. Python エンジンの詳細方針

### 4.1 MVP の対象範囲

- 型：`int`, `float`, `str`, `bool`, `None`, `list`, `tuple`, `dict`, `range`
- 文：代入（タプルのアンパック、`+=` など）、`if/elif/else`、`while`、`for ... in`、`break`/`continue`、`def`/`return`（デフォルト引数）、`pass`、`global`/`nonlocal`
- 式：算術（`//`, `%`, `**` は Python の意味で）、連鎖比較、`and`/`or`/`not`、`in`/`not in`、`is`、添字（負の添字）、スライス、条件式
- 組み込み：`print`（`sep`/`end`）、`len`, `range`, `abs`, `min`, `max`, `sum`, `sorted`, `str`, `int`, `float`, `list`, `append`/`pop`/`insert` など
- 対象外（MVP）：ジェネレーター/`yield`、`async`、デコレーター、`import`（`math` など一部を後で組み込みとして用意する）（ジェネレーターは ADR-018、`async` は ADR-020 で入れた）

### 4.2 スコープ

Python の LEGB 規則に従う。関数本体の中で代入される名前はその関数のローカル（代入前に読むと `UnboundLocalError`）。そのため `def` を評価する前に、本体の代入先を静的に集めておく。ブロックごとの環境は作らない。ビュー側から見た `env` / `frameEnvs` の形は JS 版と同じにする。

### 4.3 テスト方針：CPython を正解にする比較テスト

- サンプルとテスト用プログラムを実際の CPython（`python3`）でも実行し、`print` 出力と例外の種類が一致することを確認する
- さらに `sys.settrace` で**行単位**の変数の状態を CPython から取り出し、PyDebugger のトレースを行単位にまとめたものと比較する。これで評価器の意味論の誤りを機械的に見つけられる（式単位の比較はできないので、式の評価は単体テストで確認する）

## 5. リスク

| リスク | 対策 |
|---|---|
| フロントエンドの言語非依存化（Phase 3）で、本番稼働中の JS 版を壊す | ブランチで進め、Playwright のスクリーンショット比較で見た目が変わらないことを確認。main へのマージは学期後（2027年2月以降） |
| Lezer の構文エラーが初学者に分かりにくい | よくある誤り（`:` の付け忘れ、インデントの不一致、括弧の閉じ忘れ）は専用のチェックで日本語メッセージを出す。Phase 0 で質を評価し、不十分なら手書きパーサーに切り替える |
| 置換ビュー・式評価ビューがソース文字列の置換で表示しているため、Python の構文（`elif`、内包表記、インデント）で崩れる | Phase 0 で確認する。崩れるビューは Python 版では一旦無効にする（LanguageProfile で切り替え） |
| C++ のポインタ・スタック上のメモリ、Java の静的型は今の値の表現に収まらない | `valueModel` に「アドレス」「型名」を持たせる余地を最初から残しておく。具体化は Phase 7 で |
| 実行速度（Python は組み込みのラッパーが増える） | maxSteps（10 万）は共通。比較テストに大きめの入力を含めて計測する |

## 6. 決定事項（2026-11-24）

| # | 論点 | 決定 |
|---|---|---|
| 1 | リポジトリ構成 | 2.4 節の案で進める（エンジンは別リポジトリ、フロントエンドは JSVisualizer のものを共有、サイトは別）。[ADR-001](adr/ADR-001-repository-structure.md) |
| 2 | パーサー | Lezer（`@lezer/python`）で進め、Phase 0 で評価してから確定する → **Lezer で確定**（2026-11-24。Phase 0 の評価は [phase0-report.md](phase0-report.md) 4 節） |
| 3 | JSVisualizer・JSInterpreter への変更をマージする時期 | **学期後（2027年2月以降）**。それまではブランチで進める（6.1 節） |
| 4 | MVP の対象範囲 | 4.1 節の範囲。現時点で授業で使う予定はない |

| 5 | PyVisualizer の公開（GitHub Pages） | **Phase 5 の完了時に公開する**（2026-11-25）。公開の前に、README.md・マニュアルなどを公開にふさわしい内容にする（JSVisualizer のリポジトリと同程度。6.2 節）。**リポジトリも公開する**（2026-11-25。非公開のまま有料のプランで Pages を使う案は採らない） |

### 6.1 決定を受けた進め方

- **ブランチの置き場所**：JSInterpreter・JSVisualizer の作業ブランチは `git worktree` で別のディレクトリ（例：`../JSInterpreter-core`、`../JSVisualizer-multilang`）に取り出す。元の作業ディレクトリは main のまま残し、授業中の修正はそちらで行う。PyVisualizer の `file:` 依存は worktree 側を指す
- **main への追従**：学期中に main へ入った修正は、作業ブランチへ定期的に取り込む（rebase または merge）。Phase 1・3 の「JS 版の挙動が変わらない」確認は、マージ直前に main の最新に対してもう一度行う
- **PyVisualizer のサイト**：別サイトなので、マージ前でもブランチのフロントエンドを使って公開できる。学生の画面には影響しない
- **Phase 6（BhvVisualizer 連携）**：授業で使う予定がないため後回しにする。Phase 4 まで終えてから、必要になった時点で着手する → **今期の授業（ソフトウェア基礎論）が終わってから着手する**（2026-11-25 決定）。BhvVisualizer は授業で使っているので、学期中は作業ブランチも作らない。着手するときは、ほかの兄弟リポジトリと同じく `git worktree` の作業ブランチで進め、エミュレータで確認してから、確認を取って本番に反映する
- **Phase 5（対象拡大）**：授業の演習に合わせる必要がないので、Phase 4 の後に必要なものから進める

### 6.2 公開の前に整えるもの（決定 5）

JSVisualizer のリポジトリと同程度にする。JSVisualizer には次のものがある。

- README.md・README.en.md（それぞれ約 330 行。概要・使い方・ビューの説明・開発の方法など）
- LICENSE
- 画像（`img/`）
- 利用者向けマニュアル（日本語・英語）

PyVisualizer では次を行った（2026-11-25）。

- README.md・README.en.md を書いた（JSVisualizer の README と同程度）
- マニュアルは Phase 5 で増えた範囲に合わせてある（Phase 5 で更新済み）
- 公開してよい文書かを見直した。授業の運用の記述は、公開中の JSVisualizer のリポジトリと同程度なのでそのままにした。論文の投稿の予定の記述は、今のファイルから消した（履歴には残る。履歴は書き換えないと決めた）
- リポジトリを公開すると決めた（決定 5）
- ワークフローの `push` のトリガーを有効にした（`main` への push で公開する）
