"""FastAPI-Anwendung des Aktien-Finders.

Stellt die Analyse-API bereit und liefert das statische Frontend aus.

Start (lokal):
    cd backend
    uvicorn app.main:app --reload --port 8000
Dann http://localhost:8000 im Browser öffnen.
"""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .analysis.engine import run_analysis
from .data import get_price_data
from .models import AnalysisResult

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"

# Netzwerk in der Build-Sandbox deaktivierbar; Standard: erlaubt (lokal).
ALLOW_NETWORK = os.environ.get("AKTIENFINDER_ALLOW_NETWORK", "1") != "0"

VALID_PERIODS = {"1mo", "3mo", "6mo", "1y", "2y", "5y"}
VALID_INTERVALS = {"1d", "1wk"}

app = FastAPI(
    title="Aktien-Finder",
    description=(
        "Analysiert Aktien auf Akkumulationsfenster sowie Einstiegs- und "
        "Verkaufszonen auf Basis von Elliott-Wellen und Support/Resistance."
    ),
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "network_enabled": ALLOW_NETWORK}


@app.get("/api/analyze", response_model=AnalysisResult)
def analyze(
    ticker: str = Query(..., min_length=1, max_length=20, description="z.B. AAPL oder SAP.DE"),
    period: str = Query("1y"),
    interval: str = Query("1d"),
) -> AnalysisResult:
    if period not in VALID_PERIODS:
        raise HTTPException(400, f"Ungültiger Zeitraum. Erlaubt: {sorted(VALID_PERIODS)}")
    if interval not in VALID_INTERVALS:
        raise HTTPException(400, f"Ungültiges Intervall. Erlaubt: {sorted(VALID_INTERVALS)}")

    try:
        price = get_price_data(ticker, period, interval, allow_network=ALLOW_NETWORK)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 — defensive: nie 500 an den Client
        raise HTTPException(502, f"Datenabruf fehlgeschlagen: {exc}") from exc

    return run_analysis(price, period, interval)


# --- Statisches Frontend ----------------------------------------------------
if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")

    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(str(FRONTEND_DIR / "index.html"))
