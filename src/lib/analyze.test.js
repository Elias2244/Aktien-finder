// Einfacher Rauchtest der Analyse-Pipeline mit synthetischen Daten.
import { syntheticSeries } from "./dataProvider.js";
import { analyze } from "./analyze.js";

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    console.log(`  ✗ ${name}`, extra ?? "");
    failures++;
  }
}

for (const sym of ["AAPL", "TESLA", "SAP", "XYZ123"]) {
  console.log(`\n== ${sym} ==`);
  const candles = syntheticSeries(sym, 540);
  check("genug Kerzen erzeugt", candles.length > 200, candles.length);

  const a = analyze(candles);
  check("Preis vorhanden", typeof a.price === "number" && a.price > 0, a.price);
  check("RSI 0..100", a.rsi >= 0 && a.rsi <= 100, a.rsi);
  check("Pivots erkannt", a.pivots.length >= 3, a.pivots.length);
  check("S/R-Zonen vorhanden", a.supportResistance.zones.length >= 1, a.supportResistance.zones.length);
  check("Akku-Score 0..100", a.accumulation.score >= 0 && a.accumulation.score <= 100, a.accumulation.score);
  check("Verdict-Signal gesetzt", !!a.verdict.signal, a.verdict.signal);
  check("Kaufzonen oder Verkaufszonen vorhanden", a.zones.buyZones.length + a.zones.sellZones.length > 0);
  check("Stop-Loss < Preis", a.zones.stopLoss < a.price, `${a.zones.stopLoss} vs ${a.price}`);

  console.log(`  -> Phase: ${a.accumulation.phase} | Score ${a.accumulation.score} | Elliott: ${a.elliott.found ? a.elliott.phase + " (" + a.elliott.direction + ")" : "n/a"} | Signal: ${a.verdict.signal}`);
}

console.log(failures === 0 ? "\nAlle Tests bestanden ✓" : `\n${failures} Test(s) fehlgeschlagen ✗`);
process.exit(failures === 0 ? 0 : 1);
