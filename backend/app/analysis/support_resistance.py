"""Erkennung horizontaler Unterstützungs- und Widerstandslinien.

Aus den Swing-Punkten (Pivots) werden Preis-Cluster gebildet: Liegen mehrere
Pivots preislich nah beieinander, deutet das auf ein bedeutsames Level hin.
Die Stärke eines Levels ergibt sich aus der Anzahl der Berührungen und der
Aktualität (jüngere Berührungen wiegen schwerer).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .pivots import SwingPoint


@dataclass
class SRLevel:
    price: float
    touches: int
    strength: float  # 0..1
    kind: str        # "support" oder "resistance" relativ zum aktuellen Kurs


def _cluster_prices(
    prices: list[float],
    weights: list[float],
    tolerance: float,
) -> list[tuple[float, float, int]]:
    """Gruppiert Preise zu Clustern innerhalb eines Toleranzbandes.

    Returns:
        Liste von (gewichteter_mittlerer_Preis, Summe_Gewichte, Anzahl).
    """
    if not prices:
        return []
    order = np.argsort(prices)
    sorted_prices = np.array(prices)[order]
    sorted_weights = np.array(weights)[order]

    clusters: list[list[float]] = []  # je Cluster: [preis_summe_gewichtet, gewicht, count, ref]
    for p, w in zip(sorted_prices, sorted_weights):
        if clusters and abs(p - clusters[-1][3]) <= tolerance * clusters[-1][3]:
            c = clusters[-1]
            c[0] += p * w
            c[1] += w
            c[2] += 1
            c[3] = c[0] / c[1]  # laufender gewichteter Mittelwert als Referenz
        else:
            clusters.append([p * w, w, 1, p])

    return [(c[0] / c[1], c[1], int(c[2])) for c in clusters]


def detect_levels(
    pivots: list[SwingPoint],
    last_price: float,
    n_bars: int,
    tolerance: float = 0.02,
    max_levels: int = 8,
) -> list[SRLevel]:
    """Ermittelt die wichtigsten S/R-Level aus den Pivots.

    Args:
        pivots: Swing-Punkte aus dem ZigZag.
        last_price: aktueller (letzter) Kurs zur Einordnung support/resistance.
        n_bars: Gesamtzahl der Kerzen (für Aktualitätsgewichtung).
        tolerance: relatives Toleranzband für Clustering (0.02 = 2 %).
        max_levels: maximale Anzahl zurückgegebener Level.
    """
    if not pivots:
        return []

    prices = [p.price for p in pivots]
    # Aktualitätsgewicht: jüngere Pivots (höherer Index) wiegen mehr.
    weights = [0.5 + 0.5 * (p.index / max(n_bars - 1, 1)) for p in pivots]

    clusters = _cluster_prices(prices, weights, tolerance)
    if not clusters:
        return []

    max_weight = max(c[1] for c in clusters)
    levels: list[SRLevel] = []
    for price, weight, count in clusters:
        strength = float(np.clip(weight / max_weight, 0, 1)) if max_weight else 0.0
        kind = "support" if price <= last_price else "resistance"
        levels.append(SRLevel(round(price, 2), count, round(strength, 3), kind))

    # Nach Stärke sortieren und auf max_levels kürzen.
    levels.sort(key=lambda lvl: lvl.strength, reverse=True)
    return levels[:max_levels]


def nearest_support(levels: list[SRLevel], price: float) -> SRLevel | None:
    candidates = [lvl for lvl in levels if lvl.price < price]
    return max(candidates, key=lambda lvl: lvl.price) if candidates else None


def nearest_resistance(levels: list[SRLevel], price: float) -> SRLevel | None:
    candidates = [lvl for lvl in levels if lvl.price > price]
    return min(candidates, key=lambda lvl: lvl.price) if candidates else None
