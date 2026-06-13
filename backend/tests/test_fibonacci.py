from app.analysis.fibonacci import fib_levels, golden_pocket
from app.analysis.pivots import SwingPoint


def _swing(index, price, kind):
    return SwingPoint(index=index, price=price, kind=kind)


def test_fib_levels_for_upswing():
    # Aufwärts-Swing 100 -> 200
    pivots = [_swing(0, 100.0, "low"), _swing(10, 200.0, "high")]
    levels = fib_levels(pivots)
    by_ratio = {l.ratio: l.price for l in levels}

    # 0.5-Retracement von 100->200 liegt bei 150.
    assert abs(by_ratio[0.5] - 150.0) < 0.01
    # 0.618-Retracement bei 200 - 100*0.618 = 138.2
    assert abs(by_ratio[0.618] - 138.2) < 0.01
    # 1.618-Extension bei 100 + 100*1.618 = 261.8
    assert abs(by_ratio[1.618] - 261.8) < 0.01


def test_golden_pocket_band():
    pivots = [_swing(0, 100.0, "low"), _swing(10, 200.0, "high")]
    gp = golden_pocket(pivots)
    assert gp is not None
    low, high = gp
    assert low < high
    # Golden Pocket zwischen 138.2 (0.618) und 150 (0.5)
    assert abs(low - 138.2) < 0.5
    assert abs(high - 150.0) < 0.5


def test_no_levels_without_swing():
    assert fib_levels([]) == []
    assert golden_pocket([_swing(0, 100.0, "low")]) is None
