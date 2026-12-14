"""trace_states.py — CPython で Python プログラムを実行し、変数の状態の変化の列を JSON で出す

  python3 -I tests/tools/trace_states.py <program.py>

sys.settrace で、各行の実行前（line）と関数を抜けるとき（return）に、そのフレームの変数の repr を取り、
前回から変わったものを「関数名:変数名=repr」として順に記録する。
関数のフレームは自分のローカル変数（co_varnames と、内側の関数が使う co_cellvars）だけを見る。
内側の関数から見た外側の変数（co_freevars）は、外側のフレームで記録されるので含めない。
モジュールのフレームは、__ で始まる名前と、関数・モジュール・クラスを除く。
PyVisualizer の tests/line-state.test.js が、PyDebugger のトレースから作った列と比べる。

スレッド（threading。ADR-048）：threading.settrace でほかのスレッドも同じく追い、main 以外のスレッドの変化には
「スレッドの名前|」を付ける（比べる側はスレッドごとの列を比べる。スレッドの間の順は、切り替える所が本物と違うので比べない）。
スレッドを使うプログラムでは、モジュールの変数を比べない（スレッドが共有して書き換えるので、main が見る時点が本物と違う）。
"""
import builtins
import inspect
import io
import json
import re
import sys
import threading
import types

SKIP_TYPES = (types.FunctionType, types.BuiltinFunctionType, types.ModuleType, type, types.MethodType)
BUILTIN_VALUE_TYPES = (int, float, str, bool, list, tuple, dict, set, frozenset, range, type(None))
# threading.Thread の中の属性（Thread を継いだクラスのインスタンスで除く）。名前を渡して作るので、Thread-番号 の数を進めない
THREAD_INTERNAL = set(vars(threading.Thread(name='_')).keys())   # 名前を渡すと Thread-番号 を使わない


def future_repr(v):
    """asyncio の Task・Future（ADR-020）：PyVisualizer と同じく、ファイルの位置・待っている物・コールバックを書かない形にする"""
    aio = sys.modules.get('asyncio')
    if aio is None or not isinstance(v, aio.Future):
        return None
    state = v._state.lower()
    if state == 'finished':
        exc = v._exception
        state += f' exception={exc!r}' if exc is not None else f' result={v._result!r}'
    if isinstance(v, aio.Task):
        head, _, rest = state.partition(' ')
        return f"<Task {head} name={v.get_name()!r} coro=<{v.get_coro().__qualname__}()>{' ' + rest if rest else ''}>"
    return f'<{type(v).__name__} {state}>'


def srepr(v):
    """repr と同じだが、集合は要素の repr を並べ替えて出す（CPython の集合の順序はハッシュ値で決まり、PyVisualizer と比べられないため）"""
    if isinstance(v, BaseException):
        return f'<{type(v).__name__}>'   # 例外は型だけを比べる（PyVisualizer がエンジンで投げる例外のメッセージは日本語）
    fut = future_repr(v)
    if fut is not None:
        return fut
    en = sys.modules.get('enum')
    if en is not None and isinstance(v, en.Enum):
        return repr(v)   # 列挙型のメンバーは repr（<Color.RED: 1>。属性は CPython の内部の名前なので比べない。ADR-021）
    if not isinstance(v, BUILTIN_VALUE_TYPES) and hasattr(v, '__dict__') and type(v).__module__ == '__main__':
        # ユーザー定義のクラスのインスタンスは、ユーザーの __repr__ を呼ばずに属性から作る
        # （__init__ の途中などで __repr__ が失敗しうるため。PyVisualizer 側も同じ形にする）。
        # Thread を継いだクラスは、Thread の中の属性（_target・_name など）を除く（PyVisualizer は利用者の属性だけを見せる。ADR-048）
        attrs = {k: x for k, x in vars(v).items() if not (isinstance(v, threading.Thread) and k in THREAD_INTERNAL)}
        return f'<{type(v).__name__} {srepr(attrs)}>'
    if isinstance(v, threading.Thread):
        # スレッドの repr の ident（started 139768998225600）は実行ごとに変わるので除く（PyVisualizer は書かない）
        return re.sub(r' \d+\)>$', ')>', repr(v))
    if isinstance(v, (set, frozenset)):
        return '{' + ', '.join(sorted(srepr(x) for x in v)) + '}' if v else 'set()'
    if isinstance(v, list):
        return '[' + ', '.join(srepr(x) for x in v) + ']'
    if isinstance(v, tuple):
        return '(' + srepr(v[0]) + ',)' if len(v) == 1 else '(' + ', '.join(srepr(x) for x in v) + ')'
    if isinstance(v, dict):
        return '{' + ', '.join(f'{srepr(k)}: {srepr(x)}' for k, x in v.items()) + '}'
    # map・イテレーターなどの「<… object at 0x…>」はアドレスを除く（PyVisualizer はアドレスを付けない。ADR-011）
    return drop_waiters(re.sub(r' at 0x[0-9a-f]+', '', repr(v)))


def drop_waiters(text):
    """asyncio の Queue・Lock・Event の、待っているタスクの数を除く（ADR-020）。CPython はフレームが止まった後（自分が待ちの列に
    入った後）に状態を見るが、PyVisualizer は止まる前の最後のイベントで見るので、待っている数だけは比べられない"""
    return re.sub(r', waiters:\d+| _(?:getters|putters)\[\d+\]', '', text)


def main():
    path = sys.argv[1]
    with open(path, encoding='utf-8') as f:
        code = compile(f.read(), path, 'exec')

    changes = []
    prev = {}
    last_line = {}   # id(frame) → 直前の line イベントの行
    gen_frames = {}  # id(frame) → ジェネレーターのフレーム（id が使い回されないように持っておく）

    with open(path, encoding='utf-8') as f:
        uses_threads = re.search(r'^\s*(?:import\s+(?:threading|concurrent\.futures)\b|from\s+(?:threading|concurrent\.futures)\s+import\b)', f.read(), re.M) is not None

    def snapshot(frame):
        co = frame.f_code
        if co.co_name == '<module>':
            if uses_threads:
                return {}
            items = {k: v for k, v in frame.f_locals.items() if not k.startswith('__')}
        else:
            names = set(co.co_varnames) | set(co.co_cellvars)
            items = {k: v for k, v in frame.f_locals.items() if k in names}
        return {k: srepr(v) for k, v in items.items() if not isinstance(v, SKIP_TYPES)}

    def check(frame):
        cur = snapshot(frame)
        old = prev.get(id(frame), {})
        for k, v in cur.items():
            if old.get(k) != v:
                th = threading.current_thread()
                prefix = '' if th is threading.main_thread() else f'{th.name}|'
                changes.append(f'{prefix}{frame.f_code.co_name}:{k}={v}')
        prev[id(frame)] = cur

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != path:
            return None
        # ジェネレーター式・内包表記のフレーム（<genexpr> など）は内部の動きなので対象外
        # （PyVisualizer はジェネレーター式をその場で全部計算し、内包表記の中もチェックしない）
        if frame.f_code.co_name in ('<genexpr>', '<listcomp>', '<dictcomp>', '<setcomp>'):
            return None
        # ジェネレーターのフレーム（ADR-018）：再開のたびに call、yield で止まるたびに return が来る。止まっている間も前の値を覚えておき、
        # 再開で全部を出し直さない（PyVisualizer は、ジェネレーターの 1 つのフレームを最後まで 1 つとして扱う）。
        # 同じ id を別のフレームが使わないように、フレームを持っておく
        # コルーチン（async def。ADR-020）のフレームも、await で止まって再開するのでジェネレーターと同じに扱う
        is_gen = bool(frame.f_code.co_flags & (inspect.CO_GENERATOR | inspect.CO_COROUTINE))
        if event == 'call':
            if not (is_gen and id(frame) in prev):
                prev[id(frame)] = {}
            if is_gen:
                gen_frames[id(frame)] = frame
        elif event == 'return' and is_gen:
            check(frame)
        elif event == 'line' and last_line.get(id(frame)) == frame.f_lineno:
            # 同じ行の line イベントが続くのは、行の中で後ろへ戻ったとき（内包表記の繰り返し）。CPython 3.12 は内包表記を
            # 呼び出し元のフレームの中で実行する（PEP 709）ので、ここでは内包表記の変数が一時的に見える。チェックしない
            pass
        elif event in ('line', 'return'):
            check(frame)
            if event == 'return':
                prev.pop(id(frame), None)
                last_line.pop(id(frame), None)
        if event == 'line':
            last_line[id(frame)] = frame.f_lineno
        return tracer

    # input() は、端末と同じく読んだ行を表示する形にする（tools/run_echo.py と同じ。ADR-007）
    def echo_input(prompt=''):
        sys.stdout.write(str(prompt))
        line = sys.stdin.readline()
        if not line:
            raise EOFError('EOF when reading a line')
        return line.rstrip('\n')
    builtins.input = echo_input
    g = {'__name__': '__main__', '__builtins__': builtins}
    error = None
    out, sys.stdout = sys.stdout, io.StringIO()   # プログラムの print は JSON と混ぜない
    sys.settrace(tracer)
    threading.settrace(tracer)
    try:
        exec(code, g)
    except SystemExit:
        pass   # exit()・quit() は正常な終わり（PyVisualizer も同じ。ADR-011）
    except BaseException as e:  # noqa: BLE001  例外で終わるプログラムも、そこまでの変化を出す
        error = type(e).__name__
    finally:
        threading.settrace(None)
        sys.settrace(None)
        sys.stdout = out
    json.dump({'changes': changes, 'error': error}, sys.stdout, ensure_ascii=False)


if __name__ == '__main__':
    main()
