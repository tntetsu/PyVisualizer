# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-14。0.1.9〜0.1.17 を Release・公開）

### 今の状態

- **出したもの**（どれも push・CI 成功・Release・公開済み。経緯は handoff-history.md の 2026-12-13〜14）：IntEnum・StrEnum（ADR-024、0.1.9）〜 itertools.tee（ADR-028、0.1.13）、0.1.14（ADR-029 class C(str, Enum)・ADR-030 singledispatch）
- **0.1.15（田中さん「次の候補を順にお願いします」→「お願いします」で push・Release・公開）**：21c0cb8 dict.update のキーワード引数・組の並び（ADR-031）、178b142 locals()・globals()・引数のない vars()・dir()、`__name__`（ADR-032）、36312b2 functools.singledispatchmethod（ADR-033）、版上げ a2cc5c0。どのコミットも重い確認 3 つが通ってからコミットした（版上げの後は coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）2 通り検出）。compare-lib-release：0.1.14 との違いは新しいテストケース 8 本 × 日英の 16 件だけ。push 済み（CI 49193340572 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.15 、公開 run 49193846248 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.15.js は手元の配布物と同じ sha256）
- **0.1.16（田中さん「お願いします」で push・Release・公開）**：2f90f6b 辞書の ** 展開（ADR-034）、98ea9ec dir(obj)（ADR-035）、f5321aa ADR-034 の戻りの直し（compare-lib-release で見つけた：d.update(obj) が値を全部読んでから入れていた）、版上げ f4a9ebe（どのコミットも重い確認 3 つが通ってからコミットした。中身は各 ADR とコミットのメッセージ）。compare-lib-release：0.1.15 との違いは新しいテストケース 5 本 × 日英の 10 件だけ。push 済み（CI 49199864398 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.16 、公開 run 49200244684 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.16.js は手元の配布物と同じ sha256）
- **田中さん「次の候補 2 つを進めてください」（コミットした・push していない。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）41 通り検出）**
  - ADR-036 dir() の組み込みの値・例外・dataclass・抽象基底クラス・列挙型：src/engine/dir-names.js（新規。CPython 3.12 の dir() の表を python3 で出して写した）、builtins.js の classDirNames（MRO のクラスごとに名前を足す）・enumClassDir・enumMemberDir。関数・int/str を混ぜた列挙型・名前付きタプル・__slots__ は NotImplemented（文面を変えた）。tests/cases/semantics_dir_builtins.py（CPython と同じ）、ADR-036 例1〜5（f4a9ebe のエンジンで 5 件とも失敗）、ADR-032 例4・ADR-035 例3〜4 をまだ扱わないものに変えた。文書：ADR-036、ADR-032・035 に追記、写し 6 つの印、README・manual・library.md／en・開発計画書・CLAUDE.md の構成。npm test 917 件通過
  - coverage-allowlist の古い登録（parse.js のデコレーターの unsupported）：届いたらファイルに書く印を入れて全テストを流し、0 回だった（本当に届かない。測り方のぶれ）。外すと失敗する回が出るので残し、"unstable": true を付けて、coverage-check.mjs が古い登録として出さないようにした（c656557）
- **0.1.17（田中さん「おねがいします」で push・Release・公開）**：c656557 カバレッジの unstable の印、4057c58 dir() の組み込みの値・例外・dataclass・列挙型（ADR-036）、版上げ ded8d23（どれも重い確認 3 つが通ってからコミット）。compare-lib-release：0.1.16 との違いは semantics_dir_builtins（新規）と semantics_dir_object（0.1.16 の dir(object()) が 27 個を返していたバグが直った分）の日英 4 件。push 済み（CI 49205190375 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.17 、公開 run 49205387540 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.17.js は手元の配布物と同じ sha256）
- この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）

### 次にやること

1. 田中さん「開発でよく使う re・json のモジュールと frozenset・slice・%(name)s から進めてください」：%(name)s（ADR-037）はコミットした（push していない。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）57 通り検出）。slice と、自作のクラスの添字の特殊メソッド（ADR-038。エンジン・テストケース 4 本・ADR-038 例1〜4（3394fb8 のエンジンで失敗）・わざと壊す確認の表の 1 通りの場所・文書は書いた）はコミットした（push していない。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）77 通り検出。compare-tracking 187 本同じ）。frozenset（ADR-039。エンジン・テストケース 2 本・ADR-039 例1〜3（72b92a5 のエンジンで失敗）・dir() の表に frozenset と slice・集合のメソッドの残り 5 つ・文書は書いた）はコミットした（push していない。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）66 通り検出。compare-tracking 189 本同じ）。json（ADR-040。lib/json.js・テストケース 6 本・ADR-040 例1〜6（042f006 のエンジンで失敗）・文書。あわせて、括弧で続く見出しの行の構文エラー・印字できない文字の repr・\U と 8 進のエスケープを直し、semantics_functools.py の fib(20) を fib(15) に縮めた（キャッシュを壊すとオラクルが 10 分で終わらず、わざと壊す確認が時間切れになっていた。HEAD でも同じ））はコミットした（push していない。重い確認は通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）80 通り検出、compare-tracking 195 本同じ）。re（ADR-041。lib/re-core.js（re/_parser.py の写しとバックトラックの照合）・lib/re.js・テストケース 4 本・ADR-041 例1〜4（61e9cdb のエンジンで失敗）・わざと壊す確認の表に re の 3 通り・文書）はコミットした（push していない。重い確認は通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）re の 3 通りを含め検出、compare-tracking 199 本同じ）。田中さん「進めてください」で push・Release・公開した（0.1.18）：版上げ bb041d4（重い確認 3 つは通った）。compare-lib-release：0.1.17 との違いは新しいテストケース 18 本と error_import_unknown（一覧に json・re）の日英 38 件だけ。push 済み（CI 49220835568 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.18 、公開 run 49221082264 は 1 回目が GitHub の実行環境の一時的な障害（Microsoft の apt の置き場が 403）で失敗し、失敗したジョブを流し直して成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.18.js は手元の配布物と同じ sha256）。この引継ぎの更新は文書だけ（次の作業のコミットと一緒に出す）
2. その後、Known Limitations の残りの「開発でよく・ときどき使うもの」を片づける：import os.path のようなドットを含むモジュール名、f 文字列の入れ子の書式指定、async ジェネレーター・async の内包表記・aiter／anext、dataclass の kw_only・slots と field の kw_only・metadata、functools.partialmethod、vars() のクラス・モジュール、dir() の関数など。sys・os などのモジュールも候補

### 利用者とのやり取りで決まっていること

- 使う場面が限られるもの（複素数・@ 演算子・bytes・except*・型引数・type 文・ABCMeta 以外の metaclass・Flag・eval/exec・ascii など）は、今は実装しない。ファイルの読み書き（open）は、ほかの言語と一緒に検討する（2026-12-14、田中さん）
- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
