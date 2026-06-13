from app.analysis.pivots import SwingPoint
from app.analysis.support_resistance import (
    detect_levels,
    nearest_resistance,
    nearest_support,
)


def _swing(index, price, kind):
    return SwingPoint(index=index, price=price, kind=kind)


def test_clusters_nearby_pivots_into_one_level():
    # Drei Tiefs nahe 100, drei Hochs nahe 120
    pivots = [
        _swing(0, 100.0, "low"),
        _swing(10, 120.0, "high"),
        _swing(20, 100.5, "low"),
        _swing(30, 119.5, "high"),
        _swing(40, 99.8, "low"),
        _swing(50, 120.3, "high"),
    ]
    levels = detect_levels(pivots, last_price=110.0, n_bars=60, tolerance=0.02)
    prices = sorted(round(l.price) for l in levels)
    # Erwartet etwa zwei Cluster: ~100 und ~120
    assert any(abs(p - 100) <= 2 for p in prices)
    assert any(abs(p - 120) <= 2 for p in prices)


def test_kind_relative_to_price():
    pivots = [_swing(0, 90.0, "low"), _swing(10, 130.0, "high")]
    levels = detect_levels(pivots, last_price=110.0, n_bars=20)
    by_price = {round(l.price): l.kind for l in levels}
    assert by_price[90] == "support"
    assert by_price[130] == "resistance"


def test_nearest_helpers():
    pivots = [
        _swing(0, 80.0, "low"),
        _swing(10, 95.0, "low"),
        _swing(20, 125.0, "high"),
        _swing(30, 140.0, "high"),
    ]
    levels = detect_levels(pivots, last_price=110.0, n_bars=40)
    sup = nearest_support(levels, 110.0)
    res = nearest_resistance(levels, 110.0)
    assert sup is not None and sup.price < 110.0
    assert res is not None and res.price > 110.0
    # Nächste Unterstützung ist die höchste unter dem Preis.
    assert sup.price == max(l.price for l in levels if l.price < 110.0)
