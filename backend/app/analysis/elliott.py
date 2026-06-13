"""Heuristische Elliott-Wellen-Analyse.

WICHTIG: Eine automatisierte Elliott-Wellen-Auszählung ist grundsätzlich
heuristisch und subjektiv — es gibt keinen Algorithmus, der "die" eine korrekte
Zählung liefert. Dieses Modul sucht in der Folge der Swing-Punkte nach einer
plausiblen 5-Wellen-Impulsstruktur und prüft die drei harten Elliott-Regeln:

  1. Welle 2 läuft nie über 100 % von Welle 1 zurück.
  2. Welle 3 ist nie die kürzeste der Wellen 1, 3 und 5.
  3. Welle 4 dringt nicht in das Kursgebiet von Welle 1 ein (kein Overlap).

Aus der Regelkonformität und der Sauberkeit des Musters wird ein
Konfidenz-Score abgeleitet. Anschließend wird die vermutete aktuelle
Wellenposition bestimmt.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal, Optional

from .pivots import SwingPoint


@dataclass
class LabeledWave:
    index: int
    price: float
    label: str
    degree: Literal["impulse", "correction"]


@dataclass
class ElliottResult:
    waves: list[LabeledWave] = field(default_factory=list)
    current_wave: Optional[str] = None
    pattern: Optional[str] = None
    confidence: float = 0.0
    rule_violations: list[str] = field(default_factory=list)
    description: str = ""


def _check_impulse(points: list[SwingPoint], direction: int) -> tuple[list[str], float]:
    """Prüft 6 Pivots (P0..P5) auf eine Impulsstruktur.

    Args:
        points: genau 6 SwingPoints, beginnend am Startpunkt von Welle 1.
        direction: +1 für Aufwärts-Impuls, -1 für Abwärts-Impuls.

    Returns:
        (Liste der Regelverstöße, Qualitäts-Score 0..1).
    """
    p0, p1, p2, p3, p4, p5 = [p.price for p in points]
    violations: list[str] = []

    if direction == 1:
        # Erwartete Reihenfolge der Kinds: low, high, low, high, low, high
        len1, len3, len5 = p1 - p0, p3 - p2, p5 - p4
        # Regel 1: Welle 2 nicht unter Start von Welle 1.
        if p2 <= p0:
            violations.append("Welle 2 läuft über 100 % von Welle 1 zurück.")
        # Regel 3: Welle 4 überlappt nicht das Hoch von Welle 1.
        if p4 <= p1:
            violations.append("Welle 4 überlappt das Kursgebiet von Welle 1.")
    else:
        len1, len3, len5 = p0 - p1, p2 - p3, p4 - p5
        if p2 >= p0:
            violations.append("Welle 2 läuft über 100 % von Welle 1 zurück.")
        if p4 >= p1:
            violations.append("Welle 4 überlappt das Kursgebiet von Welle 1.")

    # Regel 2: Welle 3 nie die kürzeste.
    if len3 < len1 and len3 < len5:
        violations.append("Welle 3 ist die kürzeste Welle (unzulässig).")

    # Qualitäts-Score: belohnt eine ausgeprägte Welle 3 und saubere Proportionen.
    score = 1.0
    score -= 0.34 * len(violations)
    lengths = [abs(len1), abs(len3), abs(len5)]
    if max(lengths) > 0:
        # Welle 3 als längste/zweitlängste ist idealtypisch.
        if abs(len3) >= max(lengths) * 0.9:
            score += 0.1
    score = max(0.0, min(1.0, score))
    return violations, score


def _label_impulse(points: list[SwingPoint], direction: int) -> list[LabeledWave]:
    labels = ["0", "1", "2", "3", "4", "5"]
    return [
        LabeledWave(p.index, p.price, lab, "impulse")
        for p, lab in zip(points, labels)
    ]


def analyze_elliott(pivots: list[SwingPoint]) -> ElliottResult:
    """Sucht das beste 5-Wellen-Muster in den jüngsten Pivots."""
    if len(pivots) < 4:
        return ElliottResult(
            description=(
                "Zu wenige Swing-Punkte für eine belastbare Wellenauszählung. "
                "Längeren Zeitraum wählen oder volatileren Wert prüfen."
            )
        )

    best: Optional[tuple[float, list[SwingPoint], int, list[str]]] = None

    # Über die letzten Fenster aus 6 aufeinanderfolgenden Pivots iterieren.
    start_min = max(0, len(pivots) - 12)
    for s in range(start_min, len(pivots) - 5):
        window = pivots[s:s + 6]
        if len(window) < 6:
            continue
        # Richtung aus dem ersten Bein ableiten.
        direction = 1 if window[0].kind == "low" else -1
        # Kinds müssen alternieren und korrekt starten.
        expected = ["low", "high", "low", "high", "low", "high"] if direction == 1 \
            else ["high", "low", "high", "low", "high", "low"]
        if [p.kind for p in window] != expected:
            continue
        violations, score = _check_impulse(window, direction)
        if best is None or score > best[0]:
            best = (score, window, direction, violations)

    if best is None:
        # Kein vollständiges 5-Wellen-Muster — als laufende Teststruktur behandeln.
        return _partial_result(pivots)

    score, window, direction, violations = best
    waves = _label_impulse(window, direction)
    confidence = round(score, 3)

    # Aktuelle Wellenposition: liegt der jüngste Pivot am Ende des Musters?
    last_pivot = pivots[-1]
    direction_word = "Aufwärts" if direction == 1 else "Abwärts"
    if window[-1].index == last_pivot.index:
        current = "Ende Welle 5 — Korrektur (A-B-C) wahrscheinlich"
        pattern = f"{direction_word}-Impuls (1-5) abgeschlossen"
    else:
        # Nach dem Muster folgten weitere Pivots → laufende Korrektur.
        trailing = len(pivots) - 1 - _index_in_pivots(pivots, window[-1])
        corr_labels = ["A", "B", "C"]
        current = (
            f"Korrektur nach Impuls, vermutlich Welle "
            f"{corr_labels[min(trailing, 3) - 1]}"
        )
        pattern = f"{direction_word}-Impuls (1-5) + laufende Korrektur"
        waves += _label_correction(pivots, window[-1])

    desc = _build_description(direction_word, confidence, violations)
    return ElliottResult(
        waves=waves,
        current_wave=current,
        pattern=pattern,
        confidence=confidence,
        rule_violations=violations,
        description=desc,
    )


def _index_in_pivots(pivots: list[SwingPoint], target: SwingPoint) -> int:
    for i, p in enumerate(pivots):
        if p.index == target.index:
            return i
    return len(pivots) - 1


def _label_correction(pivots: list[SwingPoint], after: SwingPoint) -> list[LabeledWave]:
    """Labelt bis zu drei Pivots nach dem Impuls als A/B/C."""
    start = _index_in_pivots(pivots, after) + 1
    corr = pivots[start:start + 3]
    labels = ["A", "B", "C"]
    return [
        LabeledWave(p.index, p.price, lab, "correction")
        for p, lab in zip(corr, labels)
    ]


def _partial_result(pivots: list[SwingPoint]) -> ElliottResult:
    """Fallback, wenn kein vollständiger 5-Wellen-Impuls erkennbar ist."""
    last = pivots[-1]
    trend = "Aufwärts" if last.kind == "high" else "Abwärts"
    # Grobe Einordnung der Teilstruktur anhand der letzten Beine.
    n = min(len(pivots), 4)
    current = f"Teilstruktur erkennbar ({n} Swings), Wellen-Zählung noch unklar"
    return ElliottResult(
        waves=[
            LabeledWave(p.index, p.price, "?", "impulse")
            for p in pivots[-n:]
        ],
        current_wave=current,
        pattern=f"unvollständiges {trend}-Muster",
        confidence=0.25,
        description=(
            "Es ließ sich kein regelkonformer 5-Wellen-Impuls eindeutig "
            "identifizieren. Die Einschätzung ist entsprechend unsicher."
        ),
    )


def _build_description(direction_word: str, confidence: float, violations: list[str]) -> str:
    parts = [
        f"Es wurde ein {direction_word.lower()}gerichteter 5-Wellen-Impuls als "
        f"wahrscheinlichste Struktur identifiziert (Konfidenz {confidence:.0%})."
    ]
    if violations:
        parts.append(
            "Hinweis: Es liegen Regelverstöße vor (" + "; ".join(violations) +
            "), die Zählung ist daher mit Vorsicht zu genießen."
        )
    else:
        parts.append("Alle drei harten Elliott-Regeln sind erfüllt.")
    parts.append(
        "Automatische Wellenauszählungen sind heuristisch und ersetzen keine "
        "eigene Analyse."
    )
    return " ".join(parts)
