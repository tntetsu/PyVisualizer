# ADR-044: sys モジュールと、今は扱わないもの

- ステータス: 採用（2026-12-14。田中さん「A1,A2,B3をこのセッションで片づけて，他は今はやらない（「まだ対応していません」扱いにする）ことにします」）
- 日付: 2026-12-14
- 関係：[ADR-007](ADR-007-import-math-and-input.md)（input() と入力欄）、[ADR-015](ADR-015-evaluator-trampoline.md)（呼び出しの深さの上限）

## 背景

`import sys` は「ModuleNotFoundError」で、1 行目で全体が止まった。`n = int(sys.stdin.readline())`・`sys.setrecursionlimit(10**6)`（競技プログラミングの決まり文句）、`sys.exit()`・`sys.stdout.write()`・`sys.argv`（スクリプト）は、開発でよく使う。田中さんの方針（2026-12-12）と優先順位（2026-12-14 の A1）どおり対象にする。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `sys.stdin`（`readline()`・`read()`・`readlines()`・`for line in sys.stdin`）、`sys.stdout`・`sys.stderr`（`write()`・`writelines()`・`flush()`）、`sys.exit()`、`sys.setrecursionlimit()`・`getrecursionlimit()`、`sys.maxsize`、`sys.argv` | `sys.stdin.buffer`（bytes を扱わない）、`readline(文字数)`・`read(文字数)`（NotImplemented）、`sys.path`・`sys.modules`・`sys.version_info` など |

CPython 3.12 と同じにするもの：`readline()` は改行つきの行を返し、最後の行に改行がなければ改行なし、終わりなら `''`。向きの違う操作は `io.UnsupportedOperation: not writable`（OSError と ValueError の派生）。`setrecursionlimit` の検査（`recursion limit must be greater or equal than 1`・今の深さ以下なら `RecursionError`）。

PyVisualizer の扱い：

- `sys.stdin` は `input()` と同じ入力欄の行を、同じ位置から読む。`input()` と同じく、読んだ行を出力に書く（端末と同じ見え方。ADR-007）。CPython との比較では `tests/tools/run_echo.py` が `sys.stdin` も同じ形にそろえる
- `sys.stderr` に書いたものは、出力に `level: 'warn'` で入る（asyncio の知らせと同じ）
- `sys.argv` は `['main.py']`
- `setrecursionlimit()` で上げた深さまで、ふつうの再帰は動く（駆動役の上で呼ぶので、ホストのスタックは使わない。ADR-015）。組み込み関数や特殊メソッドを通した再帰は、上げてもホストのスタックで止まる（Known Limitations の「呼び出しの深さ」と同じ）

## 今は扱わないと決めたもの（2026-12-14、田中さん）

開発でよく・ときどき使うものの残り（ドットを含むモジュール名 `import os.path`・`os`、async ジェネレーター・async の内包表記・`aiter`／`anext`、dataclass の `kw_only`・`slots` と `field` の `kw_only`・`metadata`、`functools.partialmethod`、`vars()` のクラス・モジュール、`dir()` の関数）は今は扱わず、「まだ対応していません」の扱いにする。名前がないエラーになっていた `aiter`・`anext`（NameError）と `functools.partialmethod`（ImportError）は、使ったときに「NotImplemented: … is not supported yet」にした（ほかはもともと「まだ対応していません」）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-044 例1〜4）。4 件とも、入れる前のコード（`613ce25` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_sys.py`・`semantics_sys_stdin_iter.py`（どちらも `.stdin` つき）・`error_sys_stdin_write.py`。

1. 入力欄が `3` と `1 2 3` のとき、`n = int(sys.stdin.readline())`・`nums = list(map(int, sys.stdin.readline().split()))`・`print(n, sum(nums))` は、読んだ 2 行の後に `3 6` を表示する（以前は ModuleNotFoundError）
2. `sys.setrecursionlimit(3000)` の後は、深さ 2000 の再帰が `RecursionError` にならない
3. `sys.stdout.write("a")`・`sys.stdout.write("b\n")`・`sys.exit(0)` の後の `print` は動かず、表示は `ab`
4. `anext(iter([]))` は「NotImplemented: anext() is not supported yet」、`partialmethod(print, 1)` は「NotImplemented: functools.partialmethod is not supported yet」

## 決定

1. **`lib/sys.js` に、実行ごとに作るモジュールとして置く**（標準入力の位置は実行の状態 `rt.stdinPos` を `input()` と分け合う）。入力の最後の行に改行があったかは `rt.stdinNoFinalNewline` に持つ
2. **呼び出しの深さの上限は実行の状態 `rt.recursionLimit`**（なければ 1000）。評価器の呼び出しの検査がそれを見る。組み込み関数の ctx に `callDepth` を渡す（`setrecursionlimit` が今の深さと比べる）

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 3 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（`sys.stdin` などは組み込みのクラスのインスタンス、`sys.stderr` の出力は `consoleLogs` の `level: 'warn'`）
