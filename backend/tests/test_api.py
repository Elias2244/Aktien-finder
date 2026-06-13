"""End-to-End-Test der API im Offline-/Demo-Modus.

Setzt die Netzwerk-Variable auf 0, sodass deterministische Demo-Daten genutzt
werden — der Test läuft damit auch ohne Internet zuverlässig.
"""

import os

os.environ["AKTIENFINDER_ALLOW_NETWORK"] = "0"

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["network_enabled"] is False


def test_analyze_returns_full_result_in_demo_mode():
    r = client.get("/api/analyze", params={"ticker": "DEMO", "period": "1y"})
    assert r.status_code == 200
    data = r.json()

    assert data["ticker"] == "DEMO"
    assert data["is_demo"] is True
    assert data["data_notice"]
    assert len(data["candles"]) > 100
    assert "disclaimer" in data and data["disclaimer"]
    # Kernfelder vorhanden
    for key in ["pivots", "levels", "fib_levels", "elliott", "accumulation", "zones", "summary"]:
        assert key in data
    # Konfidenz im gültigen Bereich
    assert 0.0 <= data["elliott"]["confidence"] <= 1.0


def test_invalid_period_rejected():
    r = client.get("/api/analyze", params={"ticker": "DEMO", "period": "99y"})
    assert r.status_code == 400


def test_deterministic_demo_data():
    a = client.get("/api/analyze", params={"ticker": "REPRO", "period": "1y"}).json()
    b = client.get("/api/analyze", params={"ticker": "REPRO", "period": "1y"}).json()
    assert a["last_price"] == b["last_price"]
    assert len(a["candles"]) == len(b["candles"])
