# 自作のコンテナのクラス：添字・スライス・代入・削除・複合代入が特殊メソッドを呼ぶ（ADR-038）
class Grid:
    def __init__(self, width, height):
        self.width = width
        self.cells = [0] * (width * height)

    def __getitem__(self, pos):
        if isinstance(pos, slice):
            return self.cells[pos]
        row, col = pos
        return self.cells[row * self.width + col]

    def __setitem__(self, pos, value):
        row, col = pos
        self.cells[row * self.width + col] = value

    def __delitem__(self, pos):
        row, col = pos
        self.cells[row * self.width + col] = 0

    def __len__(self):
        return len(self.cells)


grid = Grid(3, 2)
grid[0, 1] = 5
grid[1, 2] = 7
grid[1, 2] += 1
print(grid[0, 1], grid[1, 2], grid[:3], grid[3:], len(grid))
del grid[0, 1]
print(grid.cells)


class Window:
    def __init__(self, data):
        self.data = data

    def __getitem__(self, index):
        if isinstance(index, slice):
            start, stop, step = index.indices(len(self.data))
            return Window(self.data[start:stop:step])
        return self.data[index]

    def __repr__(self):
        return f"Window({self.data})"


w = Window([10, 20, 30, 40, 50])
print(w[1:4], w[::-2], w[0], w[-1])
for item in w:
    print(item, end=" ")
print()
