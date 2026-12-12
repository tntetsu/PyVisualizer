# SystemExit の code：引数がなければ None、1 つならその値、2 つ以上なら args のタプル
for args in [(), (3,), ("bye",), (1, 2)]:
    try:
        raise SystemExit(*args)
    except SystemExit as e:
        print(repr(e.code), e.args)
try:
    exit(5)
except SystemExit as e:
    print("exit", e.code)
try:
    quit()
except SystemExit as e:
    print("quit", e.code)
