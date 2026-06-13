// Frontend-Logik: Anfrage an die API, Darstellung von Urteil, Zonen, Chart.
const $ = (sel) => document.querySelector(sel);
const fmt = (x) => (x == null ? "—" : Number(x).toLocaleString("de-DE", { maximumFractionDigits: 2 }));

let chart, candleSeries;

const els = {
  form: $("#searchForm"),
  input: $("#symbolInput"),
  btn: $("#analyzeBtn"),
  intro: $("#intro"),
  loader: $("#loader"),
  error: $("#error"),
  results: $("#results"),
};

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const sym = els.input.value.trim();
  if (sym) runAnalysis(sym);
});

document.querySelectorAll(".chip").forEach((c) =>
  c.addEventListener("click", () => {
    els.input.value = c.dataset.sym;
    runAnalysis(c.dataset.sym);
  })
);

async function runAnalysis(symbol) {
  els.intro.classList.add("hidden");
  els.results.classList.add("hidden");
  els.error.classList.add("hidden");
  els.loader.classList.remove("hidden");
  els.btn.disabled = true;

  try {
    const res = await fetch(`/api/analyze?symbol=${encodeURIComponent(symbol)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Fehler bei der Analyse.");
    render(data);
  } catch (err) {
    els.error.textContent = "Fehler: " + err.message;
    els.error.classList.remove("hidden");
  } finally {
    els.loader.classList.add("hidden");
    els.btn.disabled = false;
  }
}

function render(data) {
  const a = data.analysis;

  // Demo-Banner
  $("#demoBanner").classList.toggle("hidden", !data.isDemo);

  // Kopf
  $("#symTitle").textContent = data.symbol;
  $("#price").textContent = fmt(a.price);
  const ch = $("#change");
  ch.textContent = (a.changePct >= 0 ? "+" : "") + fmt(a.changePct) + "%";
  ch.className = "change " + (a.changePct >= 0 ? "up" : "down");
  $("#asOf").textContent = "Stand: " + data.asOf + (data.isDemo ? " (Demo)" : ` · Quelle: ${data.source}`);

  // Signal
  const badge = $("#signalBadge");
  badge.textContent = a.verdict.signal;
  badge.className = "signal-badge " + a.verdict.color;

  // Akkumulations-Gauge
  renderGauge(a.accumulation);

  // Elliott
  renderElliott(a.elliott);

  // Zonen-Tabellen
  renderZones("#buyTable", a.zones.buyZones, a.price);
  renderZones("#sellTable", a.zones.sellZones, a.price);
  $("#stopLoss").textContent = fmt(a.zones.stopLoss);

  // Begründung
  const rl = $("#reasoning");
  rl.innerHTML = "";
  a.verdict.reasoning.forEach((r) => {
    const li = document.createElement("li");
    li.textContent = r;
    rl.appendChild(li);
  });

  // Kennzahlen
  renderMetrics(a);

  // Chart
  renderChart(data);

  els.results.classList.remove("hidden");
}

function renderGauge(acc) {
  const score = acc.score;
  const deg = (score / 100) * 360;
  const color = score >= 60 ? "var(--green)" : score >= 40 ? "var(--amber)" : "var(--accent)";
  $(".gauge").style.background = `conic-gradient(${color} ${deg}deg, var(--border) ${deg}deg)`;
  $("#accScore").textContent = score;
  $("#accPhase").textContent = acc.phase;
  const w = $("#accWindow");
  if (acc.inWindow) {
    w.textContent = "✓ Im Akkumulationsfenster";
    w.className = "window-tag yes";
  } else {
    w.textContent = "Kein klares Akkumulationsfenster";
    w.className = "window-tag no";
  }
  const ul = $("#accReasons");
  ul.innerHTML = "";
  acc.reasons.forEach((r) => {
    const li = document.createElement("li");
    li.textContent = r;
    ul.appendChild(li);
  });
}

function renderElliott(ew) {
  const body = $("#elliottBody");
  if (!ew.found) {
    body.innerHTML = `<div class="ew-line">${ew.message || "Keine eindeutige Wellenstruktur erkennbar."}</div>`;
    return;
  }
  const conf = Math.round(ew.confidence * 100);
  let html = "";
  html += `<div class="ew-line"><strong>Phase:</strong> ${ew.phase} (Richtung: ${ew.direction})</div>`;
  html += `<div class="ew-line"><strong>Konfidenz:</strong> ${conf}%<div class="conf-bar"><div style="width:${conf}%"></div></div></div>`;
  html += `<div class="ew-line">${ew.positionText || ""}</div>`;
  if (ew.rulesPassed) {
    const r = ew.rulesPassed;
    const mark = (b) => (b ? "✓" : "✗");
    html += `<div class="ew-line" style="font-size:12.5px;color:var(--muted)">Regeln: ${mark(r.regel1_welle2)} W2 &nbsp; ${mark(r.regel2_welle3)} W3 &nbsp; ${mark(r.regel3_welle4)} W4</div>`;
  }
  if (ew.waves && ew.waves.length) {
    html += `<div class="wave-pills">`;
    ew.waves.forEach((w) => {
      html += `<span class="wave-pill"><b>${w.label}</b> ${fmt(w.price)}</span>`;
    });
    (ew.correction || []).forEach((w) => {
      html += `<span class="wave-pill"><b>${w.label}</b> ${fmt(w.price)}</span>`;
    });
    html += `</div>`;
  }
  body.innerHTML = html;
}

function renderZones(sel, zones, price) {
  const tb = $(sel).querySelector("tbody");
  tb.innerHTML = "";
  if (!zones.length) {
    tb.innerHTML = `<tr><td style="color:var(--muted)">Keine eindeutige Zone identifiziert.</td></tr>`;
    return;
  }
  zones.forEach((z) => {
    const range = z.low === z.high ? fmt(z.low) : `${fmt(z.low)} – ${fmt(z.high)}`;
    const mid = (z.low + z.high) / 2;
    const dist = (((mid - price) / price) * 100).toFixed(1);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="zone-price">${range}</span><br><span class="zone-basis">${z.basis}</span></td>
      <td>${z.label}<br><span style="color:var(--muted);font-size:12px">${dist >= 0 ? "+" : ""}${dist}% zum Kurs</span></td>`;
    tb.appendChild(tr);
  });
}

function renderMetrics(a) {
  const m = a.accumulation.metrics || {};
  const items = [
    ["RSI (14)", a.rsi],
    ["ATR (14)", fmt(a.atr)],
    ["SMA 50", fmt(a.sma50)],
    ["SMA 200", fmt(a.sma200)],
    ["Trend", m.trend ?? "—"],
    ["Trend davor", m.priorTrendPct != null ? m.priorTrendPct + "%" : "—"],
    ["Spannenbreite", m.rangePct != null ? m.rangePct + "%" : "—"],
    ["Volumen-Ratio", m.volumeRatio ?? "—"],
    ["Spanne", m.rangeLow != null ? `${fmt(m.rangeLow)}–${fmt(m.rangeHigh)}` : "—"],
    ["ZigZag-Schwelle", a.zigzagThresholdPct + "%"],
  ];
  const box = $("#metrics");
  box.innerHTML = "";
  items.forEach(([k, v]) => {
    const d = document.createElement("div");
    d.className = "metric";
    d.innerHTML = `<div class="k">${k}</div><div class="v">${v}</div>`;
    box.appendChild(d);
  });
}

function renderChart(data) {
  const a = data.analysis;
  const el = $("#chart");
  el.innerHTML = "";

  if (typeof LightweightCharts === "undefined") {
    el.innerHTML = `<div style="padding:40px;text-align:center;color:var(--muted)">Chart-Bibliothek konnte nicht geladen werden (Internetzugang nötig).</div>`;
    return;
  }

  chart = LightweightCharts.createChart(el, {
    layout: { background: { color: "transparent" }, textColor: "#9aa6cc" },
    grid: { vertLines: { color: "rgba(38,49,90,.4)" }, horzLines: { color: "rgba(38,49,90,.4)" } },
    rightPriceScale: { borderColor: "#26315a" },
    timeScale: { borderColor: "#26315a" },
    crosshair: { mode: 0 },
    height: 420,
  });

  candleSeries = chart.addCandlestickSeries({
    upColor: "#25c281", downColor: "#f0556a",
    borderUpColor: "#25c281", borderDownColor: "#f0556a",
    wickUpColor: "#25c281", wickDownColor: "#f0556a",
  });

  const candleData = data.candles.map((c) => ({
    time: c.date, open: c.open, high: c.high, low: c.low, close: c.close,
  }));
  candleSeries.setData(candleData);

  // Unterstützung / Widerstand als Preislinien
  (a.supportResistance.allSupports || []).slice(0, 3).forEach((z) => {
    candleSeries.createPriceLine({ price: z.mid, color: "rgba(37,194,129,.8)", lineWidth: 1, lineStyle: 2, title: `S ${fmt(z.mid)}` });
  });
  (a.supportResistance.allResistances || []).slice(0, 3).forEach((z) => {
    candleSeries.createPriceLine({ price: z.mid, color: "rgba(240,85,106,.8)", lineWidth: 1, lineStyle: 2, title: `W ${fmt(z.mid)}` });
  });

  // Kauf- / Verkaufszonen als Linien
  (a.zones.buyZones || []).forEach((z) => {
    const mid = (z.low + z.high) / 2;
    candleSeries.createPriceLine({ price: mid, color: "rgba(31,143,95,.9)", lineWidth: 2, lineStyle: 0, title: "Kauf" });
  });
  (a.zones.sellZones || []).forEach((z) => {
    const mid = (z.low + z.high) / 2;
    candleSeries.createPriceLine({ price: mid, color: "rgba(178,58,74,.9)", lineWidth: 2, lineStyle: 0, title: "Verkauf" });
  });

  // Stop-Loss
  if (a.zones.stopLoss) {
    candleSeries.createPriceLine({ price: a.zones.stopLoss, color: "#f5b73d", lineWidth: 1, lineStyle: 3, title: "Stop" });
  }

  // Elliott-Pivots als Marker
  const markers = [];
  if (a.elliott.found && a.elliott.waves) {
    a.elliott.waves.forEach((w) => {
      const c = data.candles[w.index];
      if (!c) return;
      const isHigh = w.price >= (a.sma50 || a.price);
      markers.push({
        time: c.date,
        position: "aboveBar",
        color: "#6c8cff",
        shape: "circle",
        text: w.label,
      });
    });
    (a.elliott.correction || []).forEach((w) => {
      const c = data.candles[w.index];
      if (!c) return;
      markers.push({ time: c.date, position: "belowBar", color: "#f5b73d", shape: "circle", text: w.label });
    });
  }
  // Allgemeine ZigZag-Pivots dezent
  markers.sort((x, y) => (x.time < y.time ? -1 : 1));
  if (markers.length) candleSeries.setMarkers(markers);

  chart.timeScale().fitContent();

  // Responsiv
  new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth })).observe(el);
  chart.applyOptions({ width: el.clientWidth });
}
