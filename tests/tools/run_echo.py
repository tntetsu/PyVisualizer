"""run_echo.py — input() を「端末と同じく、読んだ行をプロンプトの後に表示する」形にしてプログラムを実行する

  python3 -I tests/tools/run_echo.py <program.py> < input.txt

PyVisualizer の input() は、画面の入力欄の行を読み、端末と同じく読んだ行をコンソールに表示する（ADR-007）。
標準入力をリダイレクトした CPython は読んだ行を表示しないので、CPython との比較ではこの形にそろえる。
sys.stdin の readline()・read()・readlines()・for line in sys.stdin も同じく、読んだ行を表示する（ADR-044）。
"""
import builtins
import runpy
import sys


REAL_STDIN = sys.stdin


def echo(text):
    if text:
        sys.stdout.write(text if text.endswith('\n') else text + '\n')
    return text


class EchoStdin:
    """読んだ行を表示する sys.stdin（ほかの属性は本物に任せる）"""

    def readline(self, size=-1):
        return echo(REAL_STDIN.readline(size))

    def read(self, size=-1):
        return ''.join(echo(line) for line in REAL_STDIN.read(size).splitlines(keepends=True))

    def readlines(self):
        return [echo(line) for line in REAL_STDIN.readlines()]

    def __iter__(self):
        for line in REAL_STDIN:
            yield echo(line)

    def __repr__(self):
        return repr(REAL_STDIN)

    def __getattr__(self, name):
        return getattr(REAL_STDIN, name)


def echo_input(prompt=''):
    sys.stdout.write(str(prompt))
    line = REAL_STDIN.readline()
    if not line:
        raise EOFError('EOF when reading a line')
    line = line.rstrip('\n')
    sys.stdout.write(line + '\n')
    return line


def main():
    builtins.input = echo_input
    sys.stdin = EchoStdin()
    path = sys.argv[1]
    sys.argv = sys.argv[1:]
    runpy.run_path(path, run_name='__main__')


if __name__ == '__main__':
    main()
