// Wertkurve des Depots: aus den Käufen (nur im Browser) und den Kursverläufen vom Server. Reine Rechnung, ohne Anzeige.
export const RANGES = [["1W", 7], ["1M", 30], ["6M", 182], ["1J", 365], ["Max", null]];

const isoDay = (ms) => new Date(ms).toLocaleDateString("sv-SE"); // JJJJ-MM-TT in Ortszeit

// lots: [{symbol, shares, cost (Kaufwert in €), date}], history: {Ticker: [[Tag, Kurs in €]]}, live: Map(Ticker → Kurs in €).
// Ergebnis: points [[Tag, Wert, Kaufwert]] und missing (Ticker ohne Verlauf, nicht in der Kurve).
// Käufe ohne Datum zählen ab dem ersten bekannten Kauf, ganz ohne Datumsangaben ab einem Jahr vor heute.
export function depotSeries(lots, history, live, now = Date.now()) {
  const today = isoDay(now);
  const missing = [...new Set(lots.map((l) => l.symbol))].filter((s) => !history[s]?.length);
  const used = lots.filter((l) => history[l.symbol]?.length);
  if (!used.length) return { points: [], missing };
  const dated = used.filter((l) => l.date).map((l) => l.date).sort();
  const start = dated[0] || isoDay(now - 365 * 86400000);
  const bySym = new Map();
  for (const l of used) bySym.set(l.symbol, [...(bySym.get(l.symbol) || []), { ...l, date: l.date || start }]);
  const days = new Set([today]);
  for (const s of bySym.keys()) for (const [d] of history[s]) if (d >= start && d < today) days.add(d);
  const grid = [...days].sort();
  const points = grid.map((d) => [d, 0, 0]);
  for (const [sym, mine] of bySym) {
    const h = history[sym];
    let i = 0;
    let price = h[0][1]; // Kauf vor dem ersten Kurs: der erste bekannte gilt
    points.forEach((pt) => {
      while (i < h.length && h[i][0] <= pt[0]) price = h[i++][1];
      const p = pt[0] === today ? live.get(sym) ?? price : price;
      for (const l of mine) if (l.date <= pt[0]) { pt[1] += l.shares * p; pt[2] += l.cost; }
    });
  }
  return { points, missing };
}

// Ausschnitt für einen Zeitraum in Tagen (null = alles) mit Gewinn in dieser Zeit. Käufe im Zeitraum zählen nicht als
// Gewinn, sondern als eingesetztes Geld; über den ganzen Zeitraum ist das genau „seit Kauf“.
export function rangeOf(points, days, now = Date.now()) {
  if (!points.length) return { points: [], gain: null, pct: null };
  const from = days == null ? "" : isoDay(now - days * 86400000);
  let first = 0;
  while (first + 1 < points.length && points[first + 1][0] <= from) first += 1;
  const whole = points[first][0] > from;
  const [, v0, c0] = whole ? ["", 0, 0] : points[first];
  const [, v1, c1] = points[points.length - 1];
  const gain = v1 - v0 - (c1 - c0);
  const invested = v0 + c1 - c0;
  return { points: points.slice(first), gain, pct: invested > 0 ? gain / invested : null };
}
