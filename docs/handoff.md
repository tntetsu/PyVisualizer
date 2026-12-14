# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-14。0.1.9〜0.1.16 を Release・公開）

### 今の状態

- **出したもの**（どれも push・CI 成功・Release・公開済み。経緯は handoff-history.md の 2026-12-13〜14）：IntEnum・StrEnum（ADR-024、0.1.9）〜 itertools.tee（ADR-028、0.1.13）、0.1.14（ADR-029 class C(str, Enum)・ADR-030 singledispatch）
- **0.1.15（田中さん「次の候補を順にお願いします」→「お願いします」で push・Release・公開）**：21c0cb8 dict.update のキーワード引数・組の並び（ADR-031）、178b142 locals()・globals()・引数のない vars()・dir()、`__name__`（ADR-032）、36312b2 functools.singledispatchmethod（ADR-033）、版上げ a2cc5c0。どのコミットも重い確認 3 つが通ってからコミットした（版上げの後は coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）2 通り検出）。compare-lib-release：0.1.14 との違いは新しいテストケース 8 本 × 日英の 16 件だけ。push 済み（CI 49193340572 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.15 、公開 run 49193846248 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.15.js は手元の配布物と同じ sha256）
- **0.1.16（田中さん「お願いします」で push・Release・公開）**：2f90f6b 辞書の ** 展開（ADR-034）、98ea9ec dir(obj)（ADR-035）、f5321aa ADR-034 の戻りの直し（compare-lib-release で見つけた：d.update(obj) が値を全部読んでから入れていた）、版上げ f4a9ebe（どのコミットも重い確認 3 つが通ってからコミットした。中身は各 ADR とコミットのメッセージ）。compare-lib-release：0.1.15 との違いは新しいテストケース 5 本 × 日英の 10 件だけ。push 済み（CI 49199864398 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.16 、公開 run 49200244684 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.16.js は手元の配布物と同じ sha256）
- **田中さん「次の候補 2 つを進めてください」（コミットした・push していない。重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）41 通り検出）**
  - ADR-036 dir() の組み込みの値・例外・dataclass・抽象基底クラス・列挙型：src/engine/dir-names.js（新規。CPython 3.12 の dir() の表を python3 で出して写した）、builtins.js の classDirNames（MRO のクラスごとに名前を足す）・enumClassDir・enumMemberDir。関数・int/str を混ぜた列挙型・名前付きタプル・__slots__ は NotImplemented（文面を変えた）。tests/cases/semantics_dir_builtins.py（CPython と同じ）、ADR-036 例1〜5（f4a9ebe のエンジンで 5 件とも失敗）、ADR-032 例4・ADR-035 例3〜4 をまだ扱わないものに変えた。文書：ADR-036、ADR-032・035 に追記、写し 6 つの印、README・manual・library.md／en・開発計画書・CLAUDE.md の構成。npm test 917 件通過
  - coverage-allowlist の古い登録（parse.js のデコレーターの unsupported）：届いたらファイルに書く印を入れて全テストを流し、0 回だった（本当に届かない。測り方のぶれ）。外すと失敗する回が出るので残し、"unstable": true を付けて、coverage-check.mjs が古い登録として出さないようにした（c656557）
- この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）

### 次にやること

1. 0.1.17（田中さん「おねがいします」で push・Release・公開を進めている）：版上げをコミットした（重い確認 3 つは通った：coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）2 通り検出）。compare-lib-release：0.1.16 との違いは semantics_dir_builtins（新規）と semantics_dir_object（0.1.16 の dir(object()) が __dict__ などを含めて 27 個を返していたバグが直った分）の日英 4 件。この後：3 つのコミット（c656557・4057c58・版上げ）の push → CI → Release → 公開

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
