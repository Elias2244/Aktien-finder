# CLAUDE.md

Leitfaden für KI-Assistenten (Claude Code u.a.), die an diesem Repository
arbeiten. Kurz halten, an den realen Code anpassen, wenn er sich ändert.

## Projekt in einem Satz

**Aktien-Finder** ist eine Web-App (Python FastAPI Backend + statisches
HTML/JS-Frontend), die für einen eingegebenen Aktien-Ticker erkennt, ob sich der
Wert in einem **Akkumulationsfenster** befindet, und **Einstiegs-/Verkaufszonen**
ableitet — auf Basis von **Elliott-Wellen**, **Support/Resistance** und
**Fibonacci**.

## Architektur & Datenfluss

```
Ticker ─▶ data.get_price_data()           (yfinance, sonst Demo/CSV-Fallback)
       ─▶ analysis.engine.run_analysis()
              ├─ pivots.adaptive_zigzag()        # Swing-Punkte (Fundament)
              ├─ support_resistance.detect_levels()
              ├─ fibonacci.fib_levels()
              ├─ elliott.analyze_elliott()
              ├─ accumulation.detect_accumulation()
              └─ zones.build_zones()
       ─▶ models.AnalysisResult (Pydantic) ─▶ JSON ─▶ frontend/app.js (Chart)
```

Die **Pivot-/Swing-Erkennung ist das Fundament**: S/R, Fibonacci und Elliott
bauen alle auf der von `adaptive_zigzag()` erzeugten Folge alternierender
Hoch-/Tiefpunkte auf. Wer die Swing-Logik ändert, beeinflusst alles Nachgelagerte.

## Verzeichnisse

| Pfad | Inhalt |
|------|--------|
| `backend/app/main.py` | FastAPI-App, Endpoints (`/api/analyze`, `/api/health`), Auslieferung des Frontends |
| `backend/app/data.py` | Kursdaten: yfinance-Abruf, Cache-frei, robuster Fallback auf CSV bzw. synthetische Demo-Daten |
| `backend/app/models.py` | **Single source of truth** für das API-Schema (Pydantic). Bei Feldänderungen hier + `engine.py` + `frontend/app.js` synchron halten |
| `backend/app/analysis/` | Reine, unabhängig testbare Analyse-Bausteine + `engine.py` (Orchestrierung) |
| `backend/tests/` | pytest-Suite, läuft vollständig **offline** |
| `frontend/` | `index.html`, `app.js`, `styles.css` — vanilla JS, TradingView Lightweight Charts via CDN |
| `sample_data/` | Offline-/Beispiel-CSV (synthetisch) + Format-Doku |

## Entwicklungs-Workflow

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000          # App: http://localhost:8000
AKTIENFINDER_ALLOW_NETWORK=0 python3 -m pytest -q  # Tests (offline)
```

- **Tests immer mit `AKTIENFINDER_ALLOW_NETWORK=0` laufen lassen**, damit sie
  deterministisch und ohne Internet funktionieren.
- Neue Analyse-Logik gehört als **eigenes Modul nach `analysis/`** mit
  zugehörigem Test in `tests/`. Module sollen reine Funktionen über
  numpy/pandas-Strukturen sein (keine FastAPI-Abhängigkeit), damit sie isoliert
  testbar bleiben. `engine.py` übersetzt deren Dataclass-Ergebnisse in die
  Pydantic-Modelle.

## Konventionen

- **Sprache:** Code-Bezeichner Englisch, aber alle **nutzersichtbaren Texte
  (Zusammenfassungen, Begründungen, UI) auf Deutsch** — das Projekt richtet sich
  an deutschsprachige Nutzer („Aktien-Finder").
- **Disclaimer ist Pflicht:** Jede Analyse trägt den „keine Anlageberatung"-Hinweis
  (`engine.DISCLAIMER`). Nicht entfernen oder verstecken.
- **Ehrlichkeit über Grenzen:** Elliott-Wellen-Auszählung ist heuristisch.
  Konfidenz-Score und Regelverstöße immer mitführen; nichts als sicher darstellen.
- **Niemals 500 an den Client:** Datenfehler in `data.py` führen zu Demo-Fallback;
  in `main.py` werden Ausnahmen zu sauberen HTTP-Fehlern gemappt.
- **Demo-Daten sind deterministisch** (Seed pro Ticker in `data._seed_for`),
  damit Tests und Vorführungen reproduzierbar sind.

## Wichtige Fallstricke

- **yfinance/Yahoo ist in Sandbox-/CI-Umgebungen oft gesperrt** (ausgehendes Netz
  blockiert). Dann liefert die App synthetische Demo-Daten und setzt
  `is_demo=true` + `data_notice`. Für echte Kurse lokal ausführen.
- **yfinance liefert bei Einzel-Tickern teils MultiIndex-Spalten** — `data.py`
  normalisiert das bereits; beim Umbau dort beachten.
- **Schema-Änderungen** müssen an drei Stellen nachgezogen werden:
  `models.py` ↔ `analysis/engine.py` ↔ `frontend/app.js`.

## Git

- Feature-Branch: `claude/claude-md-docs-lid056`.
- **Keinen Pull Request** anlegen, außer der Nutzer bittet ausdrücklich darum.
