"""Erkennung von Akkumulationsfenstern (Wyckoff-inspiriert).

Eine Akkumulationsphase zeigt sich typischerweise als längere Seitwärtsbewegung
in einer relativ engen horizontalen Kursspanne, oft nach einem vorausgegangenen
Abwärtstrend, mit gedämpfter Volatilität und tendenziell nachlassendem Volumen.

Vereinfachte, robuste Heuristik:
  * Rollende Volatilität (Std der Tagesrenditen) im jüngsten Fenster liegt unter
    einem Perzentil-Schwellenwert der gesamten Historie.
  * Der Kurs bewegt sich innerhalb eines engen Kanals (geringe relative Spanne).
  * Optional: Volumen im Fenster eher unterdurchschnittlich.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import numpy as np
import pandas as pd


@dataclass
class AccumulationResult:
    in_accumulation: bool
    range_low: Optional[float] = None
    range_high: Optional[float] = None
    since: Optional[str] = None
    description: str = ""


def detect_accumulation(
    df: pd.DataFrame,
    window: int = 30,
    range_threshold: float = 0.18,
) -> AccumulationResult:
    """Prüft, ob der Wert aktuell in einem Akkumulationsfenster ist.

    Args:
        df: OHLCV-DataFrame mit Spalten open/high/low/close/volume.
        window: Länge des betrachteten jüngsten Fensters (Handelstage).
        range_threshold: maximale relative Kursspanne (high-low)/mid im Fenster,
            damit es als enge Range gilt (0.18 = 18 %).
    """
    closes = df["close"].to_numpy(dtype=float)
    n = len(closes)
    if n < window + 10:
        return AccumulationResult(
            in_accumulation=False,
            description="Zu wenige Daten für eine Akkumulationsanalyse.",
        )

    recent = df.iloc[-window:]
    r_high = float(recent["high"].max())
    r_low = float(recent["low"].min())
    mid = (r_high + r_low) / 2.0
    rel_range = (r_high - r_low) / mid if mid else 1.0

    # Volatilität: jüngstes Fenster vs. Gesamthistorie.
    rets = np.diff(np.log(closes))
    recent_vol = float(np.std(rets[-window:]))
    hist_vol = float(np.std(rets))
    vol_ratio = recent_vol / hist_vol if hist_vol else 1.0

    # Trend davor: war es vorher abwärts gegangen? (typischer Akkumulationskontext)
    prior = closes[max(0, n - 2 * window):n - window]
    prior_decline = bool(len(prior) > 1 and prior[-1] < prior[0])

    # Volumen im Fenster relativ zum Durchschnitt.
    vol_mean_all = float(df["volume"].mean()) if "volume" in df else 0.0
    vol_mean_recent = float(recent["volume"].mean()) if "volume" in recent else 0.0
    low_volume = bool(vol_mean_all and vol_mean_recent < vol_mean_all)

    is_tight = rel_range <= range_threshold
    is_calm = vol_ratio <= 0.85

    in_accum = bool(is_tight and is_calm)

    parts = []
    if in_accum:
        parts.append(
            f"Der Kurs bewegt sich seit rund {window} Handelstagen in einer engen "
            f"Spanne ({r_low:.2f}–{r_high:.2f}, ca. {rel_range:.0%} Breite) bei "
            f"gedämpfter Volatilität — typisch für eine Akkumulationsphase."
        )
        if prior_decline:
            parts.append("Davor lag ein Abwärtstrend, was den Akkumulationskontext stützt.")
        if low_volume:
            parts.append("Das Volumen ist im Fenster unterdurchschnittlich.")
    else:
        reasons = []
        if not is_tight:
            reasons.append(f"die Kursspanne ist mit ca. {rel_range:.0%} zu weit")
        if not is_calm:
            reasons.append("die Volatilität ist nicht ausreichend gedämpft")
        parts.append(
            "Aktuell kein klares Akkumulationsfenster: " + "; ".join(reasons) + "."
        )

    since = recent.index[0].strftime("%Y-%m-%d") if in_accum else None
    return AccumulationResult(
        in_accumulation=in_accum,
        range_low=round(r_low, 2) if in_accum else None,
        range_high=round(r_high, 2) if in_accum else None,
        since=since,
        description=" ".join(parts),
    )
