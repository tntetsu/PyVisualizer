class R:
    def __iter__(self):
        return self


next(R())
