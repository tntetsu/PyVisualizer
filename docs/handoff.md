# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-14。0.1.9〜0.1.15 を Release・公開。ADR-034・035 をコミット。田中さん「お願いします」で push・0.1.16 の Release・公開を進めている）

### 今の状態

- **出したもの**（どれも push・CI 成功・Release・公開済み。経緯は handoff-history.md の 2026-12-13〜14）：IntEnum・StrEnum（ADR-024、0.1.9）〜 itertools.tee（ADR-028、0.1.13）、0.1.14（ADR-029 class C(str, Enum)・ADR-030 singledispatch）
- **0.1.15（田中さん「次の候補を順にお願いします」→「お願いします」で push・Release・公開）**：21c0cb8 dict.update のキーワード引数・組の並び（ADR-031）、178b142 locals()・globals()・引数のない vars()・dir()、`__name__`（ADR-032）、36312b2 functools.singledispatchmethod（ADR-033）、版上げ a2cc5c0。どのコミットも重い確認 3 つが通ってからコミットした（版上げの後は coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）2 通り検出）。compare-lib-release：0.1.14 との違いは新しいテストケース 8 本 × 日英の 16 件だけ。push 済み（CI 49193340572 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.15 、公開 run 49193846248 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.15.js は手元の配布物と同じ sha256）
- **コミット 2f90f6b（push していない）：辞書の ** 展開（ADR-034。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）66 通り検出。田中さん「進めてください」：気づいた候補の {**a} と dir(obj)）**
  - エンジン：parse.js で辞書の表示の項目に `{ spread }`。interpreter.js の DictExpression で、** の前までの組を入れてから中身を入れる（CPython の順）。builtins.js に mappingEntries（辞書・keys() を持つ物。dict.update・{**a}・f(**a) が使う。f(**obj) も keys() を持つ物を受け取るようにした）。messages-en に 1 つ
  - テスト：tests/cases に 2 本（semantics_dict_unpack・error_dict_unpack_not_mapping）、ADR-034 例1〜3（a2cc5c0 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）1 通り（ADR-031 の 1 通りの場所を mappingEntries に合わせた）
  - 文書：ADR-034（新規）、写し 6 つの印を ADR-034 に、README・manual の式の一覧、library.md／en の Known Limitations から外した、開発計画書の表
  - npm test 899 件通過、compare-tracking 176 本同じ
- **ADR-035 dir(obj)（コミットした・push していない。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）40 通り検出。compare-tracking 178 本同じ。coverage:check が「古い登録 1 件」（parse.js のデコレーターの unsupported）を知らせた。今回の変更とは関係なく、失敗にはならない。外すかは次に見る）**
  - エンジン：builtins.js に dirOf・classDirNames・plainUserClass・OBJECT_DIR（CPython 3.12 の dir(object()) の 24 個）。自作のクラス・インスタンス（MRO が object と自作のクラスだけ）、__dir__ のあるインスタンス、モジュール（エンジンにある名前だけ）。組み込みの値・dataclass・例外・列挙型・ABC・__slots__ は NotImplemented。引数 2 つは CPython と同じ TypeError。messages-en の 2 行を差し替え
  - テスト：tests/cases に 2 本（semantics_dir_object・error_dir_too_many_args）、ADR-035 例1〜4（2f90f6b のエンジンで 4 件とも失敗）、ADR-032 例4 を新しい文面に。npm test 908 件通過
  - 文書：ADR-035（新規）、ADR-032 の例4 に追記、写し 6 つの印を ADR-035 に、README・manual の組み込み関数の一覧、library.md／en の Known Limitations の行と CPython と違うところ、開発計画書の表
- **0.1.16 を出す途中（田中さん「お願いします」：ADR-034・035 の push・Release・公開）**：compare-lib-release で、既存の semantics_dict_update.py のトレースが 0.1.15 と違うのを見つけた（2f90f6b で d.update(obj) が値を全部読んでから入れるようになり、__getitem__ の中から見た d が空になっていた。CPython は 1 つずつ入れる）。builtins.js の mappingEntries に 1 組ずつ入れる関数 put を渡せるようにして直し、tests/cases/semantics_dict_update_progress.py を足した（直す前のエンジンで CPython と違うことを確かめた）。ADR-034 の「結果」に追記。scripts/mutation-check.mjs の ADR-031 の 1 通りを今のソースに合わせ、「組を全部読んでから入れる」通りを 1 つ足した（harness.test は通る）。コミットしていない。test:dom は 29 本・2059 件同じ。coverage:check とわざと壊す確認（mutation）は、古い表で落ちたので流し直している最中。この後：直しのコミット → 版上げ（a2cc5c0 と同じ 8 ファイル）→ compare-lib-release → 3 つのコミットの push → CI → Release → 公開
- この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）

### 次にやること

1. 次の候補を田中さんに尋ねる（dir() の組み込みの値・dataclass などへの広げ方、coverage-allowlist の古い登録の整理など）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
