// Heuristische Elliott-Wellen-Zaehlung auf Basis der ZigZag-Pivots.
//
// WICHTIG: Eine vollautomatische, "richtige" Elliott-Zaehlung gibt es nicht --
// selbst Profis zaehlen dieselbe Struktur unterschiedlich. Dieses Modul liefert
// das WAHRSCHEINLICHSTE Szenario nach den drei harten Elliott-Grundregeln und
// bewertet seine Konfidenz ehrlich. Es ist eine Entscheidungshilfe, kein Orakel.
//
// Die drei unverrueckbaren Regeln eines Impulses (Wellen 1-5):
//   R1: Welle 2 korrigiert Welle 1 nie zu 100 % (kein Unterschreiten des Starts).
//   R2: Welle 3 ist nie die kuerzeste der Impulswellen (1,3,5).
//   R3: Welle 4 ueberlappt nie den Kursbereich von Welle 1.

const FIB = {
  retr: [0.236, 0.382, 0.5, 0.618, 0.786],
  ext: [1.0, 1.272, 1.618, 2.0, 2.618],
};

/**
 * @param {Array} pivots - ZigZag-Pivots (alternierend H/L), aelteste zuerst
 * @param {number} currentPrice
 */
export function elliott(pivots, currentPrice) {
  if (pivots.length < 5) {
    return {
      found: false,
      confidence: 0,
      message: "Zu wenige Swing-Punkte fuer eine belastbare Wellenzaehlung.",
      waves: [],
    };
  }

  // Wir untersuchen die juengste Sequenz. Ein Impuls braucht 6 Pivots (Start +
  // Ende der Wellen 1-5). Wir nehmen die letzten bis zu 9 Pivots, um auch eine
  // anschliessende ABC-Korrektur erfassen zu koennen.
  const recent = pivots.slice(-9);

  const upImpulse = findImpulse(recent, +1);
  const downImpulse = findImpulse(recent, -1);

  // Bestes Szenario nach Konfidenz waehlen.
  const candidates = [upImpulse, downImpulse].filter(Boolean).sort((a, b) => b.confidence - a.confidence);
  const best = candidates[0];

  if (!best) {
    return {
      found: false,
      confidence: 0.2,
      message:
        "Aktuell keine saubere Impulsstruktur erkennbar. Der Kurs befindet sich vermutlich in einer komplexen Korrektur oder Seitwaertsphase.",
      waves: [],
      direction: "unklar",
    };
  }

  // Aktuelle Position und Projektion bestimmen.
  const assessment = assessPosition(best, currentPrice);

  return {
    found: true,
    direction: best.direction === 1 ? "aufwaerts" : "abwaerts",
    confidence: round(best.confidence, 2),
    waves: best.waves,
    rulesPassed: best.rulesPassed,
    ...assessment,
  };
}

// Sucht in den Pivots eine 5er-Impulsstruktur in der gegebenen Richtung (+1 hoch).
function findImpulse(pivots, direction) {
  // Fuer einen Aufwaerts-Impuls erwarten wir die Pivot-Folge L H L H L H
  // (Start-Tief, W1-Hoch, W2-Tief, W3-Hoch, W4-Tief, W5-Hoch).
  const wantStart = direction === 1 ? "L" : "H";

  // Geeigneten Startpunkt finden: der letzte Pivot des passenden Typs, ab dem
  // noch >= 5 weitere Pivots folgen, oder so frueh wie moeglich fuer eine volle
  // Zaehlung. Wir testen alle moeglichen Startpunkte und nehmen den besten.
  let bestResult = null;

  for (let start = 0; start <= pivots.length - 6; start++) {
    if (pivots[start].type !== wantStart) continue;
    const seq = pivots.slice(start, start + 6);
    if (!alternates(seq)) continue;

    const p0 = seq[0].price; // Start
    const p1 = seq[1].price; // Ende W1
    const p2 = seq[2].price; // Ende W2
    const p3 = seq[3].price; // Ende W3
    const p4 = seq[4].price; // Ende W4
    const p5 = seq[5].price; // Ende W5

    const w1 = Math.abs(p1 - p0);
    const w2 = Math.abs(p2 - p1);
    const w3 = Math.abs(p3 - p2);
    const w4 = Math.abs(p4 - p3);
    const w5 = Math.abs(p5 - p4);

    // Grundrichtung pruefen.
    const dirOk =
      direction === 1
        ? p1 > p0 && p3 > p1 && p5 > p3 && p2 > p0 && p4 > p2
        : p1 < p0 && p3 < p1 && p5 < p3 && p2 < p0 && p4 < p2;
    if (!dirOk) continue;

    // Die drei harten Regeln.
    const r1 = direction === 1 ? p2 > p0 : p2 < p0; // W2 unterschreitet Start nicht
    const r2 = w3 >= w1 - 1e-9 || w3 >= w5 - 1e-9 ? !(w3 < w1 && w3 < w5) : false; // W3 nicht die kuerzeste
    const r3 = direction === 1 ? p4 > p1 : p4 < p1; // W4 ueberlappt W1 nicht

    const rulesPassed = { regel1_welle2: r1, regel2_welle3: r2, regel3_welle4: r3 };
    const hardOk = r1 && r2 && r3;

    // Konfidenz aus Regeltreue + Fibonacci-Harmonie.
    let conf = 0.35;
    if (r1) conf += 0.12;
    if (r2) conf += 0.15;
    if (r3) conf += 0.13;

    // Fibonacci-Plausibilitaet (Bonus, kein Ausschluss).
    conf += fibBonus(w2 / w1, [0.5, 0.618, 0.382]) * 0.05;
    conf += fibBonus(w3 / w1, [1.618, 2.618, 1.0]) * 0.06;
    conf += fibBonus(w4 / w3, [0.382, 0.236, 0.5]) * 0.04;

    // Recency-Bonus: juengere Strukturen sind relevanter.
    const recency = seq[5].index;
    conf = Math.min(0.95, conf);

    const waves = [
      { label: "Start", date: seq[0].date, price: round(p0), index: seq[0].index },
      { label: "1", date: seq[1].date, price: round(p1), index: seq[1].index, length: round(w1) },
      { label: "2", date: seq[2].date, price: round(p2), index: seq[2].index, length: round(w2) },
      { label: "3", date: seq[3].date, price: round(p3), index: seq[3].index, length: round(w3) },
      { label: "4", date: seq[4].date, price: round(p4), index: seq[4].index, length: round(w4) },
      { label: "5", date: seq[5].date, price: round(p5), index: seq[5].index, length: round(w5) },
    ];

    // Folgt nach Welle 5 schon eine Korrektur (ABC)? Naechste Pivots anhaengen.
    const afterIdx = start + 6;
    const correction = [];
    const labelsABC = ["A", "B", "C"];
    for (let k = 0; k < 3 && afterIdx + k < pivots.length; k++) {
      const cp = pivots[afterIdx + k];
      correction.push({ label: labelsABC[k], date: cp.date, price: round(cp.price), index: cp.index });
    }

    const result = {
      direction,
      waves,
      correction,
      rulesPassed,
      hardOk,
      confidence: hardOk ? conf : conf * 0.45,
      recency,
      p0, p1, p2, p3, p4, p5,
      w1, w3,
    };

    if (!bestResult || result.confidence > bestResult.confidence || result.recency > bestResult.recency) {
      bestResult = result;
    }
  }

  return bestResult;
}

// Bestimmt, in welcher Welle wir uns vermutlich befinden, und projiziert Ziele.
function assessPosition(imp, currentPrice) {
  const dir = imp.direction;
  const { p0, p1, p2, p3, p4, p5, w1, w3 } = imp;
  const hasCorrection = imp.correction.length > 0;
  const lastImpulseDone = imp.waves[5].index; // Index Ende W5

  let phase;
  let positionText;
  let targets = [];
  let entryZones = [];

  if (!hasCorrection) {
    // Nach Welle 5: Top/Bottom gebildet, Korrektur erwartet.
    phase = dir === 1 ? "Top der Welle 5 / Korrektur voraus" : "Boden der Welle 5 / Erholung voraus";
    if (dir === 1) {
      positionText =
        "Der Aufwaerts-Impuls (Wellen 1-5) scheint abgeschlossen. Typischerweise folgt nun eine A-B-C-Korrektur nach unten. Antizyklische Kaeufe erst nach Abschluss der Korrektur sinnvoll.";
      // Korrekturziele: Fib-Retracement des gesamten Impulses (p0->p5).
      const range = p5 - p0;
      targets = [
        { name: "Korrekturziel 38,2 %", price: round(p5 - range * 0.382) },
        { name: "Korrekturziel 50 %", price: round(p5 - range * 0.5) },
        { name: "Korrekturziel 61,8 % (oft Welle-4-Bereich)", price: round(p5 - range * 0.618) },
      ];
      entryZones = [
        {
          label: "Antizyklische Einstiegszone (nach Korrektur)",
          low: round(p5 - range * 0.618),
          high: round(p5 - range * 0.382),
        },
      ];
    } else {
      positionText =
        "Der Abwaerts-Impuls scheint abgeschlossen. Eine Gegenbewegung (A-B-C nach oben) ist wahrscheinlich -- moegliche Boden-/Akkumulationsphase.";
      const range = p0 - p5;
      targets = [
        { name: "Erholungsziel 38,2 %", price: round(p5 + range * 0.382) },
        { name: "Erholungsziel 50 %", price: round(p5 + range * 0.5) },
        { name: "Erholungsziel 61,8 %", price: round(p5 + range * 0.618) },
      ];
      entryZones = [
        { label: "Einstiegszone am Boden (Welle 5)", low: round(p5), high: round(p5 + range * 0.1) },
      ];
    }
  } else {
    // Korrektur laeuft bereits.
    phase = "A-B-C-Korrektur";
    const c = imp.correction;
    if (c.length >= 3) {
      positionText =
        "Eine vollstaendige A-B-C-Korrektur liegt vor. Ein neuer Impuls in Primaerrichtung koennte beginnen -- guenstiger Bereich fuer Einstiege in Trendrichtung.";
      const cEnd = c[2].price;
      if (dir === 1) {
        targets = [
          { name: "Neues Impulsziel (W1-Projektion)", price: round(cEnd + w1) },
          { name: "Erweitertes Ziel 1,618", price: round(cEnd + w1 * 1.618) },
        ];
        entryZones = [{ label: "Einstiegszone (Ende Welle C)", low: round(cEnd), high: round(cEnd + w1 * 0.1) }];
      } else {
        targets = [
          { name: "Neues Abwaertsziel", price: round(cEnd - w1) },
        ];
        entryZones = [];
      }
    } else {
      positionText =
        "Die Korrektur laeuft noch (Welle A/B). Abwarten, bis sich der Boden der Korrektur abzeichnet.";
    }
  }

  return {
    phase,
    positionText,
    targets,
    entryZones,
    correction: imp.correction,
    fibRetracements: dir === 1
      ? FIB.retr.map((r) => ({ ratio: r, price: round(p5 - (p5 - p0) * r) }))
      : FIB.retr.map((r) => ({ ratio: r, price: round(p5 + (p0 - p5) * r) })),
  };
}

function alternates(seq) {
  for (let i = 1; i < seq.length; i++) {
    if (seq[i].type === seq[i - 1].type) return false;
  }
  return true;
}

function fibBonus(ratio, targets) {
  let best = 0;
  for (const t of targets) {
    const closeness = 1 - Math.min(1, Math.abs(ratio - t) / t);
    if (closeness > best) best = closeness;
  }
  return best; // 0..1
}

function round(x, d = 2) {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}
