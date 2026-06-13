"use strict";

const form = document.getElementById("search-form");
const tickerInput = document.getElementById("ticker");
const periodSel = document.getElementById("period");
const intervalSel = document.getElementById("interval");
const analyzeBtn = document.getElementById("analyze-btn");
const statusEl = document.getElementById("status");
const demoNotice = document.getElementById("demo-notice");
const results = document.getElementById("results");

let chart = null;
let candleSeries = null;
let priceLines = [];

function setStatus(msg, isError = false) {
  if (!msg) {
    statusEl.hidden = true;
    return;
  }
  statusEl.hidden = false;
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", isError);
}

function fmt(v) {
  return Number(v).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

document.getElementById("examples").addEventListener("click", (e) => {
  if (e.target.classList.contains("chip")) {
    tickerInput.value = e.target.dataset.ticker;
    form.requestSubmit();
  }
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const ticker = tickerInput.value.trim();
  if (!ticker) return;

  analyzeBtn.disabled = true;
  setStatus(`Analysiere ${ticker} …`);
  demoNotice.hidden = true;

  try {
    const params = new URLSearchParams({
      ticker,
      period: periodSel.value,
      interval: intervalSel.value,
    });
    const res = await fetch(`/api/analyze?${params}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Fehler ${res.status}`);
    }
    const data = await res.json();
    setStatus(null);
    render(data);
  } catch (err) {
    setStatus(`Konnte ${ticker} nicht analysieren: ${err.message}`, true);
    results.hidden = true;
  } finally {
    analyzeBtn.disabled = false;
  }
});

function render(data) {
  results.hidden = false;

  // Demo-Hinweis
  if (data.is_demo && data.data_notice) {
    demoNotice.hidden = false;
    demoNotice.textContent = "⚠️ Demo-Modus: " + data.data_notice;
  } else {
    demoNotice.hidden = true;
  }

  document.getElementById("result-title").textContent =
    (data.name && data.name !== data.ticker ? `${data.name} (${data.ticker})` : data.ticker);
  document.getElementById("last-price").textContent =
    `${fmt(data.last_price)} ${data.currency || ""}`.trim();

  // Akkumulation
  const flag = document.getElementById("accum-flag");
  if (data.accumulation.in_accumulation) {
    flag.textContent = "✅ JA — aktuell in Akkumulation";
    flag.className = "flag yes";
  } else {
    flag.textContent = "— Nein, derzeit nicht";
    flag.className = "flag no";
  }
  document.getElementById("accum-desc").textContent = data.accumulation.description;

  // Zonen
  const entry = data.zones.find((z) => z.kind === "entry");
  const exit = data.zones.find((z) => z.kind === "exit");
  document.getElementById("entry-range").textContent = entry
    ? `${fmt(entry.low)} – ${fmt(entry.high)}` : "—";
  document.getElementById("entry-rationale").textContent = entry ? entry.rationale : "Keine klare Einstiegszone erkannt.";
  document.getElementById("exit-range").textContent = exit
    ? `${fmt(exit.low)} – ${fmt(exit.high)}` : "—";
  document.getElementById("exit-rationale").textContent = exit ? exit.rationale : "Keine klare Verkaufszone erkannt.";

  // Elliott
  document.getElementById("elliott-current").textContent = data.elliott.current_wave || "Unklar";
  document.getElementById("elliott-desc").textContent = data.elliott.description;
  const conf = document.getElementById("elliott-confidence");
  conf.innerHTML = `<span style="width:${Math.round((data.elliott.confidence || 0) * 100)}%"></span>`;

  // Summary, Levels, Disclaimer
  document.getElementById("summary").textContent = data.summary;
  const levelsList = document.getElementById("levels-list");
  levelsList.innerHTML = "";
  data.levels.forEach((lvl) => {
    const li = document.createElement("li");
    const kind = lvl.kind === "support" ? "Unterstützung" : "Widerstand";
    li.textContent = `${kind} bei ${fmt(lvl.price)} — ${lvl.touches} Berührung(en), Stärke ${Math.round(lvl.strength * 100)}%`;
    levelsList.appendChild(li);
  });
  document.getElementById("disclaimer").textContent = data.disclaimer;

  renderChart(data);
}

function renderChart(data) {
  const container = document.getElementById("chart");
  container.innerHTML = "";
  priceLines = [];

  chart = LightweightCharts.createChart(container, {
    layout: { background: { color: "#161b22" }, textColor: "#e6edf3" },
    grid: { vertLines: { color: "#222a35" }, horzLines: { color: "#222a35" } },
    rightPriceScale: { borderColor: "#30363d" },
    timeScale: { borderColor: "#30363d" },
    autoSize: true,
  });

  candleSeries = chart.addCandlestickSeries({
    upColor: "#2ea043", downColor: "#f85149",
    borderUpColor: "#2ea043", borderDownColor: "#f85149",
    wickUpColor: "#2ea043", wickDownColor: "#f85149",
  });

  candleSeries.setData(
    data.candles.map((c) => ({
      time: c.time, open: c.open, high: c.high, low: c.low, close: c.close,
    }))
  );

  // Support / Resistance Linien
  data.levels.forEach((lvl) => {
    addLine(lvl.price, lvl.kind === "support" ? "#2ea043" : "#f85149",
      `${lvl.kind === "support" ? "S" : "R"} ${fmt(lvl.price)}`,
      LightweightCharts.LineStyle.Dotted);
  });

  // Fibonacci-Levels (dezent)
  data.fib_levels.forEach((f) => {
    if (f.ratio === 0.5 || f.ratio === 0.618) {
      addLine(f.price, "#d29922", `Fib ${f.ratio}`, LightweightCharts.LineStyle.Dashed);
    }
  });

  // Zonen als Bänder (obere/untere Grenze)
  const entry = data.zones.find((z) => z.kind === "entry");
  const exit = data.zones.find((z) => z.kind === "exit");
  if (entry) {
    addLine(entry.high, "#2ea043", "Einstieg ↑", LightweightCharts.LineStyle.Solid);
    addLine(entry.low, "#2ea043", "Einstieg ↓", LightweightCharts.LineStyle.Solid);
  }
  if (exit) {
    addLine(exit.high, "#f85149", "Verkauf ↑", LightweightCharts.LineStyle.Solid);
    addLine(exit.low, "#f85149", "Verkauf ↓", LightweightCharts.LineStyle.Solid);
  }

  // Akkumulations-Range
  if (data.accumulation.in_accumulation) {
    addLine(data.accumulation.range_high, "#2f81f7", "Akku-Top", LightweightCharts.LineStyle.LargeDashed);
    addLine(data.accumulation.range_low, "#2f81f7", "Akku-Boden", LightweightCharts.LineStyle.LargeDashed);
  }

  // Elliott-Wellen-Marker
  const markers = data.elliott.waves
    .filter((w) => w.label !== "0")
    .map((w) => ({
      time: w.time,
      position: w.degree === "impulse" ? "aboveBar" : "belowBar",
      color: w.degree === "impulse" ? "#2f81f7" : "#d29922",
      shape: "circle",
      text: w.label,
    }));
  if (markers.length) candleSeries.setMarkers(markers);

  chart.timeScale().fitContent();
}

function addLine(price, color, title, style) {
  if (price == null) return;
  const line = candleSeries.createPriceLine({
    price,
    color,
    lineWidth: 1,
    lineStyle: style,
    axisLabelVisible: true,
    title,
  });
  priceLines.push(line);
}

// Chart responsiv halten
window.addEventListener("resize", () => {
  if (chart) chart.timeScale().fitContent();
});
