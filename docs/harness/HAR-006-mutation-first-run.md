# HAR-006: わざと壊す確認の初回で、1 通りを見逃した（壊し方の誤り）

- 日付: 2026-12-01
- 状態: 済み

## 起きたこと

`npm run mutation:check` を初めて流すと、41 通りのうち 1 通りを `tests/parse.test.js` が見逃した：「かっこ付きの比較も連鎖にまとめる」（`parse.js` の `isCompare(left) && !l.parenthesized` から `!l.parenthesized` を外す）。

調べると、テストの弱さではなく壊し方の誤りだった。`isCompare` は Lezer のノードの種類を見るので、かっこ付きの左辺（`ParenthesizedExpression`）はもともと連鎖にならない。外した条件は重ねての守りで、外しても動きが変わらない（JavaVisualizer の Java-HAR-005 にも同じ種類の誤りがあった）。

## 変えた仕組み

壊し方を「比較の連鎖をまとめない（`1 < x <= 3` を `(1 < x) <= 3` と読む）」に替えた。`scripts/mutation-check.mjs` に、元の壊し方が壊し方にならない理由を書き残した。

## 確かめ方

`npm run mutation:check` で 41 通りすべてをテストが見つけ、印を書いた。

## 教訓

見逃しが出たら、まずその壊し方で動きが本当に変わるかを確かめる（テストを足す前に）。
