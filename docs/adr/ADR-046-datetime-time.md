# ADR-046: datetime.time

- ステータス: 採用（2026-12-14。田中さん「A1,A2,B3をこのセッションで片づけて，他は今はやらない（「まだ対応していません」扱いにする）ことにします」）
- 日付: 2026-12-14
- 関係：[ADR-013](ADR-013-more-modules.md)（datetime）、[ADR-043](ADR-043-format-dunder.md)（日付の書式指定）

## 背景

`datetime.time` は「AttributeError: module 'datetime' has no attribute 'time'」だった。開店の時刻・締め切りの時刻など、日付のない時刻はときどき使う。2026-12-14 の優先順位の B3。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `time(hour=0, minute=0, second=0, microsecond=0)`、属性 `hour`・`minute`・`second`・`microsecond`、repr（`datetime.time(9, 30)`）・str（`09:30:00`）・`isoformat()`・`strftime()`・書式指定（`f"{t:%H:%M}"`）、比較・`hash`・辞書のキー、`replace()`、`datetime` の `time()`、`datetime.combine(date, time)` | `tzinfo`・`fold`、`isoformat(timespec=)`、`time.fromisoformat()`、`time.min`・`time.max` |

CPython 3.12 と同じにするもの：範囲外の値の `ValueError`（`hour must be in 0..23`）、`strftime` の日付の部分は 1900-01-01、`time` と `datetime` は等しくならない。

CPython と違うもの（前からの `date`・`datetime`・`timedelta` と同じ）：エラーの文面の型の名前は `time`（CPython は `datetime.time`。`'<' not supported between instances of 'time' and 'datetime'`）。型の名前は値の JSON の `type` にも使うので、今回は変えない。

**追記（2026-12-14）**：[ADR-047](ADR-047-exit-message-and-c-type-names.md) で、エラーの文面の型の名前を CPython と同じ `datetime.time` などにした（値の JSON・`typeName()` は変えない）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-046 例1〜3）。3 件とも、入れる前のコード（`613ce25` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_datetime_time.py`・`error_datetime_time_range.py`。

1. `open_at = time(9, 30)` のとき、`print(open_at, repr(open_at), open_at < time(10), f"{open_at:%H時%M分}")` は `09:30:00 datetime.time(9, 30) True 09時30分`
2. `datetime.combine(date(2026, 12, 14), time(18, 30))` は `2026-12-14 18:30:00`、その `time()` は `18:30:00`
3. `time(24, 0)` は「ValueError: hour must be in 0..23」

## 決定

1. **`lib/datetime.js` に `TimeClass` を足す**（`date`・`datetime` と同じく組み込みのクラス。値のキーは時・分・秒・マイクロ秒）。比べ方・`strftime` は `date`・`datetime` のものを広げて使う

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（`time` の値は `datetime` と同じくインスタンスの形）
