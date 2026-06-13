"""Synthese von Einstiegs- und Verkaufszonen.

Kombiniert die Signale aus Support/Resistance, Fibonacci, Akkumulation und
Elliott-Wellen zu konkreten Preisbändern mit Begründung:

  * Einstiegszone: nahe einer starken Unterstützung, in der Fib-"Golden Pocket"
    oder an der Unterkante einer Akkumulations-Range — zusätzlich gestützt, wenn
    die Wellen-Analyse das Ende einer Korrektur nahelegt.
  * Verkaufszone: nahe einem starken Widerstand, an einem Fib-Extension-Ziel
    oder am projizierten Ende von Welle 5.
"""

from __future__ import annotations

from dataclasses import dataclass

from .accumulation import AccumulationResult
from .elliott import ElliottResult
from .fibonacci import FibLevel, golden_pocket
from .pivots import SwingPoint
from .support_resistance import SRLevel, nearest_resistance, nearest_support


@dataclass
class TradeZone:
    kind: str  # "entry" oder "exit"
    low: float
    high: float
    rationale: str
    confidence: float


def _band(center: float, width_pct: float = 0.02) -> tuple[float, float]:
    return round(center * (1 - width_pct), 2), round(center * (1 + width_pct), 2)


def build_zones(
    last_price: float,
    levels: list[SRLevel],
    fibs: list[FibLevel],
    pivots: list[SwingPoint],
    accumulation: AccumulationResult,
    elliott: ElliottResult,
) -> list[TradeZone]:
    zones: list[TradeZone] = []

    # ---- Einstiegszone -----------------------------------------------------
    entry_candidates: list[tuple[float, float, str, float]] = []  # low, high, grund, conf

    support = nearest_support(levels, last_price)
    if support is not None:
        lo, hi = _band(support.price)
        entry_candidates.append(
            (lo, hi, f"Starke Unterstützung bei {support.price:.2f} "
                     f"({support.touches} Berührungen).", support.strength)
        )

    gp = golden_pocket(pivots)
    if gp is not None:
        lo, hi = gp
        # Nur sinnvoll, wenn die Golden Pocket unter dem aktuellen Kurs liegt.
        if hi <= last_price * 1.02:
            entry_candidates.append(
                (lo, hi, "Fibonacci 'Golden Pocket' (0,5–0,618-Retracement) als "
                         "bevorzugter Pullback-Bereich.", 0.6)
            )

    if accumulation.in_accumulation and accumulation.range_low is not None:
        lo, hi = _band(accumulation.range_low, 0.015)
        entry_candidates.append(
            (lo, hi, f"Unterkante der Akkumulations-Range bei "
                     f"{accumulation.range_low:.2f}.", 0.65)
        )

    # Elliott-Bonus: Ende einer Korrektur begünstigt Einstieg.
    elliott_entry_bonus = 0.0
    if elliott.current_wave and (
        "Korrektur" in elliott.current_wave or "Welle 2" in (elliott.current_wave or "")
        or "Welle 4" in (elliott.current_wave or "")
    ):
        elliott_entry_bonus = 0.15

    if entry_candidates:
        # Beste Einstiegszone = höchste Konfidenz; zu enge Bänder zusammenführen.
        entry_candidates.sort(key=lambda c: c[3], reverse=True)
        lo, hi, grund, conf = entry_candidates[0]
        extra = [c[2] for c in entry_candidates[1:] if abs(c[0] - lo) / lo < 0.05]
        rationale = grund
        if extra:
            rationale += " Zusätzlich gestützt durch: " + " ".join(extra)
        if elliott_entry_bonus:
            rationale += (" Die Wellen-Analyse legt das Ende einer Korrektur nahe, "
                          "was einen Einstieg begünstigt.")
        zones.append(
            TradeZone("entry", lo, hi, rationale,
                      round(min(1.0, conf + elliott_entry_bonus), 3))
        )

    # ---- Verkaufszone ------------------------------------------------------
    exit_candidates: list[tuple[float, float, str, float]] = []

    resistance = nearest_resistance(levels, last_price)
    if resistance is not None:
        lo, hi = _band(resistance.price)
        exit_candidates.append(
            (lo, hi, f"Starker Widerstand bei {resistance.price:.2f} "
                     f"({resistance.touches} Berührungen).", resistance.strength)
        )

    # Fib-Extension-Ziele oberhalb des Kurses.
    ext_above = [f for f in fibs if f.ratio >= 1.0 and f.price > last_price]
    if ext_above:
        target = min(ext_above, key=lambda f: f.price)
        lo, hi = _band(target.price)
        exit_candidates.append(
            (lo, hi, f"Fibonacci-Extension {target.ratio:.3f} als Kursziel bei "
                     f"{target.price:.2f}.", 0.55)
        )

    if accumulation.in_accumulation and accumulation.range_high is not None:
        lo, hi = _band(accumulation.range_high, 0.015)
        exit_candidates.append(
            (lo, hi, f"Oberkante der Akkumulations-Range bei "
                     f"{accumulation.range_high:.2f}.", 0.6)
        )

    if exit_candidates:
        exit_candidates.sort(key=lambda c: c[3], reverse=True)
        lo, hi, grund, conf = exit_candidates[0]
        extra = [c[2] for c in exit_candidates[1:] if abs(c[0] - lo) / lo < 0.05]
        rationale = grund
        if extra:
            rationale += " Zusätzlich: " + " ".join(extra)
        if elliott.current_wave and "Welle 5" in elliott.current_wave:
            rationale += (" Die Wellen-Analyse deutet auf das Ende von Welle 5 — "
                          "erhöhte Vorsicht / Gewinnmitnahme.")
        zones.append(TradeZone("exit", lo, hi, rationale, round(conf, 3)))

    return zones
