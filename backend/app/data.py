"""Kursdaten-Beschaffung.

Holt OHLCV-Daten primär über yfinance (Yahoo Finance). Wenn kein Internet
verfügbar ist (z.B. in einer Sandbox) oder der Abruf fehlschlägt, wird
automatisch auf deterministisch erzeugte, synthetische Demo-Daten
zurückgegriffen, damit die App immer lauffähig bleibt.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd

SAMPLE_DIR = Path(__file__).resolve().parents[2] / "sample_data"

# Anzahl Handelstage je Periode (Näherung, nur für Demo-Datenlänge relevant).
_PERIOD_DAYS = {
    "1mo": 22,
    "3mo": 66,
    "6mo": 132,
    "1y": 252,
    "2y": 504,
    "5y": 1260,
}


@dataclass
class PriceData:
    """Container für geladene Kursdaten und Metadaten."""

    ticker: str
    df: pd.DataFrame  # Index: DatetimeIndex; Spalten: open, high, low, close, volume
    name: Optional[str]
    currency: Optional[str]
    is_demo: bool
    notice: Optional[str] = None


def period_to_days(period: str) -> int:
    return _PERIOD_DAYS.get(period, 252)


def _normalize_df(df: pd.DataFrame) -> pd.DataFrame:
    """Bringt einen yfinance-DataFrame in ein einheitliches Schema."""
    df = df.rename(columns={c: c.lower() for c in df.columns})
    cols = ["open", "high", "low", "close", "volume"]
    df = df[[c for c in cols if c in df.columns]].copy()
    df = df.dropna()
    df.index = pd.to_datetime(df.index)
    return df


def _fetch_yfinance(ticker: str, period: str, interval: str) -> pd.DataFrame:
    """Versucht, Daten von Yahoo Finance zu laden. Wirft bei Fehler/Leerergebnis."""
    import yfinance as yf

    data = yf.download(
        ticker,
        period=period,
        interval=interval,
        progress=False,
        auto_adjust=True,
        threads=False,
    )
    if data is None or data.empty:
        raise RuntimeError(f"Keine Daten von Yahoo für '{ticker}' erhalten.")
    # yfinance liefert bei einzelnen Tickern teils MultiIndex-Spalten.
    if isinstance(data.columns, pd.MultiIndex):
        data.columns = data.columns.get_level_values(0)
    return _normalize_df(data)


def _yf_meta(ticker: str) -> tuple[Optional[str], Optional[str]]:
    """Holt Anzeigename und Währung (best effort)."""
    try:
        import yfinance as yf

        info = yf.Ticker(ticker).fast_info
        name = getattr(info, "shortName", None) or None
        currency = getattr(info, "currency", None) or None
        return name, currency
    except Exception:
        return None, None


def _seed_for(ticker: str) -> int:
    """Stabiler Seed pro Ticker, damit Demo-Daten reproduzierbar sind."""
    h = hashlib.sha256(ticker.upper().encode()).hexdigest()
    return int(h[:8], 16)


def generate_demo_df(ticker: str, n: int = 252) -> pd.DataFrame:
    """Erzeugt deterministische, plausibel aussehende OHLCV-Demo-Daten.

    Die Reihe ist bewusst so konstruiert, dass typische Strukturen entstehen:
    ein Abwärtstrend, eine Seitwärts-/Akkumulationsphase und ein anschließender
    Impuls nach oben — damit die Analyse-Module etwas zu erkennen haben.
    """
    rng = np.random.default_rng(_seed_for(ticker))
    n = max(n, 120)

    base = 50 + (_seed_for(ticker) % 200)  # ticker-abhängiges Preisniveau
    # Trendsegmente: Abwärts -> Seitwärts (Akkumulation) -> Aufwärts-Impuls
    seg1 = int(n * 0.30)
    seg2 = int(n * 0.35)
    seg3 = n - seg1 - seg2

    drift = np.concatenate([
        np.full(seg1, -0.0035),   # Abwärtstrend
        np.full(seg2, 0.0002),    # Seitwärts / leichte Akkumulation
        np.full(seg3, 0.0045),    # Aufwärts-Impuls
    ])
    noise = rng.normal(0, 0.012, n)
    # In der Seitwärtsphase die Volatilität dämpfen (typisch für Akkumulation).
    noise[seg1:seg1 + seg2] *= 0.5

    rets = drift + noise
    close = base * np.exp(np.cumsum(rets))

    # Intraday-Range aus tagesabhängiger Spanne ableiten.
    spread = np.abs(rng.normal(0, 0.01, n)) + 0.004
    high = close * (1 + spread)
    low = close * (1 - spread)
    open_ = np.concatenate([[close[0]], close[:-1]]) * (1 + rng.normal(0, 0.003, n))
    high = np.maximum.reduce([high, open_, close])
    low = np.minimum.reduce([low, open_, close])
    volume = rng.integers(500_000, 5_000_000, n).astype(float)
    # In der Akkumulationsphase tendenziell geringeres Volumen.
    volume[seg1:seg1 + seg2] *= 0.6

    end = datetime.utcnow().date()
    # Geschäftstage rückwärts erzeugen.
    idx = pd.bdate_range(end=end, periods=n)

    df = pd.DataFrame(
        {
            "open": np.round(open_, 2),
            "high": np.round(high, 2),
            "low": np.round(low, 2),
            "close": np.round(close, 2),
            "volume": volume,
        },
        index=idx,
    )
    return df


def _load_sample_csv(ticker: str) -> Optional[pd.DataFrame]:
    path = SAMPLE_DIR / f"{ticker.upper()}.csv"
    if not path.exists():
        return None
    df = pd.read_csv(path, parse_dates=["time"]).set_index("time")
    return _normalize_df(df)


def get_price_data(
    ticker: str,
    period: str = "1y",
    interval: str = "1d",
    allow_network: bool = True,
) -> PriceData:
    """Lädt Kursdaten mit robustem Fallback.

    Reihenfolge: yfinance (falls erlaubt) -> Sample-CSV -> synthetische Demo-Daten.
    """
    ticker = ticker.strip().upper()
    if not ticker:
        raise ValueError("Leerer Ticker.")

    if allow_network:
        try:
            df = _fetch_yfinance(ticker, period, interval)
            name, currency = _yf_meta(ticker)
            return PriceData(ticker, df, name, currency, is_demo=False)
        except Exception:
            # Stillschweigend in den Demo-Modus fallen (Sandbox/offline/Rate-Limit).
            pass

    sample = _load_sample_csv(ticker)
    notice = (
        "Live-Kursdaten waren nicht erreichbar (z.B. kein Internet in dieser "
        "Umgebung). Es werden synthetische Demo-Daten angezeigt — nur zur "
        "Veranschaulichung, keine echten Kurse."
    )
    if sample is not None:
        return PriceData(
            ticker, sample, name=f"{ticker} (Demo-CSV)", currency=None,
            is_demo=True, notice=notice,
        )

    df = generate_demo_df(ticker, n=period_to_days(period))
    return PriceData(
        ticker, df, name=f"{ticker} (Demo)", currency=None,
        is_demo=True, notice=notice,
    )
