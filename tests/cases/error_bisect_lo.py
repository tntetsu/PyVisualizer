# bisect の lo が負（ADR-045）
import bisect

bisect.bisect_left([1, 2], 1, -1)
