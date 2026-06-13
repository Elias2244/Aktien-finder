import numpy as np

from app.analysis.pivots import adaptive_zigzag, zigzag


def _triangle_wave(peaks, troughs, n_per_leg=10):
    """Baut eine Zickzack-Reihe aus abwechselnden Hochs/Tiefs."""
    series = []
    points = []
    for i in range(len(peaks)):
        points.append(troughs[i])
        points.append(peaks[i])
    series_vals = []
    for a, b in zip(points[:-1], points[1:]):
        series_vals.extend(np.linspace(a, b, n_per_leg, endpoint=False))
    series_vals.append(points[-1])
    return np.array(series_vals)


def test_zigzag_detects_alternating_swings():
    # Klare Zickzack-Bewegung: 100 -> 120 -> 90 -> 130 -> 80
    prices = _triangle_wave([120, 130], [100, 90, 80])
    highs = prices * 1.001
    lows = prices * 0.999
    pivots = zigzag(highs, lows, pct=0.05)

    assert len(pivots) >= 4
    kinds = [p.kind for p in pivots]
    # Strikt alternierend
    for a, b in zip(kinds[:-1], kinds[1:]):
        assert a != b


def test_zigzag_filters_small_noise():
    # Aufwärtstrend mit kleinem Rauschen < Schwelle -> wenige Swings
    base = np.linspace(100, 200, 200)
    noise = np.sin(np.linspace(0, 40, 200)) * 0.5  # < 1 % Amplitude
    prices = base + noise
    pivots = zigzag(prices * 1.001, prices * 0.999, pct=0.08)
    # Sollte im Wesentlichen Start und Ende erfassen, keine Rausch-Swings.
    assert len(pivots) <= 4


def test_adaptive_zigzag_returns_enough_swings():
    prices = _triangle_wave([120, 135, 150], [100, 95, 105, 90])
    highs = prices * 1.002
    lows = prices * 0.998
    pivots = adaptive_zigzag(highs, lows)
    assert len(pivots) >= 5


def test_empty_input():
    assert zigzag(np.array([]), np.array([])) == []
