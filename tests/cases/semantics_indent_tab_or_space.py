def with_tabs(n):
	total = 0
	for i in range(n):
		total += i
	return total


def with_spaces(n):
    total = 1
    for i in range(1, n):
        total *= i
    return total


def with_two(n):
  if n > 2:
    return "big"
  return "small"


class Mixed:
	def first(self):
		return 1

	def second(self):
	    return 2


print(with_tabs(4), with_spaces(4))
print(with_two(3), with_two(1))
m = Mixed()
print(m.first(), m.second())
