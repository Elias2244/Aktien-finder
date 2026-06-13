// Orchestriert die komplette Analyse einer Aktie und fasst Elliott-Wellen,
// Unterstuetzung/Widerstand und Wyckoff-Akkumulation zu einer konkreten
// Handlungsempfehlung mit Einstiegs- und Verkaufszonen zusammen.

import { zigzag } from "./zigzag.js";
import { supportResistance } from "./supportResistance.js";
import { elliott } from "./elliott.js";
import { accumulation } from "./accumulation.js";
import { sma, rsi, atr, last } from "./indicators.js";

export function analyze(candles) {
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const price = closes[closes.length - 1];
  const prevClose = closes[closes.length - 2] ?? price;
  const changePct = ((price - prevClose) / prevClose) * 100;

  const atrArr = atr(highs, lows, closes, 14);
  const atrNow = last(atrArr) ?? price * 0.02;

  // 1) Pivots
  const { pivots, thresholdPct } = zigzag(candles);

  // 2) Unterstuetzung / Widerstand
  const sr = supportResistance(pivots, candles, price, Math.max(0.015, atrNow / price));

  // 3) Elliott-Wellen
  const ew = elliott(pivots, price);

  // 4) Akkumulation (Wyckoff)
  const acc = accumulation(candles);

  // 5) Einstiegs- und Verkaufszonen zusammenfuehren
  const zones = buildZones({ price, atrNow, sr, ew, acc });

  // 6) Gesamturteil
  const verdict = buildVerdict({ price, changePct, sr, ew, acc, zones });

  return {
    price: round(price),
    changePct: round(changePct, 2),
    atr: round(atrNow),
    rsi: Math.round(last(rsi(closes, 14)) ?? 50),
    sma50: roundN(last(sma(closes, 50))),
    sma200: roundN(last(sma(closes, Math.min(200, candles.length - 1)))),
    pivots,
    zigzagThresholdPct: round(thresholdPct * 100, 1),
    supportResistance: sr,
    elliott: ew,
    accumulation: acc,
    zones,
    verdict,
  };
}

function buildZones({ price, atrNow, sr, ew, acc }) {
  const buyZones = [];
  const sellZones = [];

  // a) Aus Unterstuetzung/Widerstand
  if (sr.nearestSupport) {
    buyZones.push({
      label: `Unterstuetzungszone (${sr.nearestSupport.touches}x getestet)`,
      low: sr.nearestSupport.low,
      high: sr.nearestSupport.high,
      basis: "Unterstuetzung",
      strength: sr.nearestSupport.strength,
    });
  }
  if (sr.nearestResistance) {
    sellZones.push({
      label: `Widerstandszone (${sr.nearestResistance.touches}x getestet)`,
      low: sr.nearestResistance.low,
      high: sr.nearestResistance.high,
      basis: "Widerstand",
      strength: sr.nearestResistance.strength,
    });
  }

  // b) Aus Elliott (Einstiegszonen / Ziele)
  if (ew.found && ew.entryZones) {
    for (const z of ew.entryZones) {
      buyZones.push({ label: z.label, low: z.low, high: z.high, basis: "Elliott-Wellen" });
    }
  }
  if (ew.found && ew.targets) {
    for (const t of ew.targets) {
      if (t.price > price) sellZones.push({ label: t.name, low: t.price, high: t.price, basis: "Elliott-Ziel" });
      else if (t.price < price) buyZones.push({ label: t.name, low: t.price, high: t.price, basis: "Elliott-Ziel" });
    }
  }

  // c) Aus Akkumulationsspanne
  if (acc.metrics && acc.score >= 40) {
    buyZones.push({
      label: "Unterkante Akkumulationsspanne",
      low: round(acc.metrics.rangeLow),
      high: round(acc.metrics.rangeLow + (acc.metrics.rangeHigh - acc.metrics.rangeLow) * 0.25),
      basis: "Akkumulation",
    });
    sellZones.push({
      label: "Oberkante Akkumulationsspanne (Ausbruch/Abgabe)",
      low: round(acc.metrics.rangeHigh - (acc.metrics.rangeHigh - acc.metrics.rangeLow) * 0.15),
      high: round(acc.metrics.rangeHigh),
      basis: "Akkumulation",
    });
  }

  // Stop-Loss-Vorschlag: unter naechster Unterstuetzung minus 1 ATR
  let stopLoss = null;
  if (sr.nearestSupport) {
    stopLoss = round(sr.nearestSupport.low - atrNow);
  } else {
    stopLoss = round(price - 2 * atrNow);
  }

  // Sortieren & deduplizieren (nach Preisnaehe).
  const dedupe = (arr) => {
    const seen = [];
    for (const z of arr.sort((a, b) => a.low - b.low)) {
      if (!seen.some((s) => Math.abs((s.low + s.high) / 2 - (z.low + z.high) / 2) / price < 0.01)) {
        seen.push(z);
      }
    }
    return seen;
  };

  return {
    buyZones: dedupe(buyZones),
    sellZones: dedupe(sellZones),
    stopLoss,
  };
}

function buildVerdict({ price, changePct, sr, ew, acc, zones }) {
  const points = [];
  let bias = 0; // -2..+2

  // Akkumulation
  if (acc.inWindow) {
    points.push(`Die Aktie befindet sich aktuell in einem AKKUMULATIONSFENSTER (Score ${acc.score}/100). Dies ist klassischerweise eine Aufbauphase vor einem moeglichen Aufwaertsschub.`);
    bias += 2;
  } else if (acc.score >= 40) {
    points.push(`Ansaetze einer Akkumulation/Bodenbildung erkennbar (Score ${acc.score}/100), aber noch nicht eindeutig.`);
    bias += 1;
  } else {
    points.push(`Kein klares Akkumulationsfenster (Score ${acc.score}/100). Aktuelle Phase: ${acc.phase}.`);
  }

  // Trend
  if (acc.metrics?.trend === "aufwaerts") { points.push("Uebergeordneter Trend: aufwaerts (SMA50 ueber SMA200)."); bias += 1; }
  else if (acc.metrics?.trend === "abwaerts") { points.push("Uebergeordneter Trend: abwaerts (SMA50 unter SMA200)."); bias -= 1; }
  else points.push("Uebergeordneter Trend: seitwaerts.");

  // Elliott
  if (ew.found) {
    points.push(`Elliott-Wellen: ${ew.phase} (Richtung ${ew.direction}, Konfidenz ${Math.round(ew.confidence * 100)}%). ${ew.positionText}`);
    if (ew.phase?.includes("Korrektur") && ew.direction === "aufwaerts") bias += 1;
    if (ew.phase?.includes("Top")) bias -= 1;
  } else {
    points.push(`Elliott-Wellen: ${ew.message}`);
  }

  // Position zu S/R
  if (sr.nearestSupport && sr.nearestResistance) {
    const distSup = ((price - sr.nearestSupport.mid) / price) * 100;
    const distRes = ((sr.nearestResistance.mid - price) / price) * 100;
    points.push(`Naechste Unterstuetzung bei ~${sr.nearestSupport.mid} (${distSup.toFixed(1)}% tiefer), naechster Widerstand bei ~${sr.nearestResistance.mid} (${distRes.toFixed(1)}% hoeher).`);
    if (distSup < distRes) bias += 0.5; // naeher an Unterstuetzung = besseres Chance/Risiko
  }

  let signal, color;
  if (bias >= 2.5) { signal = "Kaufen / Akkumulieren"; color = "strong-buy"; }
  else if (bias >= 1) { signal = "Beobachten – Einstieg in Zonen vorbereiten"; color = "buy"; }
  else if (bias <= -1.5) { signal = "Vorsicht / meiden"; color = "sell"; }
  else { signal = "Neutral / abwarten"; color = "neutral"; }

  return { signal, color, bias: round(bias, 1), reasoning: points };
}

function round(x, d = 2) {
  if (x == null) return null;
  const f = 10 ** d;
  return Math.round(x * f) / f;
}
function roundN(x) {
  return x == null ? null : round(x);
}
