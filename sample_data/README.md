# Beispiel-/Offline-Kursdaten

Dieser Ordner enthält **Kursdaten für den Offline-Betrieb**. Sie werden nur
genutzt, wenn der Live-Abruf über Yahoo Finance (yfinance) fehlschlägt — etwa
weil kein Internet verfügbar ist.

## Wichtiger Hinweis

Die mitgelieferten Dateien `AAPL.csv` und `SAP.DE.csv` enthalten **synthetische,
generierte Demo-Daten** — *keine echten Kurse*. Sie dienen nur dazu, die App
auch ohne Internet vollständig vorführbar zu machen, und sind als Vorlage für
das erwartete Dateiformat gedacht.

## Eigene (echte) Daten ablegen

Lege eine Datei `<TICKER>.csv` (Großschreibung, z.B. `MSFT.csv`, `BMW.DE.csv`)
mit folgenden Spalten an:

```csv
time,open,high,low,close,volume
2024-01-02,185.64,186.95,185.27,186.79,52455980
2024-01-03,184.22,185.88,183.43,184.25,58414460
...
```

- `time`: Datum im Format `YYYY-MM-DD`
- `open,high,low,close`: Kurse
- `volume`: Handelsvolumen

Solche CSVs lassen sich z.B. direkt aus Yahoo Finance exportieren (Spalten ggf.
auf obiges Schema bringen). Die App nutzt die Datei automatisch, wenn der
Ticker übereinstimmt und kein Live-Abruf möglich ist.
