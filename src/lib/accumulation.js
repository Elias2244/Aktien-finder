// Erkennt nach Wyckoff-Logik, ob sich eine Aktie aktuell in einer
// Akkumulationsphase befindet: eine Seitwaertsspanne nach einem Abwaertstrend,
// in der "starke Haende" Stuecke einsammeln. Typische Merkmale:
//   - vorausgegangener Abschwung (Downtrend)
//   - enge, volatilitaetsarme Handelsspanne (Verdichtung)
//   - austrocknendes Volumen in der Spanne
//   - Kurs haelt sich oberhalb einer Unterstuetzung (kein neues Tief)
//   - neutraler RSI (kein Extrem)
//
// Ergebnis: Phasen-Klassifikation + Score 0-100 + Begruendung.

import { sma, atr, rsi, stdev } from "./indicators.js";

export function accumulation(candles) {
  const n = candles.length;
  if (n < 80) {
    return { phase: "unbestimmt", score: 0, reasons: ["Zu wenig Historie."], inWindow: false };
  }

  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume || 0);

  const win = Math.min(60, Math.floor(n / 3)); // Beobachtungsfenster (Spanne)
  const prior = Math.min(60, Math.floor(n / 3)); // Zeitraum davor (Trendkontext)

  const recent = candles.slice(-win);
  const before = candles.slice(-(win + prior), -win);

  const recentCloses = recent.map((c) => c.close);
  const beforeCloses = before.map((c) => c.close);

  // --- Trendkontext davor ---
  const beforeStart = beforeCloses[0];
  const beforeEnd = beforeCloses[beforeCloses.length - 1];
  const priorTrend = (beforeEnd - beforeStart) / beforeStart; // <0 = Abwaertstrend

  // --- Volatilitaet / Spannenbreite ---
  const recentHigh = Math.max(...recent.map((c) => c.high));
  const recentLow = Math.min(...recent.map((c) => c.low));
  const rangePct = (recentHigh - recentLow) / recentLow;

  const beforeHigh = Math.max(...before.map((c) => c.high));
  const beforeLow = Math.min(...before.map((c) => c.low));
  const beforeRangePct = (beforeHigh - beforeLow) / beforeLow;

  // Verdichtung: aktuelle Spanne enger als davor?
  const compression = beforeRangePct > 0 ? rangePct / beforeRangePct : 1;

  // --- Volumen-Trend in der Spanne (austrocknend = bullisch fuer Akku) ---
  const volRecent = avg(volumes.slice(-win));
  const volBefore = avg(volumes.slice(-(win + prior), -win));
  const volDrying = volBefore > 0 ? volRecent / volBefore : 1; // <1 = ruecklaeufig

  // --- Seitwaerts? Steigung der Mittelwerte gering ---
  const recentSlope = (recentCloses[recentCloses.length - 1] - recentCloses[0]) / recentCloses[0];

  // --- RSI / Momentum ---
  const rsiArr = rsi(closes, 14);
  const rsiNow = rsiArr[rsiArr.length - 1] ?? 50;

  // --- Gleitende Durchschnitte fuer Trendrichtung ---
  const sma50 = sma(closes, 50);
  const sma200 = sma(closes, Math.min(200, n - 1));
  const s50 = sma50[sma50.length - 1];
  const s200 = sma200[sma200.length - 1];
  const price = closes[closes.length - 1];

  // --- Liegt der Kurs in der unteren Haelfte der Spanne? (gute Akku-Position) ---
  const posInRange = (price - recentLow) / (recentHigh - recentLow || 1); // 0=Boden,1=Top

  // ---------- Scoring ----------
  const reasons = [];
  let score = 0;

  // 1) Vorausgegangener Abschwung (max 20)
  if (priorTrend < -0.12) {
    score += 20;
    reasons.push(`Klarer vorausgegangener Abschwung (${pct(priorTrend)}) -- Voraussetzung fuer Akkumulation.`);
  } else if (priorTrend < -0.03) {
    score += 10;
    reasons.push(`Leichter Rueckgang davor (${pct(priorTrend)}).`);
  } else {
    reasons.push(`Kein vorausgegangener Abschwung (${pct(priorTrend)}) -- spricht eher gegen klassische Akkumulation.`);
  }

  // 2) Seitwaertsbewegung jetzt (max 20)
  if (Math.abs(recentSlope) < 0.05) {
    score += 20;
    reasons.push(`Seitwaertsphase: Kurs nahezu unveraendert (${pct(recentSlope)}) ueber das Fenster.`);
  } else if (Math.abs(recentSlope) < 0.1) {
    score += 10;
    reasons.push(`Leicht gerichtete Spanne (${pct(recentSlope)}).`);
  } else {
    reasons.push(`Kurs ist gerichtet (${pct(recentSlope)}), keine klassische Seitwaertsspanne.`);
  }

  // 3) Volatilitaets-Verdichtung (max 20)
  if (compression < 0.7) {
    score += 20;
    reasons.push(`Spanne verengt sich deutlich (${Math.round(compression * 100)}% der vorherigen Schwankungsbreite).`);
  } else if (compression < 1.0) {
    score += 10;
    reasons.push(`Spanne etwas enger als zuvor.`);
  } else {
    reasons.push(`Keine Verdichtung der Schwankungsbreite.`);
  }

  // 4) Volumen trocknet aus (max 15)
  if (volRecent > 0) {
    if (volDrying < 0.8) {
      score += 15;
      reasons.push(`Volumen trocknet aus (${Math.round(volDrying * 100)}% des vorherigen) -- typisch fuer Akkumulation.`);
    } else if (volDrying < 1.0) {
      score += 7;
      reasons.push(`Volumen leicht ruecklaeufig.`);
    } else {
      reasons.push(`Volumen nicht ruecklaeufig.`);
    }
  } else {
    reasons.push(`Keine Volumendaten verfuegbar.`);
  }

  // 5) Neutraler RSI (max 10)
  if (rsiNow >= 40 && rsiNow <= 60) {
    score += 10;
    reasons.push(`RSI neutral (${Math.round(rsiNow)}) -- kein ueberkauftes/ueberverkauftes Extrem.`);
  } else if (rsiNow < 40) {
    score += 5;
    reasons.push(`RSI niedrig (${Math.round(rsiNow)}) -- ueberverkauft, moegliche Bodenbildung.`);
  } else {
    reasons.push(`RSI erhoeht (${Math.round(rsiNow)}).`);
  }

  // 6) Position in der Spanne (max 15) -- untere Haelfte gut fuer Einstieg
  if (posInRange <= 0.4) {
    score += 15;
    reasons.push(`Kurs in der unteren Haelfte der Spanne -- attraktive Akkumulationszone.`);
  } else if (posInRange <= 0.6) {
    score += 8;
    reasons.push(`Kurs in der Mitte der Spanne.`);
  } else {
    reasons.push(`Kurs im oberen Bereich der Spanne -- weniger guenstig zum Einstieg.`);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  // ---------- Phasen-Klassifikation ----------
  let phase;
  const uptrend = s50 != null && s200 != null && s50 > s200 && price > s50;
  const downtrend = s50 != null && s200 != null && s50 < s200 && price < s50;

  if (score >= 60) {
    phase = "Akkumulation";
  } else if (uptrend && recentSlope > 0.05) {
    phase = "Markup (Aufwaertstrend)";
  } else if (downtrend && recentSlope < -0.05) {
    phase = "Markdown (Abwaertstrend)";
  } else if (!downtrend && Math.abs(recentSlope) < 0.05 && priorTrend > 0.12) {
    phase = "Distribution (Verteilung)";
  } else if (score >= 40) {
    phase = "moegliche Akkumulation / Bodenbildung";
  } else {
    phase = "neutrale / unklare Phase";
  }

  return {
    phase,
    score,
    inWindow: score >= 60,
    reasons,
    metrics: {
      priorTrendPct: round(priorTrend * 100, 1),
      recentSlopePct: round(recentSlope * 100, 1),
      rangePct: round(rangePct * 100, 1),
      compression: round(compression, 2),
      volumeRatio: round(volDrying, 2),
      rsi: Math.round(rsiNow),
      positionInRange: round(posInRange, 2),
      rangeLow: round(recentLow),
      rangeHigh: round(recentHigh),
      sma50: s50 != null ? round(s50) : null,
      sma200: s200 != null ? round(s200) : null,
      trend: uptrend ? "aufwaerts" : downtrend ? "abwaerts" : "seitwaerts",
    },
  };
}

function avg(a) {
  if (!a.length) return 0;
  return a.reduce((x, y) => x + y, 0) / a.length;
}
function pct(x) {
  return (x >= 0 ? "+" : "") + Math.round(x * 1000) / 10 + "%";
}
function round(x, d = 2) {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}
