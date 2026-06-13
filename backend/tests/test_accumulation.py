import numpy as np
import pandas as pd

from app.analysis.accumulation import detect_accumulation


def _make_df(closes):
    closes = np.asarray(closes, dtype=float)
    idx = pd.bdate_range(end="2024-01-01", periods=len(closes))
    return pd.DataFrame(
        {
            "open": closes,
            "high": closes * 1.005,
            "low": closes * 0.995,
            "close": closes,
            "volume": np.full(len(closes), 1_000_000.0),
        },
        index=idx,
    )


def test_detects_sideways_accumulation():
    rng = np.random.default_rng(1)
    # Abwärtstrend mit realistischem Rauschen, dann ruhige enge Seitwärtsphase.
    down = np.linspace(150, 100, 70) + rng.normal(0, 2.0, 70)
    flat = 100 + rng.normal(0, 0.4, 40)  # deutlich ruhiger als der Trend davor
    df = _make_df(np.concatenate([down, flat]))
    res = detect_accumulation(df, window=30)
    assert res.in_accumulation is True
    assert res.range_low is not None and res.range_high is not None
    assert res.range_low < res.range_high


def test_strong_trend_is_not_accumulation():
    # Durchgehend steiler Aufwärtstrend -> keine enge Range.
    up = np.linspace(100, 250, 100)
    df = _make_df(up)
    res = detect_accumulation(df, window=30)
    assert res.in_accumulation is False


def test_insufficient_data():
    df = _make_df(np.linspace(100, 110, 20))
    res = detect_accumulation(df, window=30)
    assert res.in_accumulation is False
    assert "Zu wenige" in res.description
