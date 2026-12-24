// Wertkurve des Depots: aus den Käufen (nur im Browser) und den Kursverläufen vom Server. Reine Rechnung, ohne Anzeige.
export const RANGES = [["1W", 7], ["1M", 30], ["6M", 182], ["1J", 365], ["Max", null]];

const isoDay = (ms) => new Date(ms).toLocaleDateString("sv-SE"); // JJJJ-MM-TT in Ortszeit

// lots: [{symbol, shares, cost (Kaufwert in €), price, date, to, proceeds}], history: {Ticker: [[Tag, Kurs in €]]}, live: Map(Ticker → Kurs in €).
// to: Tag des Verkaufs (null: noch im Depot), proceeds: Erlös (null: ohne Verkauf ausgebucht, dann zählt der Kurs des Tages).
// Ergebnis: points [[Tag, Wert, Kaufwert, bis dahin netto eingesetztes Geld]] und missing (Ticker ohne Verlauf, nicht in der Kurve).
// Käufe ohne Datum zählen ab dem ersten bekannten Kauf, ganz ohne Datumsangaben ab einem Jahr vor heute.
// dividends: [{symbol, date, net}] zählen wie ausgezahltes Geld, also als Gewinn.
export function depotSeries(lots, history, live, now = Date.now(), dividends = []) {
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
  const points = grid.map((d) => [d, 0, 0, 0]);
  for (const [sym, mine] of bySym) {
    const h = history[sym];
    const at = (day) => { let p = h[0][1]; for (const [d, c] of h) { if (d > day) break; p = c; } return p; };
    for (const l of mine) if (l.to) l.shares *= splitFactor(l.price, at(l.date), h[0][0] <= l.date);
    let i = 0;
    let price = h[0][1]; // Kauf vor dem ersten Kurs: der erste bekannte gilt
    points.forEach((pt) => {
      while (i < h.length && h[i][0] <= pt[0]) price = h[i++][1];
      const p = pt[0] === today ? live.get(sym) ?? price : price;
      for (const l of mine) {
        if (l.date > pt[0]) continue;
        pt[3] += l.cost;
        if (l.to && l.to <= pt[0]) pt[3] -= l.proceeds ?? l.shares * at(l.to);
        else { pt[1] += l.shares * p; pt[2] += l.cost; }
      }
    });
  }
  for (const d of dividends) if (bySym.has(d.symbol)) for (const pt of points) if (pt[0] >= d.date) pt[3] -= d.net;
  return { points, missing };
}

// Yahoo rechnet frühere Kurse auf heutige Aktien um. Lag der Kaufkurs einer inzwischen verkauften Aktie bei einem glatten
// Vielfachen davon, gab es später einen Aktiensplit, und die Stückzahl zählt entsprechend mehr.
function splitFactor(paid, close, known) {
  const r = known && paid > 0 && close > 0 ? paid / close : 1;
  const n = Math.round(r);
  return n >= 2 && Math.abs(r / n - 1) < 0.08 ? n : 1;
}

// Ausschnitt für einen Zeitraum in Tagen (null = alles) mit Gewinn in dieser Zeit, auch aus Verkäufen. Käufe im Zeitraum
// zählen nicht als Gewinn, sondern als eingesetztes Geld; die Prozente beziehen sich auf den höchsten Einsatz im Zeitraum.
export function rangeOf(points, days, now = Date.now(), index = null) {
  if (!points.length) return { points: [], gain: null, pct: null };
  const from = days == null ? "" : isoDay(now - days * 86400000);
  let first = 0;
  while (first + 1 < points.length && points[first + 1][0] <= from) first += 1;
  const whole = points[first][0] > from;
  const [, v0, , f0] = whole ? ["", 0, 0, 0] : points[first];
  const [, v1, , f1] = points[points.length - 1];
  const part = points.slice(first);
  const gain = v1 - v0 - (f1 - f0);
  const invested = v0 + Math.max(0, ...part.map((p) => p[3] - f0));
  const res = { points: part, gain, pct: invested > 0 ? gain / invested : null };
  if (index) res.index = sameMoney(part, index, v0, f0, invested);
  return res;
}

// Vergleich: dasselbe Geld zu denselben Zeitpunkten in einem Index-ETF. index: [[Tag, Kurs in €]]. Startet mit dem Wert des
// Depots, danach fließt am selben Tag gleich viel hinein und heraus. null, wenn Kurse fehlen oder mehr entnommen wurde, als da wäre.
function sameMoney(part, index, v0, f0, invested) {
  const slack = isoDay(Date.parse(`${part[0][0]}T12:00:00`) + 7 * 86400000);
  if (!index.length || index[0][0] > slack) return null;
  let i = 0;
  let price = index[0][1];
  let units = null;
  let paid = f0;
  const points = [];
  for (const [day, , , flow] of part) {
    while (i < index.length && index[i][0] <= day) price = index[i++][1];
    units = (units ?? v0 / price) + (flow - paid) / price;
    paid = flow;
    if (units < -1e-6) return null;
    points.push([day, units * price]);
  }
  const gain = points.at(-1)[1] - v0 - (paid - f0);
  return { points, gain, pct: invested > 0 ? gain / invested : null };
}
