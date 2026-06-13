// Express-Server: liefert das Frontend aus und stellt die Analyse-API bereit.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getCandles } from "./lib/dataProvider.js";
import { analyze } from "./lib/analyze.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "..", "public")));

// GET /api/analyze?symbol=AAPL
app.get("/api/analyze", async (req, res) => {
  const symbol = (req.query.symbol || "").toString();
  if (!symbol) return res.status(400).json({ error: "Bitte ein Tickersymbol angeben (?symbol=...)." });

  try {
    const { source, symbol: sym, candles } = await getCandles(symbol);
    if (!candles || candles.length < 60) {
      return res.status(404).json({ error: `Zu wenige Kursdaten fuer "${sym}".` });
    }
    const result = analyze(candles);
    res.json({
      symbol: sym,
      source, // "yahoo" | "stooq" | "demo"
      isDemo: source === "demo",
      asOf: candles[candles.length - 1].date,
      candles, // fuer den Chart
      analysis: result,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Analyse fehlgeschlagen." });
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Aktien-Finder laeuft auf http://localhost:${PORT}`);
});
