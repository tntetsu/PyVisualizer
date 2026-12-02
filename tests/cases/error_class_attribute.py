# クラスにない属性を読む（インスタンスでなくクラスそのもの。builtins.js の getAttr のクラスの側）
class Point:
    dims = 2


print(Point.dims)
print(hasattr(Point, "z"))
print(Point.z)
