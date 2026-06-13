// Bestimmt horizontale Unterstuetzungs- und Widerstandszonen, indem die
// ZigZag-Pivots zu Preis-Clustern zusammengefasst werden. Eine Zone ist umso
// staerker, je oefter sie beruehrt wurde und je juenger die Beruehrungen sind.

/**
 * @param {Array} pivots - ZigZag-Pivots {index,date,price,type}
 * @param {Array} candles - OHLC-Daten (fuer Recency-Gewichtung)
 * @param {number} currentPrice
 * @param {number} tolerancePct - Zonenbreite (Bruchteil), z.B. 0.02 = 2%
 */
export function supportResistance(pivots, candles, currentPrice, tolerancePct = 0.025) {
  if (!pivots.length) return { zones: [], nearestSupport: null, nearestResistance: null };

  const n = candles.length;
  // Pivots nach Preis sortieren und zu Clustern gruppieren.
  const sorted = [...pivots].sort((a, b) => a.price - b.price);
  const clusters = [];
  for (const p of sorted) {
    const lastCluster = clusters[clusters.length - 1];
    if (lastCluster && Math.abs(p.price - lastCluster.mid) / lastCluster.mid <= tolerancePct) {
      lastCluster.points.push(p);
      const prices = lastCluster.points.map((x) => x.price);
      lastCluster.mid = prices.reduce((a, b) => a + b, 0) / prices.length;
      lastCluster.low = Math.min(...prices);
      lastCluster.high = Math.max(...prices);
    } else {
      clusters.push({ mid: p.price, low: p.price, high: p.price, points: [p] });
    }
  }

  // Staerke berechnen: Beruehrungen + Recency-Bonus.
  const zones = clusters.map((c) => {
    const touches = c.points.length;
    // Recency: juengster Pivot im Cluster (0..1, 1 = ganz aktuell).
    const newestIdx = Math.max(...c.points.map((p) => p.index));
    const recency = n > 1 ? newestIdx / (n - 1) : 0;
    const strength = touches * (1 + recency); // gewichtet
    const type = c.mid < currentPrice ? "support" : "resistance";
    return {
      low: round(c.low * (1 - tolerancePct / 2)),
      high: round(c.high * (1 + tolerancePct / 2)),
      mid: round(c.mid),
      touches,
      recency: round(recency, 2),
      strength: round(strength, 2),
      type,
      lastTouchDate: c.points.reduce((a, b) => (b.index > a.index ? b : a)).date,
    };
  });

  zones.sort((a, b) => b.strength - a.strength);

  const supports = zones.filter((z) => z.mid < currentPrice).sort((a, b) => b.mid - a.mid);
  const resistances = zones.filter((z) => z.mid >= currentPrice).sort((a, b) => a.mid - b.mid);

  return {
    zones,
    nearestSupport: supports[0] || null,
    nearestResistance: resistances[0] || null,
    allSupports: supports,
    allResistances: resistances,
  };
}

function round(x, d = 2) {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}
