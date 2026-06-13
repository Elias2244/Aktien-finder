"""Swing-/Pivot-Erkennung mittels ZigZag-Verfahren.

Pivots (signifikante lokale Hochs und Tiefs) bilden das Fundament für nahezu
alle weiteren Analysen: Support/Resistance, Fibonacci und Elliott-Wellen bauen
auf der hier erzeugten Folge alternierender Swing-Punkte auf.

Das ZigZag-Verfahren filtert kleine Schwankungen heraus und behält nur
Bewegungen, die eine Mindestamplitude (``pct``) überschreiten. Dadurch
entsteht eine saubere, alternierende Folge Hoch/Tief.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import numpy as np


@dataclass
class SwingPoint:
    index: int
    price: float
    kind: Literal["high", "low"]


def zigzag(
    highs: np.ndarray,
    lows: np.ndarray,
    pct: float = 0.05,
) -> list[SwingPoint]:
    """Berechnet ZigZag-Swing-Punkte.

    Args:
        highs: Array der Tageshochs.
        lows: Array der Tagestiefs.
        pct: Mindest-Umkehramplitude als Anteil (0.05 = 5 %).

    Returns:
        Alternierende Liste von SwingPoints (Hoch/Tief) in zeitlicher Reihenfolge.
    """
    n = len(highs)
    if n == 0:
        return []
    if n < 3:
        return [SwingPoint(0, float(highs[0]), "high")]

    pivots: list[SwingPoint] = []

    # Startrichtung anhand der ersten signifikanten Bewegung bestimmen.
    # Wir starten neutral und lassen den ersten Extrempunkt die Richtung setzen.
    last_pivot_idx = 0
    last_pivot_high = float(highs[0])
    last_pivot_low = float(lows[0])
    # direction: +1 = wir suchen ein Hoch (Aufwärtsbein), -1 = wir suchen ein Tief
    direction = 0
    # Kandidaten für das aktuelle Extrem
    cand_high_idx, cand_high = 0, float(highs[0])
    cand_low_idx, cand_low = 0, float(lows[0])

    for i in range(1, n):
        h = float(highs[i])
        lo = float(lows[i])

        if direction >= 0 and h > cand_high:
            cand_high, cand_high_idx = h, i
        if direction <= 0 and lo < cand_low:
            cand_low, cand_low_idx = lo, i

        if direction == 0:
            # Richtung noch unbestimmt: erste Bewegung > pct legt sie fest.
            up_move = (cand_high - last_pivot_low) / last_pivot_low if last_pivot_low else 0
            down_move = (last_pivot_high - cand_low) / last_pivot_high if last_pivot_high else 0
            if up_move >= pct and up_move >= down_move:
                direction = 1
                pivots.append(SwingPoint(last_pivot_idx, last_pivot_low, "low"))
            elif down_move >= pct:
                direction = -1
                pivots.append(SwingPoint(last_pivot_idx, last_pivot_high, "high"))
            continue

        if direction == 1:
            # Aufwärtsbein: auf Umkehr nach unten prüfen.
            if (cand_high - lo) / cand_high >= pct and i > cand_high_idx:
                pivots.append(SwingPoint(cand_high_idx, cand_high, "high"))
                direction = -1
                cand_low, cand_low_idx = lo, i
                last_pivot_high = cand_high
        elif direction == -1:
            # Abwärtsbein: auf Umkehr nach oben prüfen.
            if (h - cand_low) / cand_low >= pct and i > cand_low_idx:
                pivots.append(SwingPoint(cand_low_idx, cand_low, "low"))
                direction = 1
                cand_high, cand_high_idx = h, i
                last_pivot_low = cand_low

    # Letztes laufendes Extrem als finalen Pivot anhängen.
    if direction == 1:
        pivots.append(SwingPoint(cand_high_idx, cand_high, "high"))
    elif direction == -1:
        pivots.append(SwingPoint(cand_low_idx, cand_low, "low"))

    return _dedupe_alternating(pivots)


def _dedupe_alternating(pivots: list[SwingPoint]) -> list[SwingPoint]:
    """Stellt sicher, dass sich Hoch/Tief strikt abwechseln.

    Bei zwei gleichartigen aufeinanderfolgenden Pivots wird der jeweils
    extremere behalten.
    """
    if not pivots:
        return []
    out: list[SwingPoint] = [pivots[0]]
    for p in pivots[1:]:
        if p.kind == out[-1].kind:
            if p.kind == "high" and p.price >= out[-1].price:
                out[-1] = p
            elif p.kind == "low" and p.price <= out[-1].price:
                out[-1] = p
        else:
            if p.index != out[-1].index:
                out.append(p)
    return out


def adaptive_zigzag(highs: np.ndarray, lows: np.ndarray) -> list[SwingPoint]:
    """Wählt eine Umkehramplitude passend zur Volatilität der Reihe.

    Sehr ruhige Werte brauchen eine kleinere Schwelle, volatile eine größere,
    damit jeweils sinnvoll viele Swings entstehen.
    """
    closes = (highs + lows) / 2.0
    if len(closes) < 2:
        return zigzag(highs, lows, pct=0.05)
    rets = np.diff(np.log(closes))
    vol = float(np.std(rets)) if len(rets) else 0.02
    # Schwelle skaliert mit Volatilität, begrenzt auf einen sinnvollen Bereich.
    pct = float(np.clip(vol * 6.0, 0.03, 0.12))

    pivots = zigzag(highs, lows, pct=pct)
    # Falls zu wenige Swings entstehen, Schwelle schrittweise senken.
    attempts = 0
    while len(pivots) < 5 and pct > 0.02 and attempts < 4:
        pct *= 0.7
        pivots = zigzag(highs, lows, pct=pct)
        attempts += 1
    return pivots
