// Startseite: Übersicht über Depot, Alarme, nächste Termine und Watchlist; darunter die Schnelleinstiege
import { standing, standingDue, standingLater, STEPS } from "./abgleich.js";
import { api, getWatchlist } from "./api.js";
import { trackBrowse } from "./browse.js";
import { NOT_TR_TAG } from "./broker.js";
import * as F from "./format.js";
import { term } from "./glossary.js";
import { introSeen, openIntro } from "./intro.js";
import { amountsHidden, eyeButton, isBasic, isLean } from "./mode.js";
import { isToday, recall, remember, standLine } from "./merken.js";
import { clearRecent, recent } from "./recent.js";
import * as C from "./charts.js";
import { amt, changePill, stockRow } from "./rows.js";
import { depotSeries, RANGES, rangeOf } from "./verlauf.js";
import { backupDue, lastBackup, remindLater, saveBackup } from "./sicherung.js";
import { savedFilters, savedHref } from "./savedfilters.js";
import { attachSearch } from "./search.js";
import { toast } from "./toast.js";
import { tutorialProgress } from "./tutorial.js";
import { presetHref } from "./world.js";

const esc = F.escapeHtml;
const QUOTES_MAX = 100; // Grenze von /api/quotes
const INDEX = "EUNL.DE"; // iShares Core MSCI World, thesaurierend (Kurs enthält die Dividenden), in Euro

// Schnelleinstiege in die Weltauswahl; basic: auch in der Basis-Ansicht
const WORLD_LINKS = [
  ["Europa", "#/welt?kontinent=Europa", true], ["Nordamerika", "#/welt?kontinent=Nordamerika", true], ["Asien", "#/welt?kontinent=Asien"],
  ["Deutschland", "#/welt?land=DE", true], ["DACH", "#/welt?land=DE|AT|CH"],
  ["Kauf-Checkliste", presetHref("Kauf-Checkliste"), true],
  ["Stabil & unterbewertet", presetHref("Stabil & unterbewertet"), true], ["Hohe erwartete Rendite", presetHref("Hohe erwartete Rendite"), true],
  ["Dividenden-Aristokraten", presetHref("Dividenden-Aristokraten"), true], ["Dividendenperlen", presetHref("Dividendenperlen")],
];
const TOOL_LINKS = [["Termine", "#/termine"], ["Vergleich", "#/vergleich"], ["Score-Check", "#/score-check"]];
// Vorschläge, wenn die Watchlist leer ist
const STARTER_PRESETS = ["Kauf-Checkliste", "Stabil & unterbewertet", "Hohe erwartete Rendite", "Dividenden-Aristokraten"];

const loadingLine = (text) => `<p class="muted dash-loading"><span class="spinner inline"></span>${esc(text)}</p>`;

// zuletzt angesehene Aktien als Knöpfe unter der Suche
function recentRow() {
  const list = recent();
  if (!list.length) return "";
  return `<div class="recent-line lean-hide" id="h-recent"><span class="muted">Zuletzt angesehen:</span>
    <span class="recent-row">${list.slice(0, 10).map((r) => `<a class="btn" href="#/aktie/${encodeURIComponent(r.symbol)}" title="${esc(r.symbol)}">${esc(r.name)}</a>`).join("")}</span>
    <button type="button" class="linklike" id="h-recent-clear" title="Liste der zuletzt angesehenen Aktien leeren">leeren</button></div>`;
}

export async function renderHome(root, isCurrent) {
  const tut = tutorialProgress();
  const basic = isBasic();
  const pick = (links) => links.filter(([, , b]) => b || !basic);
  const mine = savedFilters();
  root.innerHTML = `<div class="home">
    <section class="home-head lean-hide">
      <div>
        <h1>Übersicht</h1>
        <p class="secondary">Depot, Alarme, Termine und Watchlist auf einen Blick. Neue Kandidaten finden Sie in der Weltauswahl.</p>
      </div>
      <div class="search">
        <input id="hero-search" type="search" placeholder="Aktie suchen: Name, Ticker oder ISIN, z. B. Allianz, AAPL, SAP.DE" autocomplete="off" aria-label="Aktie suchen">
        <ul id="hero-results" class="search-results" role="listbox" hidden></ul>
      </div>
    </section>
    ${recentRow()}
    ${tut.done < tut.total ? `<section class="card tut-teaser lean-hide" style="margin-top:16px">
      <div><h2>${tut.done ? "Tutorial fortsetzen" : "Neu hier? Das Tutorial"}</h2>
        <p class="secondary" style="margin:6px 0 0">In fünf Lektionen führt Sie das Tool durch die eigenen Seiten und zeigt, wie Sie Schritt für Schritt
          Aktien finden, die sich als Investition lohnen könnten.${tut.done ? ` ${tut.done} von ${tut.total} Lektionen geschafft.` : ""}</p></div>
      <div class="preset-row" style="margin-top:0"><a class="btn primary" href="#/tutorial">${tut.done ? "Weitermachen" : "Tutorial starten"}</a>
        ${tut.done ? '<a class="btn" href="#/tutorial?neu=1">Von vorn beginnen</a>' : ""}</div>
    </section>` : ""}
    <h1 class="lean-only">Übersicht</h1>
    <div class="grid three dash" style="margin-top:16px">
      <section class="card" id="h-depot"><div class="chart-title"><h2>Depot</h2>${eyeButton()}<a href="#/depot">Öffnen →</a></div>${loadingLine("Lade Kurse …")}</section>
      <section class="card" id="h-alerts"><div class="chart-title"><h2>Alarme</h2><a href="#/alarme">Alle Alarme →</a></div>${loadingLine("Lade …")}</section>
      <section class="card" id="h-dates"><div class="chart-title"><h2>Nächste Termine</h2><a href="#/termine">Alle Termine →</a></div>${loadingLine("Lade …")}</section>
    </div>
    <section class="card lean-only" id="h-movers" hidden></section>
    <section class="card lean-only" id="h-backup" hidden></section>
    <section class="card" id="h-watch" style="margin-top:12px">
      <div class="chart-title"><h2>Watchlist</h2><a href="#/watchlist"><span class="lean-hide">Mit allen Kennzahlen öffnen</span><span class="lean-only">Alle</span> →</a></div>
      <div id="h-watch-body">${loadingLine("Lade Kurse …")}</div>
    </section>
    <div class="home-more ${basic ? "" : "grid two"}" style="margin-top:12px">
      <section class="card">
        <h2>Weltauswahl</h2>
        <p class="secondary lean-hide" style="margin-top:6px">Rund 6.000 große Aktien weltweit, nach Region, Sektor und Kennzahlen filterbar.</p>
        <div class="preset-row">
          <a class="btn primary" href="#/welt">Alle Aktien</a>
          ${pick(WORLD_LINKS).map(([l, h]) => `<a class="btn" href="${esc(h)}">${esc(l)}</a>`).join("")}
        </div>
        ${mine.length ? `<p class="dash-sub" style="margin-top:12px">Meine Filter</p>
          <div class="preset-row" style="margin-top:4px">${mine.map((f) => `<a class="btn" href="${esc(savedHref(f))}">★ ${esc(f.name)}</a>`).join("")}</div>` : ""}
      </section>
      ${basic ? "" : `<section class="card lean-hide">
        <h2>Screener und Werkzeuge</h2>
        <p class="secondary" style="margin-top:6px">Kennzahlen für ganze Listen laden, Aktien vergleichen und prüfen, ob die Scores Rendite bringen.</p>
        <div id="preset-row" class="preset-row"></div>
        <div class="preset-row">${TOOL_LINKS.map(([l, h]) => `<a class="btn" href="${h}">${l}</a>`).join("")}</div>
      </section>`}
    </div></div>`;
  // erst fokussieren, dann die Suche anhängen: so klappt die Liste „Zuletzt angesehen“ nicht ungefragt auf
  // nicht auf Touch-Geräten: dort klappt sonst beim Öffnen die Tastatur auf
  if (!window.matchMedia("(pointer: coarse)").matches) root.querySelector("#hero-search").focus();
  attachSearch(root.querySelector("#hero-search"), root.querySelector("#hero-results"));
  const $ = (s) => root.querySelector(s);
  $("#h-recent-clear")?.addEventListener("click", () => { clearRecent(); $("#h-recent").remove(); });

  if (!basic) {
    api.presets().then((presets) => {
      if (!isCurrent()) return;
      $("#preset-row").innerHTML = [...Object.keys(presets), "Eigene Liste"]
        .map((name) => `<a class="btn" href="#/screener?list=${encodeURIComponent(name)}">${esc(name)}</a>`).join("");
    }).catch(() => {});
  }

  let watch, lots, alerts;
  try {
    [watch, lots, alerts] = await Promise.all([getWatchlist(), api.depot(), api.alerts().catch(() => null)]);
  } catch (e) {
    if (isCurrent()) $("#h-watch-body").innerHTML = `<p class="bad">${esc(e.message)}</p>`;
    return;
  }
  if (!isCurrent()) return;
  paintAlerts($("#h-alerts"), alerts);

  const depotSyms = [...new Set(lots.map((l) => l.symbol))];
  const symbols = [...new Set([...depotSyms, ...watch])];
  // Kurse (inkl. Termine) und Kennzahlen der Weltauswahl je eine Sammelabfrage: schnell, ohne einzelne Profile zu laden
  const wanted = isLean() && lots.length ? [...new Set([INDEX, ...symbols])].slice(0, QUOTES_MAX) : symbols.slice(0, QUOTES_MAX);
  const show = (live, worldRows, stand, history) => {
    const movers = paintDepot(emptied($("#h-depot")), lots, live, worldRows, stand);
    if (isLean() && lots.length) {
      paintMovers($("#h-movers"), !stand || isToday(stand.at) ? movers : []);
      paintCurve($("#h-curve"), lots, live, isCurrent, history);
    }
    paintDates(emptied($("#h-dates")), symbols, live, worldRows, new Set(depotSyms));
    paintWatch($("#h-watch-body"), [...watch], live, worldRows);
  };
  // Handy: zuerst der zuletzt geladene Stand (mit Uhrzeit), die neuen Kurse ersetzen ihn
  const spanSyms = isLean() && lots.length ? await curveSymbols() : [];
  const old = isLean() && symbols.length ? recall("kurse", wanted) : null;
  const oldWorld = old ? recall("welt", symbols).data : {};
  const known = old && !depotSyms.some((s) => old.missing.includes(s)) && Object.keys(old.data).length > 0;
  const asMap = (rows) => new Map(rows.map((q) => [q.symbol, q]));
  if (known) show(asMap(Object.values(old.data)), oldWorld, { at: old.at, state: "busy" }, recall("verlauf", spanSyms).data);
  if (isLean() && !lots.length && !watch.size && !introSeen()) openIntro();
  if (isLean() && lots.length) { if (standingDue()) paintStanding($("#h-backup")); else paintBackup($("#h-backup")); }
  // Verläufe ändern sich nur einmal am Tag; der heutige Kurs kommt aus den Kursen
  const oldHistory = recall("verlauf", spanSyms);
  const stale = !spanSyms.length ? [] : oldHistory.missing.length || Date.now() - oldHistory.at > 3600000 || !isToday(oldHistory.at) ? spanSyms : [];
  const historyLoad = stale.length ? api.priceHistory(stale).then((h) => { remember("verlauf", h); return h; }).catch(() => null) : Promise.resolve(oldHistory.data);
  const [quotes, worldRows] = await Promise.all([
    symbols.length ? api.quotes(wanted).catch(() => null) : [],
    symbols.length ? api.worldStocks(symbols).catch(() => null) : {},
  ]);
  if (!isCurrent()) return;
  const fresh = quotes?.length > 0;
  if (fresh && isLean()) remember("kurse", Object.fromEntries(quotes.map((q) => [q.symbol, q])));
  if (worldRows && isLean()) remember("welt", worldRows);
  const live = !fresh && known ? asMap(Object.values(old.data)) : asMap(quotes || []);
  const rows = worldRows || oldWorld;
  const stand = !isLean() || !symbols.length ? null : fresh ? { at: Date.now(), state: "ok" } : known ? { at: old.at, state: "failed" } : null;
  show(live, rows, stand, stale.length ? oldHistory.data : await historyLoad);
  if (!stale.length) return;
  const history = await historyLoad;
  if (isCurrent()) paintCurve($("#h-curve"), lots, live, isCurrent, history || oldHistory.data, true);
}

// Karte bis auf die Überschrift leeren; die Zeichenfunktionen ersetzen den Platzhalter
function emptied(card) {
  C.unmountWithin(card);
  while (card.lastElementChild && !card.lastElementChild.matches(".chart-title")) card.lastElementChild.remove();
  card.insertAdjacentHTML("beforeend", loadingLine("Lade Kurse …"));
  return card;
}

// Ticker für die Wertkurve: Aktien im Depot zuerst, falls die Abfrage an ihre Grenze kommt, dann verkaufte
async function curveSymbols() {
  const spans = await api.depotSpans();
  spans.sort((a, b) => Boolean(a.to) - Boolean(b.to));
  return [...new Set([INDEX, ...spans.map((l) => l.symbol)])].slice(0, QUOTES_MAX);
}

// ---------------------------------------------------------------- Handy: Wertkurve des Depots mit Zeiträumen
const RANGE_KEY = "handyZeitraum";
const RANGE_TEXT = { "1W": "in 1 Woche", "1M": "in 1 Monat", "6M": "in 6 Monaten", "1J": "in 1 Jahr", Max: "insgesamt" };
const VERSUS_KEY = "handyVergleichslinie";
// history: bisher bekannte Verläufe; final: mehr kommt nicht (sonst bleibt der Platz bis dahin frei)
async function paintCurve(box, lots, live, isCurrent, history, final = false) {
  if (!box) return;
  const seg = (range) => `<div class="segmented range-seg" role="group" aria-label="Zeitraum">${RANGES.map(([k]) =>
    `<button type="button" data-range="${k}" aria-pressed="${k === range}">${k}</button>`).join("")}</div>`;
  let range = "1J";
  try { if (RANGE_TEXT[localStorage.getItem(RANGE_KEY)]) range = localStorage.getItem(RANGE_KEY); } catch (e) { /* nur Komfort */ }
  let versus = "msci";
  try { if (localStorage.getItem(VERSUS_KEY) === "cost") versus = "cost"; } catch (e) { /* nur Komfort */ }
  const [spans, dividends] = await Promise.all([api.depotSpans(), api.depotDividends()]);
  if (!isCurrent() || !box.isConnected) return;
  if (!Object.keys(history).length) {
    if (final) box.innerHTML = '<p class="muted dash-note">Der Verlauf ist gerade nicht verfügbar.</p>';
    return;
  }
  if (!final && spans.some((l) => !l.to && !history[l.symbol])) return; // für neue Aktien fehlt der Verlauf noch
  C.unmountWithin(box);
  const eur = (l) => (l.currency === "EUR" ? 1 : live.get(l.symbol)?.eur_rate ?? 1);
  const prices = new Map([...live].filter(([, q]) => q.currency === "EUR" && F.isNum(q.price)).map(([s, q]) => [s, q.price]));
  const { points, missing } = depotSeries(spans.map((l) => ({ ...l, cost: l.cost * eur(l) })), history, prices, Date.now(), dividends);
  const index = [...(history[INDEX] || [])];
  if (index.length && prices.has(INDEX)) index.push([new Date().toLocaleDateString("sv-SE"), prices.get(INDEX)]);
  if (points.length < 2) {
    box.innerHTML = '<p class="muted dash-note">Für die Kurve gibt es noch keine Kursverläufe.</p>';
    return;
  }
  box.innerHTML = `<p class="curve-sum" id="h-gain" aria-live="polite"></p><p class="curve-sum" id="h-msci" aria-live="polite"></p><div class="curve" id="h-chart" role="img"></div>
    ${seg(range)}
    <div class="curve-key"><span class="k-line">Ihr Depot</span>
      <div class="segmented" id="h-versus" role="group" aria-label="Vergleichslinie">${[["msci", "MSCI World"], ["cost", "Kaufwert"]].map(([k, l]) =>
        `<button type="button" data-versus="${k}" aria-pressed="${k === versus}">${l}</button>`).join("")}</div></div>
    <p class="muted dash-note" id="h-curve-note"></p>`;
  const how = `${spans.some((l) => l.to) ? "Mit Verkäufen" : "Nur Aktien im Depot"}${dividends.length ? " und erhaltenen Dividenden, ohne Gebühren" : ", ohne Dividenden und Gebühren"}.${
    missing.length ? ` Ohne Verlauf: ${esc(missing.join(", "))}.` : ""}`;
  // upto: nur bis zu diesem Tag (Kurve abfahren)
  const cut = (upto = null) => rangeOf(upto ? points.filter(([d]) => d <= upto) : points, RANGES.find(([k]) => k === range)[1], Date.now(), index);
  const build = (t) => {
    const { points: pts, index: msci } = cut();
    const at = (i, pts_ = pts) => pts_.map((p) => [Date.parse(`${p[0]}T12:00:00`), Math.round(p[i] * 100) / 100]);
    const span = pts.length > 1 ? (at(1).at(-1)[0] - at(1)[0][0]) / 86400000 : 0;
    const axis = C.timeAxis(t, span / 365);
    const short = (v) => new Date(v).toLocaleDateString("de-DE", { day: "numeric", month: "short" });
    return {
      ...C.base(t), legend: { show: false }, grid: { left: 18, right: 6, top: 10, bottom: 2, containLabel: true },
      tooltip: { ...C.base(t).tooltip, formatter: C.timeTooltip((v) => (amountsHidden() ? "••••" : F.money(v, "€"))) },
      xAxis: { ...axis, axisLine: { show: false }, splitNumber: 3, axisLabel: { ...axis.axisLabel, alignMinLabel: "left", alignMaxLabel: "right", ...(span < 100 ? { formatter: short } : {}) } },
      yAxis: C.valueAxis(t, { position: "right", splitNumber: 3, ...(amountsHidden() ? { axisLabel: { show: false } } : {}) }),
      series: [
        C.line("Ihr Depot", at(1), t.series[0], { areaStyle: { opacity: 0.1, color: t.series[0] } }),
        versus === "msci" && msci ? C.line("MSCI World", at(1, msci.points), t.series[1])
          : C.line("Kaufwert", at(2), t.muted, { step: "end", lineStyle: { width: 1.5, type: "dashed", color: t.muted } }),
      ],
    };
  };
  const sum = (upto = null) => {
    const { gain, pct, index: msci } = cut(upto);
    const when = upto ? `bis ${F.date(upto)}` : RANGE_TEXT[range];
    box.querySelectorAll(".curve-sum").forEach((x) => x.setAttribute("aria-live", upto ? "off" : "polite"));
    const money = (x) => amt(`${x >= 0 ? "+" : "−"}${F.big(Math.abs(x), "€")}`);
    box.querySelector("#h-gain").innerHTML = `${changePill(pct)} <span>${money(gain)} ${when}</span>`;
    const vs = box.querySelector("#h-msci");
    vs.hidden = versus !== "msci";
    const lead = msci && F.isNum(pct) ? (Math.round(pct * 1000) - Math.round(msci.pct * 1000)) / 10 : null;
    vs.innerHTML = msci ? `${changePill(msci.pct)} <span>${money(msci.gain)} im MSCI World${lead == null ? "" : lead === 0 ? " · gleichauf" : ` · Sie liegen ${F.num(Math.abs(lead), 1)} Punkte ${lead > 0 ? "vorn" : "zurück"}`}</span>`
      : "<span>Für diesen Zeitraum ist kein Vergleich mit dem MSCI World möglich.</span>";
    if (upto) return;
    box.dataset.versus = versus === "msci" && msci ? "msci" : "cost";
    box.querySelector("#h-curve-note").innerHTML = `${how}${versus === "msci" && msci ? " MSCI World: dasselbe Geld zu denselben Zeitpunkten im ETF iShares Core MSCI World, mit Dividenden." : ""}`;
    box.querySelector("#h-chart").setAttribute("aria-label", `Wertentwicklung des Depots ${RANGE_TEXT[range]}: ${F.signedPct(pct, 1)}`);
  };
  sum();
  const chartEl = box.querySelector("#h-chart");
  const chart = C.mount(chartEl, build);
  C.track(chart, chartEl, (at) => sum(at == null ? null : new Date(at).toLocaleDateString("sv-SE")));
  const onAmounts = () => { if (isCurrent() && chartEl.isConnected) chart.update(); else document.removeEventListener("amounts-changed", onAmounts); };
  document.addEventListener("amounts-changed", onAmounts);
  box.querySelector(".range-seg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-range]");
    if (!b) return;
    range = b.dataset.range;
    try { localStorage.setItem(RANGE_KEY, range); } catch (err) { /* nur Komfort */ }
    box.querySelectorAll("[data-range]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    sum();
    chart.update();
  });
  box.querySelector("#h-versus").addEventListener("click", (e) => {
    const b = e.target.closest("[data-versus]");
    if (!b) return;
    versus = b.dataset.versus;
    try { localStorage.setItem(VERSUS_KEY, versus); } catch (err) { /* nur Komfort */ }
    box.querySelectorAll("[data-versus]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    sum();
    chart.update();
  });
}

// ---------------------------------------------------------------- Handy: an einen neuen Export von Trade Republic erinnern
function paintStanding(card) {
  const days = Math.floor((Date.now() - standing().at) / 86400000);
  card.innerHTML = `<h2>Depot aktualisieren</h2>
    <p class="secondary" style="margin:6px 0 0">Die Daten aus Trade Republic sind ${days} Tage alt. Neue Käufe, Verkäufe und Dividenden kommen mit einem neuen Export dazu.</p>
    <details class="overall"><summary><span>So geht’s</span></summary>${STEPS.replace("Hier auf", "Im Depot auf")}</details>
    <div class="preset-row"><a class="btn primary" href="#/depot">Zum Depot</a><button type="button" class="btn" data-later>Später</button></div>`;
  card.hidden = false;
  card.querySelector("[data-later]").addEventListener("click", () => { standingLater(); card.hidden = true; });
}

// ---------------------------------------------------------------- Handy: ans Sichern erinnern (das Depot liegt nur auf diesem Gerät)
function paintBackup(card) {
  if (!backupDue()) return;
  const last = lastBackup();
  card.innerHTML = `<h2>Depot sichern</h2>
    <p class="secondary" style="margin:6px 0 0">${last ? `Seit der letzten Sicherung am ${new Date(last).toLocaleDateString("de-DE")} hat sich etwas geändert.`
      : "Ihr Depot liegt nur auf diesem Gerät. Eine Sicherungsdatei schützt es, falls das Handy verloren geht."}</p>
    <div class="preset-row"><button type="button" class="btn primary" data-backup="save">Jetzt sichern</button><button type="button" class="btn" data-backup="later">Später</button></div>`;
  card.hidden = false;
  card.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-backup]")?.dataset.backup;
    if (!act) return;
    if (act === "later") remindLater();
    else if (!(await saveBackup())) return;
    else toast("Depot gesichert. Bewahren Sie die Datei außerhalb dieses Handys auf.", { kind: "good" });
    card.hidden = true;
  });
}

// ---------------------------------------------------------------- Handy: größte Gewinner und Verlierer des Tages im Depot
function paintMovers(card, movers) {
  const list = movers.filter((m) => F.isNum(m.change) && Math.abs(m.change) >= 0.0005).sort((a, b) => b.change - a.change);
  const up = list.filter((m) => m.change > 0).slice(0, 3);
  const down = list.filter((m) => m.change < 0).slice(-3).reverse();
  card.hidden = !list.length;
  if (!list.length) return;
  const rows = (title, items) => (items.length ? `<p class="dash-sub">${title}</p><div class="srows">${items.map((m) => stockRow({ symbol: m.sym, name: m.name,
    subHtml: `${amt(`${m.dayEur >= 0 ? "+" : "−"}${F.money(Math.abs(m.dayEur), "€")}`)} im Depot`, value: F.money(m.price, "€"), change: m.change })).join("")}</div>` : "");
  card.innerHTML = `<div class="chart-title"><h2>Heute im Depot</h2><a href="#/depot">Alle →</a></div>${rows("Gewinner", up)}${rows("Verlierer", down)}`;
}

// ---------------------------------------------------------------- Depot: Wert, Veränderung heute und seit Kauf
function paintDepot(card, lots, live, worldRows, stand) {
  const body = card.querySelector(".dash-loading") || card.lastElementChild;
  if (!lots.length) {
    body.outerHTML = `<div class="dash-empty"><p class="muted">Noch keine Positionen. Erfassen Sie Ihre Käufe, dann sehen Sie hier jeden Tag
      Wert und Veränderung in Euro.</p><a class="btn primary" href="#/depot">Ersten Kauf erfassen</a></div>`;
    return [];
  }
  const bySym = new Map();
  for (const l of lots) {
    const p = bySym.get(l.symbol) || { sym: l.symbol, shares: 0, lots: [] };
    p.shares += l.shares;
    p.lots.push(l);
    bySym.set(l.symbol, p);
  }
  let value = 0, cost = 0, day = 0, missing = 0;
  const movers = [];
  for (const p of bySym.values()) {
    // Kurse kommen in Euro vom Server; Käufe vor der Euro-Anzeige (ohne "currency") stehen in Kurswährung
    const q = live.get(p.sym);
    if (!q || q.currency !== "EUR" || !F.isNum(q.price)) { missing += 1; continue; }
    const v = p.shares * q.price;
    value += v;
    cost += p.lots.reduce((s, l) => s + l.shares * l.price * (l.currency === "EUR" ? 1 : q.eur_rate ?? 1), 0);
    const dayEur = F.isNum(q.change) ? v - v / (1 + q.change) : 0;
    day += dayEur;
    movers.push({ price: q.price, value: v, shares: p.shares, sym: p.sym, name: worldRows[p.sym]?.name || q.name || p.sym, change: q.change, dayEur });
  }
  const dayPct = value - day ? day / (value - day) : null;
  const pl = value - cost;
  const signedMoney = (x) => `${x >= 0 ? "+" : "−"}${F.big(Math.abs(x), "€")}`;
  const top = movers.filter((m) => F.isNum(m.change)).sort((a, b) => Math.abs(b.dayEur) - Math.abs(a.dayEur)).slice(0, 3);
  body.outerHTML = `
    <div class="dash-big">${amt(F.big(value, "€"))}</div>
    ${standLine(stand)}
    <p class="day-line lean-only">${changePill(dayPct)} <span>${amt(signedMoney(day))} ${!stand || isToday(stand.at) ? "heute" : "am letzten Tag"}</span></p>
    <dl class="dash-list lean-hide">
      <div><dt>heute</dt><dd class="${day >= 0 ? "good" : "bad"}">${signedMoney(day)} (${F.signedPct(dayPct, 1)})</dd></div>
      <div><dt>seit Kauf</dt><dd class="${pl >= 0 ? "good" : "bad"}">${signedMoney(pl)} (${F.signedPct(cost ? pl / cost : null, 1)})</dd></div>
    </dl>
    <div class="lean-only" id="h-curve"><div class="curve curve-wait"></div></div>
    ${top.length ? `<p class="dash-sub lean-hide">Größte Bewegungen heute</p><ul class="dash-rows lean-hide">${top.map((m) => `<li>
      <a href="#/aktie/${encodeURIComponent(m.sym)}">${esc(m.name)}</a>
      <span class="${m.change >= 0 ? "good" : "bad"}">${F.signedPct(m.change, 1)}</span></li>`).join("")}</ul>` : ""}
    <p class="muted dash-note">${bySym.size} ${bySym.size === 1 ? "Position" : "Positionen"}${missing ? `, ${missing} ohne aktuellen Kurs` : ""} · Kurse von Yahoo, verzögert</p>`;
  return movers;
}

// ---------------------------------------------------------------- Alarme: ausgelöste zuerst, ungesehene markiert
function paintAlerts(card, data) {
  const body = card.querySelector(".dash-loading");
  if (!data) { body.outerHTML = '<p class="muted">Alarme nicht verfügbar.</p>'; return; }
  const { alerts, status } = data;
  card.classList.toggle("lean-hide", !status.unseen); // Handy: nur, wenn es etwas Neues gibt
  if (!alerts.length) {
    body.outerHTML = `<div class="dash-empty"><p class="muted">Noch keine Alarme. Ein Alarm meldet sich zum Beispiel, wenn eine Aktie Ihrer
      Watchlist 10 % unter ihren fairen Wert fällt oder die Dividende gekürzt wird.</p><a class="btn primary" href="#/alarme">Alarm anlegen</a></div>`;
    return;
  }
  const fired = alerts.filter((a) => a.triggered).sort((a, b) => b.triggered.localeCompare(a.triggered));
  const checked = status.last_check ? `zuletzt geprüft ${new Date(status.last_check * 1000).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}` : "noch nicht geprüft";
  body.outerHTML = `
    <div class="dash-big">${status.unseen ? `${status.unseen} neu` : fired.length ? "nichts Neues" : "alles ruhig"}</div>
    <p class="dash-sub">${F.int(status.open)} aktiv, ${F.int(fired.length)} ausgelöst · ${checked}</p>
    ${fired.length ? `<ul class="dash-rows alerts">${fired.slice(0, 4).map((a) => `<li class="${a.seen ? "" : "new"}">
      <a href="#/aktie/${encodeURIComponent(a.symbol)}">${esc(a.symbol)}</a>
      <span>${esc((a.message || "").replace(new RegExp(`^${a.symbol.replace(/[.^$*+?()[\]{}|\\]/g, "\\$&")}:\\s*`), ""))}</span>
      <span class="muted">${F.date(a.triggered)}</span></li>`).join("")}</ul>`
      : '<p class="muted dash-note">Keiner Ihrer Alarme hat bisher ausgelöst.</p>'}`;
}

// ---------------------------------------------------------------- Termine: Zahlen und Dividenden-Zahltage der nächsten 60 Tage
function paintDates(card, symbols, live, worldRows, depotSyms) {
  const body = card.querySelector(".dash-loading");
  if (!symbols.length) {
    card.classList.add("lean-hide");
    body.outerHTML = `<div class="dash-empty"><p class="muted">Hier erscheinen die nächsten Quartalszahlen und Dividendentermine der Aktien aus
      Watchlist und Depot. Beide sind noch leer.</p></div>`;
    return;
  }
  const localDay = (ms) => new Date(ms).toLocaleDateString("sv-SE"); // JJJJ-MM-TT in Ortszeit
  const today = localDay(Date.now());
  const until = localDay(Date.now() + 60 * 86400000);
  const events = [];
  for (const sym of symbols) {
    const q = live.get(sym);
    if (!q) continue;
    const name = worldRows[sym]?.name || q.name || sym;
    if (q.earnings_date >= today && q.earnings_date <= until) events.push({ day: q.earnings_date, kind: "Zahlen", sym, name, estimate: q.earnings_estimate });
    if (q.dividend_date >= today && q.dividend_date <= until) events.push({ day: q.dividend_date, kind: "Dividende", sym, name });
  }
  events.sort((a, b) => a.day.localeCompare(b.day));
  const dayLabel = (d) => {
    const n = Math.round((Date.parse(`${d}T12:00:00`) - Date.parse(`${today}T12:00:00`)) / 86400000);
    return n === 0 ? "heute" : n === 1 ? "morgen" : `in ${n} Tagen`;
  };
  card.classList.toggle("lean-hide", !events.length);
  body.outerHTML = events.length ? `
    <ul class="dash-rows dates">${events.slice(0, 6).map((e) => `<li>
      <span class="dash-day" title="${F.date(e.day)}">${F.date(e.day).slice(0, 6)}</span>
      <span class="badge ${e.kind === "Zahlen" ? "neutral" : "good"}">${e.kind}</span>
      <a href="#/aktie/${encodeURIComponent(e.sym)}">${esc(e.name)}</a>${depotSyms.has(e.sym) ? '<span class="tag lean-hide">Depot</span>' : ""}
      <span class="muted"${e.estimate ? ' title="geschätzt"' : ""}>${dayLabel(e.day)}${e.estimate ? '<span class="lean-hide">, geschätzt</span><span class="lean-only"> (ca.)</span>' : ""}</span></li>`).join("")}</ul>
    <p class="muted dash-note">Zahlen und Dividenden-Zahltage laut Yahoo; Ex-Tage stehen unter „Alle Termine“.</p>`
    : '<p class="muted">In den nächsten 60 Tagen sind keine Zahlen- oder Dividendentermine bekannt. Ex-Tage stehen unter „Alle Termine“.</p>';
}

// ---------------------------------------------------------------- Watchlist: Kurs, heute, Scores und fairer Wert aus der Weltauswahl
function paintWatch(body, symbols, live, worldRows) {
  if (!symbols.length) {
    body.innerHTML = `<div class="dash-empty"><p class="muted">Noch leer. Merken Sie sich Kandidaten mit ☆ in der Weltauswahl oder mit
      „Zur Watchlist“ im Aktienprofil. Gute Startpunkte:</p>
      <div class="preset-row" style="margin-top:0">${STARTER_PRESETS.map((n) => `<a class="btn" href="${esc(presetHref(n))}">${esc(n)}</a>`).join("")}</div></div>`;
    return;
  }
  const rows = symbols.map((sym) => ({ sym, q: live.get(sym), w: worldRows[sym] }));
  // die interessantesten zuerst: höchster Abschlag zum fairen Wert, Aktien ohne Wert ans Ende
  rows.sort((a, b) => (a.w?.d_dev ?? 9) - (b.w?.d_dev ?? 9));
  trackBrowse(body, "Watchlist (Übersicht)", () => rows.map(({ sym, q, w }) => [sym, w?.name || q?.name || sym]));
  const dev = (w) => (F.isNum(w?.d_dev)
    ? `<span class="badge ${w.d_dev > 0.3 ? "critical" : w.d_dev > 0.1 ? "serious" : w.d_dev >= -0.1 ? "neutral" : "good"}">${F.signedPct(w.d_dev, 0)}</span>`
    : w?.d_rating ? `<span class="muted" title="${esc(w.d_rating)}">unsicher</span>` : "–");
  const score = (v) => (F.isNum(v) ? `<span class="score-cell"><span class="score-bar" style="--w:${v}%"></span><b>${F.int(v)}</b></span>` : "–");
  const notInWorld = rows.filter((r) => !r.w).length;
  body.innerHTML = `
    <div class="srows lean-only">${rows.slice(0, 8).map(({ sym, q, w }) => stockRow({ symbol: sym, name: w?.name || q?.name, sub: sym,
      value: q ? F.money(q.price, q.currency) : "–", change: q?.change, score: w?.score_total })).join("")}</div>
    <div class="table-scroll lean-hide"><table class="data screener">
      <thead><tr><th>Aktie</th><th>Kurs</th><th>heute</th><th>${term("score_gesamt", "Gesamt-Score")}</th>
        <th>${term("gewinnstabilitaet", "Gewinnstab.")}</th><th>${term("fairer_wert", "vs. fairer Wert")}</th><th>${term("erwartete_rendite", "Erw. Rendite")}</th>
        <th>${term("dividendenrendite", "Div.-Rendite")}</th></tr></thead>
      <tbody>${rows.map(({ sym, q, w }) => `<tr>
        <td class="name"><a href="#/aktie/${encodeURIComponent(sym)}">${esc(w?.name || q?.name || sym)}</a><span class="sym">${esc(sym)}</span>${
          w?.tr === 0 ? `<div class="tags">${NOT_TR_TAG}</div>` : ""}</td>
        <td>${q ? F.money(q.price, q.currency) : "–"}</td>
        <td class="${(q?.change ?? 0) >= 0 ? "good" : "bad"}">${q ? F.signedPct(q.change, 1) : "–"}</td>
        <td>${score(w?.score_total)}</td>
        <td>${F.isNum(w?.d_stab) ? F.stability(w.d_stab) : "–"}</td>
        <td>${dev(w)}</td>
        <td class="${(w?.d_exp ?? 0) >= 0.08 ? "good" : (w?.d_exp ?? 0) < 0 ? "bad" : ""}">${F.signedPct(w?.d_exp, 1)}</td>
        <td>${F.pct(w?.div_yield, 2)}</td></tr>`).join("")}</tbody>
    </table></div>
    <p class="muted dash-note lean-hide">Sortiert nach Abstand zum fairen Wert (Tiefenanalyse der Weltauswahl).${notInWorld
      ? ` ${notInWorld} ${notInWorld === 1 ? "Aktie ist" : "Aktien sind"} nicht in der Weltauswahl; Kennzahlen dazu in der Watchlist.` : ""}</p>`;
}
