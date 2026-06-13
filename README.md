# 📈 Aktien-Finder

Eine Web-App, in die man einen Aktien-Ticker eingibt und eine automatisierte
Einschätzung erhält:

- Befindet sich die Aktie aktuell in einem **Akkumulationsfenster**?
- Wo liegen mögliche **Einstiegs- und Verkaufszonen**?

Die Analyse kombiniert eine **heuristische Elliott-Wellen-Auszählung** mit
klassischen **Unterstützungs-/Widerstandslinien** und **Fibonacci-Retracements**.

> ⚠️ **Keine Anlageberatung.** Die Auswertung ist automatisiert, heuristisch und
> kann fehlerhaft sein. Sie ersetzt keine eigene Recherche. Aktien-Investitionen
> sind mit Verlustrisiken verbunden.

---

## Funktionsweise

| Baustein | Datei | Idee |
|----------|-------|------|
| Swing-/Pivot-Erkennung | `analysis/pivots.py` | ZigZag filtert Rauschen, liefert alternierende Hoch-/Tiefpunkte (Fundament für alles Weitere) |
| Support/Resistance | `analysis/support_resistance.py` | Pivot-Preise werden zu Levels geclustert; Stärke = Berührungen + Aktualität |
| Fibonacci | `analysis/fibonacci.py` | Retracements/Extensions des jüngsten Swings; „Golden Pocket" (0,5–0,618) als Einstiegszone |
| Elliott-Wellen | `analysis/elliott.py` | Sucht regelkonformen 5-Wellen-Impuls, prüft die 3 harten Regeln, vergibt Konfidenz |
| Akkumulation | `analysis/accumulation.py` | Erkennt enge Seitwärts-Range bei gedämpfter Volatilität (Wyckoff-inspiriert) |
| Zonen-Synthese | `analysis/zones.py` | Kombiniert obige Signale zu konkreten Einstiegs-/Verkaufsbändern mit Begründung |

Die Kursdaten kommen über **yfinance** (Yahoo Finance, kein API-Key nötig).
Unterstützt werden US-Ticker (`AAPL`, `MSFT`) und deutsche Ticker (`SAP.DE`,
`BMW.DE`).

---

## Schnellstart

Voraussetzung: Python 3.10+.

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate   # optional, empfohlen
pip install -r requirements.txt

uvicorn app.main:app --reload --port 8000
```

Dann **http://localhost:8000** im Browser öffnen, einen Ticker eingeben und auf
„Analysieren" klicken.

---

## Demo-/Offline-Modus

Ist kein Internet verfügbar (z.B. in einer abgeschotteten Umgebung) oder
schlägt der Yahoo-Abruf fehl, fällt die App automatisch auf **synthetische
Demo-Daten** zurück und kennzeichnet das deutlich in der Oberfläche.

- Den Live-Abruf kann man per Umgebungsvariable erzwingen/abschalten:
  `AKTIENFINDER_ALLOW_NETWORK=0` → nie ins Netz (immer Demo/CSV).
- Eigene echte CSV-Exporte lassen sich in `sample_data/` ablegen — Format siehe
  `sample_data/README.md`.

> Hinweis: In manchen Sandbox-/CI-Umgebungen ist ausgehendes Internet gesperrt.
> Dort liefert die App Demo-Daten. Für echte Kurse die App lokal ausführen.

---

## API

| Endpoint | Beschreibung |
|----------|--------------|
| `GET /` | Web-Oberfläche |
| `GET /api/analyze?ticker=AAPL&period=1y&interval=1d` | Vollständiges Analyse-JSON |
| `GET /api/health` | Status / ob Netzwerk aktiviert ist |

Erlaubte `period`: `1mo, 3mo, 6mo, 1y, 2y, 5y` · `interval`: `1d, 1wk`.

---

## Tests

```bash
cd backend
AKTIENFINDER_ALLOW_NETWORK=0 python3 -m pytest -q
```

Die Tests laufen vollständig offline (Demo-Daten) und decken Pivots, S/R,
Fibonacci, Elliott-Regeln, Akkumulationserkennung und die API ab.

---

## Projektstruktur

```
Aktien-finder/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI: API + Auslieferung des Frontends
│   │   ├── data.py            # yfinance-Abruf + Demo-/CSV-Fallback
│   │   ├── models.py          # Pydantic-Schemas der API-Antwort
│   │   └── analysis/          # Analyse-Bausteine (s. Tabelle oben) + engine.py
│   ├── tests/                 # pytest-Suite (offline)
│   └── requirements.txt
├── frontend/                  # index.html, app.js, styles.css (Lightweight Charts)
├── sample_data/               # Offline-/Beispiel-CSV (synthetisch) + Format-Doku
├── CLAUDE.md                  # Leitfaden für KI-Assistenten
└── README.md
```
