# HAR-005: 写した hook が、読むだけの操作と heredoc の中身を止めた

- 日付: 2026-12-01
- 状態: 済み

## 起きたこと

写した `protect-production.py` が、このセッションの中で 2 回、書き換えでない操作を止めた。

1. 兄弟のタグを調べる `git -C ../JSInterpreter tag -l "multilang-*"`。`git tag` を書き換えの git のサブコマンドとして扱い、一覧（`-l`）を区別していなかった（`git branch`・`git worktree list` は区別していた）
2. テストのファイルに例を書き足す `python3 - <<'EOF'` の、heredoc の中の文字列 `tee ../BhvVisualizer/x.txt`。heredoc の中身（ファイルに書くデータ）をコマンドとして読んでいた（`commit-gate.py` は Cpp-HAR-010 の追記で中身を除いていたが、こちらには入っていなかった）

## 変えた仕組み

- `git tag` は、引数なし・`-l`・`--list`・`-v`・`-n`・`--contains`・`--points-at` なら通す。作る・消す（`git tag x`・`-d`・`-a`）は止める
- heredoc の中身を除いてから調べる（`strip_heredocs`）。heredoc で書く先（`cat > ../JSVisualizer/x <<EOF` の最初の行）は残るので止める。改行で区切ったコマンドも 1 つずつ調べる

## 確かめ方

`tests/harness.test.js` に、通す例（タグの一覧 3 つ・heredoc の中身 2 つ）と止める例（タグを作る・消す 3 つ・heredoc で書く先・改行の後のコマンド）を足した。

## 残ったこと

JavaVisualizer・CppVisualizer の同じ hook にも同じ誤りがある。向こうのセッションで直す（台帳 XR-012）。CppVisualizer は同じ日に直した（Cpp-HAR-026）。向こうが足したわざと壊す確認の 2 通り（heredoc の中身をコマンドと読む・タグの一覧を止める）を、こちらにも写した
