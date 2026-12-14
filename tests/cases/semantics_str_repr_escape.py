# 印字できない文字の repr（CPython と同じく \x・\u の形にする。ADR-040 で見つけて直した）
s = "a\x00b\x08c\x7f ​﻿"
print(repr(s))
print([s, "あ", "😀", "\U000e0001"])
print(repr("it's"), repr('say "hi"'), repr("both ' \""))
print(len(s))
print(repr("\0\12\101"), "\U0001F600" == "😀")
