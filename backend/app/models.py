"""Pydantic-Schemas für die API-Antworten des Aktien-Finders.

Alle nach außen sichtbaren Datenstrukturen der Analyse-Engine sind hier
definiert, damit FastAPI sie automatisch validieren und als JSON serialisieren
kann.
"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class Candle(BaseModel):
    """Ein einzelner OHLCV-Datenpunkt (eine Kerze)."""

    time: str = Field(..., description="Datum im Format YYYY-MM-DD")
    open: float
    high: float
    low: float
    close: float
    volume: float


class Pivot(BaseModel):
    """Ein erkannter Swing-Punkt (lokales Hoch oder Tief)."""

    time: str
    price: float
    kind: Literal["high", "low"]
    index: int = Field(..., description="Position im Kurs-Array")


class Level(BaseModel):
    """Eine horizontale Unterstützungs- oder Widerstandslinie."""

    price: float
    kind: Literal["support", "resistance"]
    touches: int = Field(..., description="Anzahl der Berührungen durch den Kurs")
    strength: float = Field(..., ge=0, le=1, description="Normierte Stärke 0..1")


class FibLevel(BaseModel):
    """Ein einzelnes Fibonacci-Retracement- oder Extension-Level."""

    ratio: float
    price: float
    label: str


class WaveLabel(BaseModel):
    """Ein einzelnes Elliott-Wellen-Label an einem Pivot."""

    time: str
    price: float
    label: str = Field(..., description="z.B. '1', '2', '3', '4', '5', 'A', 'B', 'C'")
    degree: Literal["impulse", "correction"]


class ElliottAnalysis(BaseModel):
    """Ergebnis der heuristischen Elliott-Wellen-Auswertung."""

    waves: list[WaveLabel] = Field(default_factory=list)
    current_wave: Optional[str] = Field(
        None, description="Vermutete aktuelle Wellenposition"
    )
    pattern: Optional[str] = Field(
        None, description="Erkanntes Muster, z.B. 'Impuls (1-5)' oder 'Korrektur (A-C)'"
    )
    confidence: float = Field(0.0, ge=0, le=1)
    rule_violations: list[str] = Field(default_factory=list)
    description: str = ""


class Zone(BaseModel):
    """Eine Einstiegs- oder Verkaufszone als Preisband."""

    kind: Literal["entry", "exit"]
    low: float
    high: float
    rationale: str = Field(..., description="Begründung in deutscher Sprache")
    confidence: float = Field(0.0, ge=0, le=1)


class AccumulationStatus(BaseModel):
    """Ergebnis der Akkumulationsfenster-Erkennung."""

    in_accumulation: bool
    range_low: Optional[float] = None
    range_high: Optional[float] = None
    since: Optional[str] = Field(None, description="Beginn der Range (Datum)")
    description: str = ""


class AnalysisResult(BaseModel):
    """Vollständiges Analyse-Ergebnis für einen Ticker."""

    ticker: str
    name: Optional[str] = None
    currency: Optional[str] = None
    period: str
    interval: str
    last_price: float
    is_demo: bool = Field(
        False, description="True, wenn synthetische Demo-Daten verwendet wurden"
    )
    data_notice: Optional[str] = None

    candles: list[Candle]
    pivots: list[Pivot]
    levels: list[Level]
    fib_levels: list[FibLevel]
    elliott: ElliottAnalysis
    accumulation: AccumulationStatus
    zones: list[Zone]

    summary: str = Field(..., description="Zusammenfassung in deutscher Sprache")
    disclaimer: str
