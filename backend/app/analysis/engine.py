"""Orchestriert alle Analyse-Bausteine zu einem AnalysisResult.

Reihenfolge: Daten -> Pivots -> (S/R, Fibonacci, Elliott, Akkumulation) -> Zonen
-> Zusammenfassung. Wandelt die internen Dataclasses in die Pydantic-Modelle für
die API-Antwort um.
"""

from __future__ import annotations

import numpy as np

from ..data import PriceData
from ..models import (
    AccumulationStatus,
    AnalysisResult,
    Candle,
    ElliottAnalysis,
    FibLevel as FibLevelModel,
    Level,
    Pivot,
    WaveLabel,
    Zone,
)
from .accumulation import detect_accumulation
from .elliott import analyze_elliott
from .fibonacci import fib_levels
from .pivots import adaptive_zigzag
from .support_resistance import detect_levels, nearest_resistance, nearest_support
from .zones import build_zones

DISCLAIMER = (
    "⚠️ Keine Anlageberatung. Diese Analyse beruht auf automatisierten, "
    "heuristischen Verfahren (u.a. einer vereinfachten Elliott-Wellen-Auszählung) "
    "und kann fehlerhaft sein. Sie ersetzt keine eigene Recherche. Investitionen "
    "in Aktien sind mit Verlustrisiken verbunden."
)


def run_analysis(price: PriceData, period: str, interval: str) -> AnalysisResult:
    df = price.df
    highs = df["high"].to_numpy(dtype=float)
    lows = df["low"].to_numpy(dtype=float)
    closes = df["close"].to_numpy(dtype=float)
    n = len(closes)
    last_price = float(closes[-1])

    # 1) Pivots
    swings = adaptive_zigzag(highs, lows)

    # 2) Support / Resistance
    sr = detect_levels(swings, last_price, n)

    # 3) Fibonacci
    fibs = fib_levels(swings)

    # 4) Elliott
    elliott = analyze_elliott(swings)

    # 5) Akkumulation
    accum = detect_accumulation(df)

    # 6) Zonen
    zones = build_zones(last_price, sr, fibs, swings, accum, elliott)

    # --- In API-Modelle übersetzen -----------------------------------------
    times = [t.strftime("%Y-%m-%d") for t in df.index]

    candles = [
        Candle(
            time=times[i],
            open=round(float(df["open"].iloc[i]), 2),
            high=round(float(df["high"].iloc[i]), 2),
            low=round(float(df["low"].iloc[i]), 2),
            close=round(float(df["close"].iloc[i]), 2),
            volume=float(df["volume"].iloc[i]),
        )
        for i in range(n)
    ]

    pivot_models = [
        Pivot(time=times[p.index], price=round(p.price, 2), kind=p.kind, index=p.index)
        for p in swings
    ]

    level_models = [
        Level(price=lvl.price, kind=lvl.kind, touches=lvl.touches, strength=lvl.strength)
        for lvl in sr
    ]

    fib_models = [
        FibLevelModel(ratio=f.ratio, price=f.price, label=f.label) for f in fibs
    ]

    wave_models = [
        WaveLabel(
            time=times[w.index] if 0 <= w.index < n else times[-1],
            price=round(w.price, 2),
            label=w.label,
            degree=w.degree,
        )
        for w in elliott.waves
    ]
    elliott_model = ElliottAnalysis(
        waves=wave_models,
        current_wave=elliott.current_wave,
        pattern=elliott.pattern,
        confidence=elliott.confidence,
        rule_violations=elliott.rule_violations,
        description=elliott.description,
    )

    accum_model = AccumulationStatus(
        in_accumulation=accum.in_accumulation,
        range_low=accum.range_low,
        range_high=accum.range_high,
        since=accum.since,
        description=accum.description,
    )

    zone_models = [
        Zone(kind=z.kind, low=z.low, high=z.high, rationale=z.rationale,
             confidence=z.confidence)
        for z in zones
    ]

    summary = _build_summary(
        price, last_price, accum, elliott, sr, zones,
    )

    return AnalysisResult(
        ticker=price.ticker,
        name=price.name,
        currency=price.currency,
        period=period,
        interval=interval,
        last_price=round(last_price, 2),
        is_demo=price.is_demo,
        data_notice=price.notice,
        candles=candles,
        pivots=pivot_models,
        levels=level_models,
        fib_levels=fib_models,
        elliott=elliott_model,
        accumulation=accum_model,
        zones=zone_models,
        summary=summary,
        disclaimer=DISCLAIMER,
    )


def _build_summary(price, last_price, accum, elliott, sr, zones) -> str:
    parts: list[str] = []
    cur = f" {price.currency}" if price.currency else ""
    parts.append(f"{price.ticker} notiert aktuell bei {last_price:.2f}{cur}.")

    if accum.in_accumulation:
        parts.append(
            f"Die Aktie befindet sich derzeit in einem Akkumulationsfenster "
            f"(Range {accum.range_low:.2f}–{accum.range_high:.2f})."
        )
    else:
        parts.append("Aktuell liegt kein klares Akkumulationsfenster vor.")

    if elliott.current_wave:
        parts.append(f"Elliott-Wellen: {elliott.current_wave} (Konfidenz "
                     f"{elliott.confidence:.0%}).")

    entry = next((z for z in zones if z.kind == "entry"), None)
    exit_ = next((z for z in zones if z.kind == "exit"), None)
    if entry:
        parts.append(f"Mögliche Einstiegszone: {entry.low:.2f}–{entry.high:.2f}.")
    if exit_:
        parts.append(f"Mögliche Verkaufszone: {exit_.low:.2f}–{exit_.high:.2f}.")

    return " ".join(parts)
