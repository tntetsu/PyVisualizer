# json.loads：JSON の文字列を Python の値にする（ADR-040）
import json

data = json.loads('{"name": "Alice", "scores": [90, 85.5], "active": true, "note": null}')
print(data)
print(data["scores"][1], type(data["scores"][0]).__name__)
total = sum(data["scores"])
print(total)
print(json.loads("[1, 2, 3]"))
print(json.loads('"\\u3042\\ud83d\\ude00\\n"'))
print(json.loads('"\\ud83d\\u0041"') == "\ud83dA")
print(json.loads("123456789012345678901234567890"))
print(json.loads("1e400"), json.loads("NaN"))
print(json.loads('{"a": 1, "a": 2}'))
print(json.loads('{"x": {"y": [true, false]}}', object_hook=lambda d: sorted(d)))
print(json.loads('{"b": 1, "a": 2}', object_pairs_hook=list))
print(json.loads("[1, 2.50, 3]", parse_float=str, parse_int=str))
round_trip = json.loads(json.dumps({"k": [1, "two", None]}))
print(round_trip)
for text in ['{"a": 1,}', "[1, 2", "", '{"a" 1}', '"abc', "[1] x", '{\n  "a": tru\n}']:
    try:
        json.loads(text)
    except json.JSONDecodeError as e:
        print(e.msg, e.pos, e.lineno, e.colno, e.doc == text)
try:
    json.loads("nope")
except ValueError as e:
    print(type(e).__name__, isinstance(e, json.JSONDecodeError))
print(json.JSONDecodeError)
