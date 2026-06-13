# 📈 Aktien-Finder

Eine Website, auf der du ein Tickersymbol eingibst und automatisch eine technische
Einschätzung bekommst:

- **Befindet sich die Aktie aktuell in einem Akkumulationsfenster?** (Wyckoff-Logik)
- **Wo liegen Einstiegs-/Kaufzonen und Verkaufs-/Zielzonen?**
- Die Analyse basiert auf **Elliott-Wellen**, **Unterstützungs-/Widerstandszonen**
  und einer **Wyckoff-Akkumulations-Bewertung**.

> ⚠️ **Keine Anlageberatung.** Dieses Tool dient Informations- und Lernzwecken.
> Elliott-Wellen-Zählungen sind grundsätzlich subjektiv und niemals eindeutig.

![Aufbau](https://img.shields.io/badge/Node-%3E%3D18-green) ![License](https://img.shields.io/badge/license-MIT-blue)

---

## Schnellstart

```bash
npm install
npm start
```

Dann im Browser öffnen: **http://localhost:3000**

Ticker eingeben (z. B. `AAPL`, `MSFT`, `NVDA`, `TSLA`, `SAP.DE`) und „Analysieren" klicken.

> Standardport ist `3000`. Mit `PORT=8080 npm start` änderbar.

---

## Wie funktioniert die Analyse?

Die Engine läuft in vier Schritten (`src/lib/`):

| Schritt | Modul | Was passiert |
|--------|-------|--------------|
| **1. Swing-Erkennung** | `zigzag.js` | ZigZag-Filter mit ATR-adaptiver Schwelle extrahiert die signifikanten Hoch-/Tiefpunkte und blendet das Rauschen aus. |
| **2. Unterstützung/Widerstand** | `supportResistance.js` | Pivot-Preise werden zu Zonen geclustert und nach Anzahl der Berührungen + Aktualität gewichtet. |
| **3. Elliott-Wellen** | `elliott.js` | Sucht in den Pivots eine 5-Wellen-Impulsstruktur, prüft die **drei harten Elliott-Regeln** und projiziert Fibonacci-Ziele. Gibt eine ehrliche Konfidenz aus. |
| **4. Akkumulation** | `accumulation.js` | Wyckoff-Score (0–100) aus: vorheriger Abschwung, Seitwärtsverdichtung, austrocknendem Volumen, neutralem RSI und Position in der Spanne. |

`analyze.js` führt alles zu einem **Gesamturteil** mit Kauf-/Verkaufszonen und
Stop-Loss-Vorschlag zusammen.

### Die drei harten Elliott-Regeln (werden geprüft)
1. Welle 2 korrigiert Welle 1 nie zu 100 %.
2. Welle 3 ist nie die kürzeste der Impulswellen (1, 3, 5).
3. Welle 4 überlappt nie den Kursbereich von Welle 1.

---

## Datenquellen

Die App holt Tages-Kursdaten automatisch in dieser Reihenfolge:

1. **Yahoo Finance** (kostenlos, kein API-Key) – Primärquelle
2. **Stooq** (CSV, kostenlos) – Fallback
3. **Demo-Modus** – deterministische, simulierte Kursreihe, falls *kein*
   Internetzugang besteht (z. B. in abgeschotteten Umgebungen). In diesem Fall
   zeigt die Oberfläche einen deutlichen Hinweis an.

> Tickerformat: US-Aktien direkt (`AAPL`), deutsche/andere Börsen mit Yahoo-Suffix,
> z. B. `SAP.DE`, `BMW.DE`, `AIR.PA`.

---

## Projektstruktur

```
src/
  server.js              Express-Server + API (/api/analyze?symbol=…)
  lib/
    dataProvider.js      Kursdaten (Yahoo → Stooq → Demo)
    indicators.js        SMA, EMA, RSI, ATR, Stdev
    zigzag.js            Swing-/Pivoterkennung
    supportResistance.js Zonen-Clustering
    elliott.js           Elliott-Wellen-Zählung + Fibonacci-Ziele
    accumulation.js      Wyckoff-Akkumulations-Score
    analyze.js           Orchestrierung + Gesamturteil
    analyze.test.js      Rauchtest der Pipeline
public/
  index.html, styles.css, app.js   Frontend mit Candlestick-Chart
```

---

## Tests

```bash
npm test
```

Führt einen Rauchtest der kompletten Analyse-Pipeline gegen synthetische
Kursreihen aus.

---

## API

`GET /api/analyze?symbol=AAPL` → JSON mit `candles` und vollständiger `analysis`
(Preis, RSI/ATR/SMA, Pivots, Unterstützung/Widerstand, Elliott, Akkumulation,
Kauf-/Verkaufszonen, Gesamturteil).

---

## Lizenz

MIT
