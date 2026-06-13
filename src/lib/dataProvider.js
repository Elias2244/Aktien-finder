// Beschafft historische Kursdaten (OHLCV, Tagesbasis).
//
// Strategie:
//   1. Yahoo Finance (kostenlos, kein API-Key) -- Primaerquelle.
//   2. Stooq (CSV, kostenlos) -- Fallback.
//   3. Synthetische Demo-Daten -- letzter Fallback, damit die App auch ohne
//      Internetzugang voll funktioniert (z.B. in abgeschotteten Umgebungen).
//
// Hinweis: In manchen Ausfuehrungsumgebungen ist der ausgehende Netzwerkzugriff
// gesperrt. Dann greift automatisch der Demo-Modus; das Ergebnis ist als
// "demo" markiert, damit das Frontend einen Hinweis anzeigen kann.

const RANGE_DAYS = 540; // ~2 Jahre Handelstage abdecken

export async function getCandles(symbol, { allowDemo = true } = {}) {
  const sym = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9.\-^=]{1,15}$/.test(sym)) {
    throw new Error("Ungueltiges Tickersymbol.");
  }

  // 1) Yahoo Finance
  try {
    const candles = await fetchYahoo(sym);
    if (candles.length >= 60) return { source: "yahoo", symbol: sym, candles };
  } catch (e) {
    // weiter zum naechsten Provider
  }

  // 2) Stooq
  try {
    const candles = await fetchStooq(sym);
    if (candles.length >= 60) return { source: "stooq", symbol: sym, candles };
  } catch (e) {
    // weiter
  }

  // 3) Demo-Fallback
  if (allowDemo) {
    return { source: "demo", symbol: sym, candles: syntheticSeries(sym, RANGE_DAYS) };
  }
  throw new Error(`Keine Kursdaten fuer "${sym}" verfuegbar (Datenquellen nicht erreichbar).`);
}

async function fetchYahoo(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=2y&interval=1d`;
  const res = await fetchWithTimeout(url, 12000);
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
  const json = await res.json();
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error("Yahoo: keine Daten");
  const ts = r.timestamp || [];
  const q = r.indicators?.quote?.[0] || {};
  const out = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i], v = q.volume?.[i];
    if ([o, h, l, c].some((x) => x == null)) continue;
    out.push({
      date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
      open: o, high: h, low: l, close: c, volume: v || 0,
    });
  }
  return out;
}

async function fetchStooq(symbol) {
  // Stooq erwartet z.B. "aapl.us". US-Aktien ohne Suffix bekommen ".us".
  let s = symbol.toLowerCase();
  if (!s.includes(".")) s = `${s}.us`;
  const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(s)}&i=d`;
  const res = await fetchWithTimeout(url, 12000);
  if (!res.ok) throw new Error(`Stooq HTTP ${res.status}`);
  const text = await res.text();
  const lines = text.trim().split("\n");
  if (lines.length < 2 || !lines[0].toLowerCase().startsWith("date")) throw new Error("Stooq: unerwartetes Format");
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, o, h, l, c, v] = lines[i].split(",");
    if (!date || o === "" || c === "") continue;
    out.push({
      date, open: +o, high: +h, low: +l, close: +c, volume: v ? +v : 0,
    });
  }
  return out.slice(-RANGE_DAYS);
}

async function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 AktienFinder/1.0" },
    });
  } finally {
    clearTimeout(t);
  }
}

/**
 * Erzeugt eine deterministische, realistisch wirkende Kursreihe inkl. eines
 * Abschwungs, einer Akkumulationsphase und eines anschliessenden Impulses --
 * damit die Analyse-Engine demonstrierbar bleibt, wenn keine Daten erreichbar
 * sind. Das Symbol dient als Seed, sodass dieselbe Aktie stets dieselbe Reihe
 * liefert.
 */
export function syntheticSeries(symbol, days = 540) {
  let seed = 0;
  for (const ch of symbol) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rand = mulberry32(seed || 12345);

  const candles = [];
  let price = 50 + rand() * 150;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  // Phasenplan: Markup -> Distribution -> Markdown -> Akkumulation -> Markup
  const phases = [
    { len: Math.floor(days * 0.2), drift: 0.0016, vol: 0.014, volBase: 1.0 },  // Aufwaerts
    { len: Math.floor(days * 0.12), drift: 0.0002, vol: 0.018, volBase: 1.3 }, // Distribution
    { len: Math.floor(days * 0.25), drift: -0.0018, vol: 0.02, volBase: 1.2 }, // Abwaerts
    { len: Math.floor(days * 0.23), drift: 0.0001, vol: 0.008, volBase: 0.6 }, // Akkumulation (eng, ruhig)
    { len: days, drift: 0.002, vol: 0.016, volBase: 1.1 },                     // neuer Aufwaerts-Impuls
  ];

  let dayIdx = 0;
  for (const phase of phases) {
    for (let i = 0; i < phase.len && dayIdx < days; i++, dayIdx++) {
      const shock = (rand() - 0.5) * 2 * phase.vol;
      const ret = phase.drift + shock;
      const open = price;
      price = Math.max(1, price * (1 + ret));
      const high = Math.max(open, price) * (1 + rand() * phase.vol * 0.5);
      const low = Math.min(open, price) * (1 - rand() * phase.vol * 0.5);
      const volume = Math.round((800000 + rand() * 1200000) * phase.volBase);
      const d = new Date(startDate);
      d.setDate(d.getDate() + dayIdx);
      // Wochenenden ueberspringen
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      candles.push({
        date: d.toISOString().slice(0, 10),
        open: round(open), high: round(high), low: round(low), close: round(price),
        volume,
      });
    }
  }
  return candles;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round(x) {
  return Math.round(x * 100) / 100;
}
