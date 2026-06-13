"""Fibonacci-Retracements und -Extensions.

Aus dem jüngsten signifikanten Swing (letztes markantes Tief→Hoch bzw.
Hoch→Tief) werden die klassischen Fibonacci-Levels berechnet. Die Zone
zwischen 0.5 und 0.618 ("Golden Pocket") gilt als bevorzugter Einstiegsbereich
innerhalb einer Korrektur.
"""

from __future__ import annotations

from dataclasses import dataclass

from .pivots import SwingPoint

RETRACEMENTS = [0.236, 0.382, 0.5, 0.618, 0.786]
EXTENSIONS = [1.272, 1.618, 2.0]


@dataclass
class FibLevel:
    ratio: float
    price: float
    label: str


def _last_significant_swing(pivots: list[SwingPoint]) -> tuple[SwingPoint, SwingPoint] | None:
    """Liefert die letzten beiden Pivots als Referenz-Swing."""
    if len(pivots) < 2:
        return None
    return pivots[-2], pivots[-1]


def fib_levels(pivots: list[SwingPoint]) -> list[FibLevel]:
    """Berechnet Retracement- und Extension-Levels für den jüngsten Swing.

    Bei einem Aufwärts-Swing (Tief→Hoch) liegen die Retracements unter dem Hoch
    (potenzielle Pullback-/Einstiegszonen), die Extensions darüber (Ziele).
    Bei einem Abwärts-Swing ist es spiegelbildlich.
    """
    swing = _last_significant_swing(pivots)
    if swing is None:
        return []
    a, b = swing
    start, end = a.price, b.price
    diff = end - start
    if diff == 0:
        return []

    levels: list[FibLevel] = []
    for r in RETRACEMENTS:
        price = end - diff * r
        levels.append(FibLevel(r, round(price, 2), f"Retracement {r:.3f}"))
    for r in EXTENSIONS:
        price = start + diff * r
        levels.append(FibLevel(r, round(price, 2), f"Extension {r:.3f}"))

    return levels


def golden_pocket(pivots: list[SwingPoint]) -> tuple[float, float] | None:
    """Liefert das Preisband der "Golden Pocket"-Zone (0.5–0.618 Retracement)."""
    swing = _last_significant_swing(pivots)
    if swing is None:
        return None
    a, b = swing
    diff = b.price - a.price
    if diff == 0:
        return None
    p50 = b.price - diff * 0.5
    p618 = b.price - diff * 0.618
    low, high = sorted((round(p50, 2), round(p618, 2)))
    return low, high
