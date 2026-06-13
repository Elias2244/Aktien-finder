// ZigZag-Pivoterkennung: filtert das Rauschen heraus und liefert die
// signifikanten Hoch- und Tiefpunkte (Swings). Diese Pivots sind die
// Grundlage sowohl fuer die Elliott-Wellen-Zaehlung als auch fuer die
// Bestimmung von Unterstuetzungs- und Widerstandszonen.

import { atr } from "./indicators.js";

/**
 * @param {Array<{date:string,open:number,high:number,low:number,close:number,volume:number}>} candles
 * @param {object} opts
 * @param {number} [opts.thresholdPct] - feste prozentuale Umkehrschwelle. Wenn nicht
 *   gesetzt, wird die Schwelle adaptiv aus dem ATR abgeleitet.
 * @param {number} [opts.atrMult=3] - Multiplikator fuer die ATR-basierte Schwelle.
 * @returns {Array<{index:number,date:string,price:number,type:'H'|'L'}>}
 */
export function zigzag(candles, opts = {}) {
  if (candles.length < 5) return [];
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const closes = candles.map((c) => c.close);

  // Adaptive Schwelle: durchschnittlicher ATR in % des Kurses * Multiplikator.
  let thresholdPct = opts.thresholdPct;
  if (thresholdPct == null) {
    const atrArr = atr(highs, lows, closes, 14);
    let sum = 0;
    let n = 0;
    for (let i = 0; i < atrArr.length; i++) {
      if (atrArr[i] != null && closes[i] > 0) {
        sum += atrArr[i] / closes[i];
        n++;
      }
    }
    const avgAtrPct = n > 0 ? sum / n : 0.02;
    thresholdPct = Math.min(0.15, Math.max(0.03, avgAtrPct * (opts.atrMult ?? 3)));
  }

  const pivots = [];
  // Startrichtung anhand der ersten Bewegung schaetzen.
  let lastPivotIdx = 0;
  let lastPivotPrice = closes[0];
  // Richtung: +1 wir suchen ein Hoch, -1 wir suchen ein Tief, 0 unbekannt.
  let dir = 0;
  let extremeIdx = 0;
  let extremePrice = closes[0];

  for (let i = 1; i < candles.length; i++) {
    const hi = highs[i];
    const lo = lows[i];

    if (dir === 0) {
      // Erste Richtung festlegen, sobald sich der Kurs ueber die Schwelle bewegt.
      if (hi >= lastPivotPrice * (1 + thresholdPct)) {
        dir = 1;
        extremeIdx = i;
        extremePrice = hi;
      } else if (lo <= lastPivotPrice * (1 - thresholdPct)) {
        dir = -1;
        extremeIdx = i;
        extremePrice = lo;
      }
      continue;
    }

    if (dir === 1) {
      // Aufwaerts: neues Hoch merken.
      if (hi > extremePrice) {
        extremePrice = hi;
        extremeIdx = i;
      }
      // Umkehr nach unten?
      if (lo <= extremePrice * (1 - thresholdPct)) {
        pivots.push({ index: extremeIdx, date: candles[extremeIdx].date, price: extremePrice, type: "H" });
        lastPivotIdx = extremeIdx;
        lastPivotPrice = extremePrice;
        dir = -1;
        extremePrice = lo;
        extremeIdx = i;
      }
    } else if (dir === -1) {
      if (lo < extremePrice) {
        extremePrice = lo;
        extremeIdx = i;
      }
      if (hi >= extremePrice * (1 + thresholdPct)) {
        pivots.push({ index: extremeIdx, date: candles[extremeIdx].date, price: extremePrice, type: "L" });
        lastPivotIdx = extremeIdx;
        lastPivotPrice = extremePrice;
        dir = 1;
        extremePrice = hi;
        extremeIdx = i;
      }
    }
  }

  // Letztes Extrem als vorlaeufigen Pivot anhaengen (noch nicht bestaetigt).
  if (dir !== 0) {
    pivots.push({
      index: extremeIdx,
      date: candles[extremeIdx].date,
      price: extremePrice,
      type: dir === 1 ? "H" : "L",
      tentative: true,
    });
  }

  return { pivots, thresholdPct };
}
