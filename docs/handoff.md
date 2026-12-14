# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-14。開発でよく・ときどき使うものの片づけ）

### 今の状態

- **0.1.19（田中さん「進めてください」で push・Release・公開）**：fd3aa93（ADR-042）・b866ac1（ADR-043）・版上げ 3aaaad9。compare-lib-release：0.1.18 との違いは新しいテストケース 5 本 × 日英の 10 件だけ（semantics_genexp_tuple_target は 0.1.18 で読み取りが止まらないので、このとき足した --skip で除いた）。push 済み（CI 49226862924 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.19 、公開 run 49227169021 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.19.js は手元の配布物と同じ sha256）
- **田中さん「「開発でよく・ときどき使うもの」の片づけをお願いします」→「進めてください」**（このセッション）。1 つずつ ADR・テスト・重い確認 3 つ・コミットで進める
  - fd3aa93 ADR-042 f 文字列の入れ子の書式指定（`f"{x:>{w}.{p}f}"`）と、括弧のないジェネレーター式の受け手が組のとき（`sum(v for k, v in d.items())`）に読み取りが止まらなかった前からのバグの直し。重い確認 3 つが通ってからコミットした（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）36 通り検出）
  - ADR-043 書式化の `__format__`（自作のクラス・date・datetime。書式指定が空でも呼ぶ）、数・文字列でない値の書式指定は TypeError、書式のエラーの文面と順・`z`・小数の `#` を CPython と同じに。tests/format.test.js をエラーの文面まで比べるように強めた。tests/cases の 3 本、ADR-043 例1〜4（fd3aa93 のエンジンで失敗を確かめた）、わざと壊す確認（mutation）の表に 2 通り足し、1 通りを書き換えた行に合わせた。文書：ADR-043、写し 6 つの印、README・manual・開発計画書。npm test 1030 件通過。重い確認 3 つが通ってからコミットした（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）49 通り検出）

- **田中さん「A1,A2,B3をこのセッションで片づけて，他は今はやらない（「まだ対応していません」扱いにする）」**：ADR-044 sys（stdin・stdout・stderr・exit・setrecursionlimit・maxsize・argv。aiter／anext・functools.partialmethod を NotImplemented にそろえた）、ADR-045 bisect・operator、ADR-046 datetime.time。tests/cases 8 本（.stdin 2 本。run_echo.py が sys.stdin で読んだ行も表示する形にした）、ADR-044〜046 の例 10 件（613ce25 のエンジンで失敗を確かめた）、わざと壊す確認（mutation）の表に 4 通り。評価器：UnaryExpression を unaryOp に、compare を export、組み込みの ctx に callDepth。1 回目の重い確認：test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）75 通り検出、coverage:check で sys.js の 4 行（readline の文字数・writelines）にテストがなかった → semantics_sys_stdin_iter.py に readline(0)・read(0)・read(None)・writelines を足し、error_sys_readline_size.py を足した。そのとき readline(None) を CPython と同じ TypeError に直した（read(None) は全部読む）。流し直した重い確認 3 つが通ってからコミットした（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）1 回目 75 通り・流し直し 1 通り検出）

### 次にやること

1. **0.1.20（田中さん「進めてください」で push・Release・公開）**：65eb507（ADR-044〜046）・版上げ 3b98449。compare-lib-release：0.1.19 との違いは新しいテストケース 9 本と error_import_unknown（一覧に sys・bisect・operator）の日英 20 件だけ。push 済み（CI 49233578253 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.20 、公開 run 49233848408 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.20.js は手元の配布物と同じ sha256）。この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
2. 開発でよく・ときどき使うものの片づけは、これで区切り（残りは今は扱わない。下の「決まっていること」）
3. **田中さん「A-2も手間は小さそう」→ A-1・A-2 を ADR-047 に**：`exit("文")` の文を出力（warn）に書く（py-debugger.js）、エラーの文面の型の名前を CPython と同じ `datetime.date`・`re.Pattern`・`_io.TextIOWrapper` に（クラスの印 qualifiedName。`type(x).__name__`・ライブラリの typeName()・値の JSON は変えない）。tests/cases/error_datetime_type_name.py、ADR-047 例1〜3（例1・2 は 29a4648 のエンジンで失敗、例3 は守り）、わざと壊す確認（mutation）の表に 2 通り。npm test 1081 件通過。重い確認 3 つが通ってからコミットした（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）65 通り検出）。push していない
4. **田中さん「進めてください」**：わざと壊す確認（mutation）の全部の通り 160 通りをすべて検出（2026-12-14、922 秒。比較と重なった）。0.1.21（ADR-047）の版上げ（compare-lib-release：0.1.20 との違いは error_datetime_type_name（新規）と semantics_coverage（捕まえた例外の文面の型の名前）の日英 4 件）→ 重い確認 → コミット → push・CI → Release → 公開（**途中**）
5. ほかの候補：台帳 XR-053（スレッドを Python にも足すか。田中さんの判断）

### 利用者とのやり取りで決まっていること

- 使う場面が限られるもの（複素数・@ 演算子・bytes・except*・型引数・type 文・ABCMeta 以外の metaclass・Flag・eval/exec・ascii など）は、今は実装しない。ファイルの読み書き（open）は、ほかの言語と一緒に検討する（2026-12-14、田中さん）
- 開発でよく・ときどき使うものの残り（`import os.path`・`os`、async ジェネレーター・async の内包表記・aiter／anext、dataclass の kw_only・slots と field の kw_only・metadata、functools.partialmethod、vars() のクラス・モジュール、dir() の関数）は今は扱わず「まだ対応していません」の扱い（2026-12-14、田中さん。ADR-044）。decimal・fractions・textwrap も今は扱わない
- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
