// Depot: Positionen erfassen, Wert und Gewinn in Euro, Dividenden nach Steuern, Aufteilung nach Land/Sektor/Währung
import { api, loadSummaries } from "./api.js";
import { trackBrowse } from "./browse.js";
import * as C from "./charts.js";
import { csvNum, downloadCsv, parseCsv, today } from "./csv.js";
import * as F from "./format.js";
import { term } from "./glossary.js";
import { isBasic, isLean } from "./mode.js";
import { avatar, changePill, stockRow, tableToggle } from "./rows.js";
import { attachSearch } from "./search.js";
import { toast } from "./toast.js";
import { ISIN_RE, isTradeRepublic, parseTradeRepublic } from "./traderepublic.js";

const esc = F.escapeHtml;
const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const RING = [["sym", "Aktien"], ["country", "Land"], ["sector", "Sektor"], ["ccy", "Währung"]];
const STRATEGIES = [["earnings_growth", "Gewinnwachstum"], ["dividend_growth", "Dividendenwachstum"], ["dividend_income", "Dividendenertrag"]];

export async function renderDepot(root, params, isCurrent) {
  document.title = "Depot – Aktientool";
  const preset = params.get("neu") || "";
  root.innerHTML = `
    <div class="page-head"><h1>Depot</h1>
      <span class="head-actions lean-only"><button type="button" class="btn primary" id="d-add" aria-expanded="${Boolean(preset)}" aria-controls="d-card">＋ Kauf</button>
        <button type="button" class="btn round" id="d-more" aria-haspopup="menu" aria-expanded="false" aria-label="Weitere Funktionen">⋯</button></span>
      <div class="pop-menu lean-only" id="d-menu" role="menu" hidden>
        <button type="button" role="menuitem" data-view="kaeufe">Käufe bearbeiten</button>
        <button type="button" role="menuitem" data-view="import">Aus CSV übernehmen</button>
        <button type="button" role="menuitem" data-view="info">Woher die Zahlen kommen</button>
      </div></div>
    <p class="secondary" style="max-width:860px;margin-top:6px">Erfassen Sie Ihre Käufe mit Stückzahl und Kaufkurs in Euro (so, wie er in der
      Abrechnung Ihrer Bank steht). Das Tool zeigt Wert und Gewinn in Euro, die erwarteten Dividenden nach Quellen- und Abgeltungsteuer und
      wie sich das Depot auf Länder, Sektoren und Währungen verteilt. Die Daten bleiben in diesem Browser (sichern unter <a href="#/daten">Meine Daten</a>).</p>
    <div class="card lean-fold${preset ? " open" : ""}" id="d-card" style="margin-top:14px">
      <form class="filters" id="depot-form" autocomplete="off">
        <div class="field search" style="max-width:260px"><label for="d-symbol">Aktie (Ticker oder Name)</label>
          <input id="d-symbol" class="wide" required value="${esc(preset)}" placeholder="z. B. ALV.DE">
          <ul id="d-results" class="search-results" role="listbox" hidden></ul></div>
        <div class="field"><label for="d-shares">Stück</label><input id="d-shares" inputmode="decimal" required placeholder="10"></div>
        <div class="field"><label for="d-price">Kaufkurs je Aktie (€)</label><input id="d-price" inputmode="decimal" required placeholder="250,00"></div>
        <div class="field"><label for="d-date">Kaufdatum</label><input id="d-date" type="date" style="width:150px"></div>
        <div class="field"><label for="d-note">Notiz</label><input id="d-note" class="wide" placeholder="optional"></div>
        <button class="btn primary" type="submit">Kauf hinzufügen</button>
        <span class="muted" id="d-msg" style="font-size:13px"></span>
      </form>
    </div>
    <div class="segmented wide lean-only" id="d-tabs" role="group" aria-label="Bereich"><button type="button" data-view="wert" aria-pressed="true">Übersicht</button><button type="button" data-view="dividenden" aria-pressed="false">Dividenden</button></div>
    <button type="button" class="back-btn lean-only" id="d-back" data-view="wert" hidden>‹ Depot</button>
    <div id="depot-body" data-view="wert" style="margin-top:12px"><div class="loading-block"><div class="spinner"></div>Lade Depot …</div></div>`;
  const $ = (s) => root.querySelector(s);
  // Auswahl aus der Suche übernimmt nur den Ticker, statt das Profil zu öffnen
  attachSearch($("#d-symbol"), $("#d-results"), (sym) => { $("#d-symbol").value = sym; $("#d-shares").focus(); });
  if (preset) $("#d-shares").focus();
  // Handy: Das Formular klappt erst über „＋ Kauf“ auf
  const showForm = (on) => {
    $("#d-card").classList.toggle("open", on);
    $("#d-add").setAttribute("aria-expanded", String(on));
  };
  $("#d-add").addEventListener("click", () => {
    const on = !$("#d-card").classList.contains("open");
    showForm(on);
    if (on) $("#d-symbol").focus();
  });

  $("#depot-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const sym = $("#d-symbol").value.trim().toUpperCase();
    // deutsche wie englische Schreibweise („1.234,50“, „1234.5“) annehmen
    const numOrRaw = (v) => F.parseNum(v) ?? v;
    try {
      lots = await api.depotAdd({ symbol: sym, shares: numOrRaw($("#d-shares").value), price: numOrRaw($("#d-price").value),
        date: $("#d-date").value || null, note: $("#d-note").value });
      ["#d-symbol", "#d-shares", "#d-price", "#d-date", "#d-note"].forEach((s) => { $(s).value = ""; });
      $("#d-msg").textContent = "";
      toast(`Kauf ${sym} gespeichert.`, { kind: "good" });
      showForm(false);
      if (!isLean()) $("#d-symbol").focus();
      load();
    } catch (err) { $("#d-msg").textContent = err.message; }
  });

  const body = $("#depot-body");
  // Handy: Das Depot zeigt immer nur einen Bereich (data-v in paintBody, Auswahl in app.css); am Laptop steht alles untereinander
  function showView(view) {
    body.dataset.view = view;
    const side = !["wert", "dividenden"].includes(view);
    $("#d-tabs").hidden = side;
    $("#d-back").hidden = !side;
    $("#d-tabs").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    const box = view === "import" ? body.querySelector("#import-box") : view === "kaeufe" ? body.querySelector("#lots-box") : null;
    if (box) box.open = true;
    showForm(false);
    window.scrollTo(0, 0);
  }
  const menu = (on) => { $("#d-menu").hidden = !on; $("#d-more").setAttribute("aria-expanded", String(on)); };
  root.querySelectorAll("#d-menu [data-view], #d-tabs [data-view], #d-back").forEach((b) => b.addEventListener("click", () => { menu(false); showView(b.dataset.view); }));
  $("#d-more").addEventListener("click", (e) => { e.stopPropagation(); menu($("#d-menu").hidden); });
  const outside = (e) => {
    if (!isCurrent()) { document.removeEventListener("click", outside); return; }
    if (!$("#d-menu").hidden && !e.target.closest("#d-menu")) menu(false);
  };
  document.addEventListener("click", outside);
  let token = 0;
  let lots = [];
  const rows = new Map(); // Kennzahlen je Ticker (bleiben bei Änderungen an den Käufen erhalten)
  const live = new Map(); // aktuelle Kurse je Ticker
  let lotsOpen = false; // „Alle Käufe“ aufgeklappt
  let importOpen = false;
  let editing = null; // Id des Kaufs, der gerade bearbeitet wird
  let shown = []; // Positionen in der angezeigten Reihenfolge (zum Blättern im Profil)

  // Käufe laden; Kurse und Kennzahlen nur für Ticker holen, die noch fehlen (Bearbeiten und Löschen bleiben so schnell)
  async function load() {
    const my = ++token;
    const alive = () => my === token && isCurrent();
    try { lots = await api.depot(); } catch (e) { body.innerHTML = `<div class="error-block">${esc(e.message)}</div>`; return; }
    if (!alive()) return;
    const missing = [...new Set(lots.map((l) => l.symbol))].filter((s) => !rows.has(s));
    if (!missing.length) { paint(); return; }
    if (!body.querySelector(".grid.tiles")) body.innerHTML = '<div class="loading-block"><div class="spinner"></div>Lade Kurse und Kennzahlen …</div>';
    try { for (const q of await api.quotes(missing)) live.set(q.symbol, q); } catch (e) { /* ohne Live-Kurse: Kurse aus dem Profil */ }
    if (alive() && isLean() && live.size) paint(); // Handy: Wert und Positionen sofort, Kennzahlen kommen nach
    const paintLater = debounce(() => alive() && paint(), 200);
    await loadSummaries(missing, (sym, r) => { rows.set(sym, r); paintLater(); }, alive);
    if (!alive()) return;
    paint();
  }

  // Beim Neuzeichnen (Kurse treffen nach und nach ein) bleiben eingefügte Zeilen und Vorschau stehen
  let importText = "";
  function paint() {
    paintBody();
    const area = body.querySelector("#imp-text");
    if (area && importText) { area.value = importText; previewImport(); }
  }
  function paintBody() {
    if (!lots.length) {
      body.innerHTML = `<div class="card" data-v="wert dividenden"><p class="muted">Noch keine Positionen. Erfassen Sie oben Ihren ersten Kauf<span class="lean-only"> über „＋ Kauf“</span>, öffnen Sie ein Aktienprofil
        und klicken Sie auf „＋ Depot“ oder übernehmen Sie Ihre Käufe aus einer Tabelle.</p></div>${importBox()}`;
      return;
    }
    const symbols = [...new Set(lots.map((l) => l.symbol))];
    const positions = symbols.map((sym) => {
      const mine = lots.filter((l) => l.symbol === sym);
      const shares = mine.reduce((s, l) => s + l.shares, 0);
      const r = rows.get(sym);
      const d = r?.status === "ok" ? r.data : null;
      const q = live.get(sym);
      // Kurse kommen in Euro vom Server; ohne Wechselkurs bleibt die Position außen vor
      const eurQuote = q?.currency === "EUR" ? q : null;
      const eurRow = d?.currency === "EUR" ? d : null;
      const price = eurQuote?.price ?? eurRow?.price;
      const ccy = q?.original_currency || d?.original_currency || q?.currency || d?.currency;
      // Käufe vor der Euro-Anzeige (ohne "currency") stehen in Kurswährung: zum heutigen Kurs umgerechnet
      const toEur = q?.eur_rate ?? d?.eur_rate;
      const lotCost = (l) => (l.currency === "EUR" ? l.shares * l.price : toEur ? l.shares * l.price * toEur : null);
      const costs = mine.map(lotCost);
      const cost = costs.every(F.isNum) ? costs.reduce((a, b) => a + b, 0) : null;
      const valueEur = F.isNum(price) ? shares * price : null;
      const divEur = eurRow ? shares * (eurRow.div_ttm || 0) : null;
      return { sym, mine, shares, cost, d, q, price, ccy, valueEur, costEur: cost, divEur,
        divNetEur: divEur != null ? divEur * (d.net_dividend_share ?? 0.73625) : null, status: r?.status, error: r?.error };
    });
    const total = sum(positions.map((p) => p.valueEur));
    const cost = sum(positions.map((p) => (p.valueEur != null ? p.costEur : null)));
    const divGross = sum(positions.map((p) => p.divEur));
    const divNet = sum(positions.map((p) => p.divNetEur));
    const pl = total != null && cost ? total - cost : null;
    const scores = STRATEGIES.map(([k]) => weighted(positions, (p) => p.d?.scores?.[k]));
    // Basis-Ansicht: ohne Bruttodividende und Scores
    const basic = isBasic();
    const tiles = [
      tileHtml("Depotwert", F.big(total, "€"), `${positions.length} Aktien`),
      tileHtml("Gewinn/Verlust", `<span class="${(pl ?? 0) >= 0 ? "good" : "bad"}">${F.big(pl, "€")}</span>`, cost ? F.signedPct(pl / cost, 1) : ""),
      basic ? "" : tileHtml(term("dividendenrendite", "Dividenden p. a."), F.big(divGross, "€"), total ? `Rendite ${F.pct(divGross / total, 2)} · auf Einstand ${F.pct(divGross / cost, 2)}` : ""),
      tileHtml(term("quellensteuer", "Dividenden netto p. a."), F.big(divNet, "€"),
        basic && total ? `Rendite ${F.pct(divNet / total, 2)} nach Quellen- und Abgeltungsteuer` : "nach Quellen- und Abgeltungsteuer"),
      basic ? "" : tileHtml(term("scorecard", "Ø Scores (gewichtet)"), scores.map((s) => (F.isNum(s) ? F.num(s, 1) : "–")).join(" · "), "Gewinn- / Dividendenwachstum / -ertrag"),
    ].join("");
    const sorted = [...positions].sort((a, b) => (b.valueEur ?? -1) - (a.valueEur ?? -1));
    const tableRows = sorted.map((p) => {
      const share = total && p.valueEur != null ? p.valueEur / total : null;
      const plPct = p.valueEur != null && p.cost ? p.valueEur / p.cost - 1 : null;
      const rating = p.d?.rating;
      return `<tr>
        <td class="name"><a href="#/aktie/${encodeURIComponent(p.sym)}">${esc(p.d?.name || p.sym)}</a><span class="sym">${esc(p.sym)}</span></td>
        <td>${F.num(p.shares, p.shares % 1 ? 3 : 0)}</td><td>${F.isNum(p.cost) ? F.money(p.cost / p.shares, "€") : "–"}</td>
        <td>${F.money(p.price, "€")}${p.q ? ` <span class="${p.q.change >= 0 ? "good" : "bad"}" style="font-size:12px">${F.signedPct(p.q.change, 1)}</span>` : ""}</td>
        <td>${F.big(p.valueEur, "€")}</td><td>${F.pct(share, 1)}</td>
        <td class="${(plPct ?? 0) >= 0 ? "good" : "bad"}">${F.signedPct(plPct, 1)}</td>
        <td>${F.big(p.divNetEur, "€")}</td>
        <td>${rating ? `<span class="badge ${rating.status}" title="${esc(rating.label)}">${F.signedPct(p.d.deviation, 0)}</span>` : "–"}</td>
        ${basic ? "" : `<td><span class="chips">${STRATEGIES.map(([k, l]) => { const v = p.d?.scores?.[k]; return `<span class="chip ${v >= 8 ? "hi" : v >= 6 ? "mid" : ""}" title="${l}: ${v ?? "–"}">${v ?? "–"}</span>`; }).join("")}</span></td>`}
      </tr>${p.status === "error" ? `<tr class="failed"><td colspan="${basic ? 9 : 10}" style="text-align:left">${esc(p.sym)}: ${esc(p.error)}</td></tr>` : ""}`;
    }).join("");
    shown = sorted;
    const lotRows = [...lots].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((l) => (l.id === editing ? editRow(l) : lotRow(l))).join("");
    const day = sum(positions.map((p) => (p.valueEur != null && F.isNum(p.q?.change) ? p.valueEur - p.valueEur / (1 + p.q.change) : null)));
    const signed = (x) => (F.isNum(x) ? `${x >= 0 ? "+" : "−"}${F.big(Math.abs(x), "€")}` : "–");
    const line = (label, x, base) => `<div><dt>${label}</dt><dd class="${(x ?? 0) >= 0 ? "good" : "bad"}">${signed(x)}${F.isNum(x) && base ? ` (${F.signedPct(x / base, 1)})` : ""}</dd></div>`;
    body.innerHTML = `
      <section class="card lean-only" data-v="wert">
        <div class="ring-box"><div class="ring" id="ch-ring" role="img" aria-label="Verteilung des Depots"></div>
          <div class="ring-mid"><small>Depotwert</small><b>${F.big(total, "€")}</b>${changePill(cost ? pl / cost : null)}</div></div>
        <dl class="dash-list">${line("heute", day, total != null && day != null ? total - day : null)}${line("seit Kauf", pl, cost)}</dl>
        <div class="segmented wide" id="ring-seg" role="group" aria-label="Verteilung nach">${RING.map(([k, l]) => `<button type="button" data-ring="${k}" aria-pressed="${k === ringKey}">${l}</button>`).join("")}</div>
        <div id="ring-list"></div>
      </section>
      <section class="card lean-only" data-v="wert">
        <h2>Positionen</h2>
        <div class="srows lean-list">${sorted.map((p) => stockRow({ symbol: p.sym, name: p.d?.name || p.q?.name,
          color: colorOf(p.sym), share: total && p.valueEur != null ? p.valueEur / total : null,
          sub: `${shareFmt(p.shares)} Stück${total && p.valueEur != null ? ` · ${F.pct(p.valueEur / total, p.valueEur / total < 0.1 ? 1 : 0)}` : ""}`,
          value: F.big(p.valueEur, "€"), change: p.valueEur != null && p.cost ? p.valueEur / p.cost - 1 : null })).join("")}</div>
        <p class="muted dash-note lean-list">Prozent je Aktie: seit Kauf</p>
        ${tableToggle()}
      </section>
      ${dividendView(positions, total, cost, divNet)}
      <div class="grid tiles lean-hide">${tiles}</div>
      <div class="card table-scroll lean-table" data-v="wert" style="margin-top:12px;padding:8px 8px 4px">
        <table class="data screener"><thead><tr><th>Aktie</th><th>Stück</th><th>Ø Kaufkurs</th><th>Kurs</th><th>Wert</th><th>Anteil</th><th>G/V</th>
          <th>${term("quellensteuer", "Div. netto p. a.")}</th><th>${term("fairer_wert", "vs. fairer Wert")}</th>${basic ? "" : `<th>${term("scorecard", "Scores")}</th>`}</tr></thead>
          <tbody id="pos-rows">${tableRows}</tbody></table>
      </div>
      <div class="grid two" data-v="dividenden" style="margin-top:12px">
        <div class="card"><div class="chart-title"><h3>Dividenden nach Monaten (netto, erwartet)</h3><span class="muted lean-hide">in €, nach den Ex-Tagen der letzten 12 Monate (Zahlung meist wenige Wochen danach)</span></div><div class="chart small" id="ch-months"></div></div>
        <div class="card lean-hide"><div class="chart-title"><h3>Aufteilung</h3>
          <div class="segmented" id="alloc-seg" role="group" aria-label="Aufteilung nach"><button type="button" data-k="country" aria-pressed="true">Land</button><button type="button" data-k="sector" aria-pressed="false">Sektor</button><button type="button" data-k="ccy" aria-pressed="false">Währung</button></div></div>
          <div class="chart small" id="ch-alloc"></div></div>
      </div>
      <details class="table-view card" id="lots-box" data-v="kaeufe" style="margin-top:12px" ${lotsOpen ? "open" : ""}><summary>Alle Käufe (${lots.length}) – bearbeiten, löschen, als CSV sichern</summary>
        <div class="toolbar" style="margin:10px 0 4px"><span class="muted" style="font-size:13px">Tippfehler korrigieren Sie mit „bearbeiten“; gelöschte Käufe lassen sich in der Meldung zurückholen.</span>
          <span class="spacer"></span><button class="btn small" type="button" id="lots-csv" title="Alle Käufe als CSV-Datei; lässt sich unten wieder importieren">Als CSV sichern</button></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>Aktie</th><th>Datum</th><th>Stück</th><th>Kaufkurs</th><th style="text-align:left">Notiz</th><th></th></tr></thead>
        <tbody>${lotRows}</tbody></table></div></details>
      ${importBox()}
      <p class="muted" data-v="info" style="font-size:13px;margin-top:10px">Kurse: Yahoo Finance (verzögert), Umrechnung in Euro zum aktuellen Wechselkurs; die Veränderung heute enthält die Bewegung des Wechselkurses. Dividenden: Zahlungen der
        letzten 12 Monate, fortgeschrieben; Steuern laut quellensteuer.json (ohne Kirchensteuer und Sparerpauschbetrag).</p>`;
    charts(body, positions, total);
    if (isLean()) ring(sorted, total);
    body.querySelector(`tr[data-lot="${CSS.escape(editing || "")}"] [data-f="shares"]`)?.select();
  }

  // ---- Handy: Ring mit der Verteilung. Bis zu sieben Farben in fester Reihenfolge, der Rest grau als „Weitere“
  let ringKey = "sym";
  const paletteFor = (n) => (n <= 7 ? n : 6);
  const slot = (i, n) => (i < paletteFor(n) ? `var(--series-${i + 1})` : "var(--text-muted)");
  function colorOf(sym) {
    const list = shown.filter((p) => p.valueEur != null);
    const i = list.findIndex((p) => p.sym === sym);
    return i < 0 ? "var(--text-muted)" : slot(i, list.length);
  }
  function ring(sorted, total) {
    const el = body.querySelector("#ch-ring");
    if (!el || !total) return;
    const groups = () => {
      const m = new Map();
      for (const p of sorted) {
        if (p.valueEur == null) continue;
        const k = ringKey === "sym" ? p.d?.name || p.q?.name || p.sym : ringKey === "ccy" ? p.ccy || "?" : p.d?.[ringKey] || (p.status ? "unbekannt" : "wird geladen");
        const id = ringKey === "sym" ? p.sym : k;
        m.set(id, { name: k, value: (m.get(id)?.value || 0) + p.valueEur });
      }
      const all = [...m.values()].sort((a, b) => b.value - a.value);
      const n = paletteFor(all.length);
      const rest = all.slice(n).reduce((s, g) => s + g.value, 0);
      return rest ? [...all.slice(0, n), { name: "Weitere", value: rest, rest: true }] : all;
    };
    const build = (t) => ({
      backgroundColor: "transparent", animation: false,
      tooltip: { ...C.base(t).tooltip, trigger: "item", formatter: (p) => `${esc(p.name)}<br><b>${F.big(p.value, "€")}</b> · ${F.pct(p.value / total, 1)}` },
      series: [{ type: "pie", radius: ["80%", "97%"], label: { show: false }, emphasis: { scale: false },
        itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 4 },
        data: groups().map((g, i) => ({ name: g.name, value: g.value, itemStyle: { color: g.rest ? t.muted : t.series[i] } })) }],
    });
    const list = () => {
      // nach Aktien übernehmen die Positionen darunter die Legende (gleiche Farben)
      body.querySelector("#ring-list").innerHTML = ringKey === "sym" ? "" : `<ul class="ring-list">${groups().map((g, i) => `<li>
        <span>${esc(g.name)}</span><b>${F.pct(g.value / total, 1)}</b><i class="share-bar" style="--w:${(g.value / total * 100).toFixed(1)}%;--c:${g.rest ? "var(--text-muted)" : `var(--series-${i + 1})`}"></i></li>`).join("")}</ul>`;
    };
    const chart = C.mount(el, build);
    list();
    body.querySelector("#ring-seg").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ring]");
      if (!b) return;
      ringKey = b.dataset.ring;
      body.querySelectorAll("[data-ring]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      chart.update();
      list();
    });
  }

  // ---- Handy: Dividenden mit den nächsten Zahlungen. Beträge geschätzt aus den Zahlungen der letzten 12 Monate
  function dividendView(positions, total, cost, divNet) {
    const now = new Date().toLocaleDateString("sv-SE");
    const name = (p) => p.d?.name || p.q?.name || p.sym;
    const payers = positions.filter((p) => p.divNetEur > 0).sort((a, b) => b.divNetEur - a.divNetEur);
    const next = positions.map((p) => ({ p, day: [p.q?.dividend_date, p.d?.dividend_pay_date].filter((d) => d >= now).sort()[0] }))
      .filter((x) => x.day).sort((a, b) => a.day.localeCompare(b.day));
    const row = (p, sub, value, small) => `<a class="srow" href="#/aktie/${encodeURIComponent(p.sym)}">${avatar(p.sym, name(p), colorOf(p.sym))}
      <span class="srow-main"><b>${esc(name(p))}</b><small>${sub}</small></span><span class="srow-val"><b>${value}</b><small>${small}</small></span></a>`;
    const kpi = (label, value) => `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div></div>`;
    const loading = positions.some((p) => !p.status);
    return `<div class="grid tiles lean-only" data-v="dividenden">
        ${kpi("Netto pro Jahr", F.big(divNet, "€"))}${kpi("Ø pro Monat", F.big(divNet == null ? null : divNet / 12, "€"))}
        ${kpi("Rendite netto", F.pct(total ? divNet / total : null, 2))}${kpi("Auf Kaufwert", F.pct(cost ? divNet / cost : null, 2))}</div>
      <section class="card lean-only" data-v="dividenden"><h2>Nächste Zahlungen</h2>
        ${next.length ? `<div class="srows">${next.map(({ p, day }) => row(p, F.date(day),
          p.divNetEur > 0 && p.d?.div_payment_months?.length ? `ca. ${F.money(p.divNetEur / p.d.div_payment_months.length, "€")}` : "–", "netto")).join("")}</div>`
          : `<p class="muted">${loading ? "Lade Dividenden …" : "Zurzeit ist kein Zahltag angekündigt. Wann üblicherweise etwas kommt, zeigt das Diagramm unten."}</p>`}</section>
      ${payers.length ? `<section class="card lean-only" data-v="dividenden"><h2>Pro Jahr je Aktie</h2><div class="srows">${payers.map((p) => row(p,
        p.valueEur ? `${F.pct(p.divNetEur / p.valueEur, 2)} netto` : "", F.money(p.divNetEur, "€"), divNet ? `${F.pct(p.divNetEur / divNet, 0)} der Summe` : "")).join("")}</div></section>` : ""}`;
  }

  // ---- Käufe: Zeile, Bearbeiten-Zeile, Speichern, Löschen mit „Rückgängig“
  const shareFmt = (x) => F.num(x, x % 1 ? 3 : 0);
  const plain = (x) => String(x).replace(".", ","); // Zahl zum Bearbeiten, ohne Tausenderpunkte
  function lotRow(l) {
    return `<tr data-lot="${esc(l.id)}"><td>${esc(l.symbol)}</td><td>${F.date(l.date)}</td>
      <td>${shareFmt(l.shares)}</td><td>${F.money(l.price, l.currency === "EUR" ? "€" : "")}</td><td style="text-align:left">${esc(l.note || "")}</td>
      <td><button class="linklike" data-edit="${esc(l.id)}" type="button">bearbeiten</button> · <button class="linklike" data-del="${esc(l.id)}" type="button">löschen</button></td></tr>`;
  }
  function editRow(l) {
    return `<tr data-lot="${esc(l.id)}" class="editing"><td>${esc(l.symbol)}</td>
      <td><input class="cell" type="date" data-f="date" value="${esc(l.date || "")}" aria-label="Kaufdatum"></td>
      <td><input class="cell" inputmode="decimal" data-f="shares" value="${esc(plain(l.shares))}" aria-label="Stück"></td>
      <td><input class="cell" inputmode="decimal" data-f="price" value="${esc(plain(l.price))}" aria-label="Kaufkurs ${l.currency === "EUR" ? "in €" : "in Kurswährung"}"></td>
      <td style="text-align:left"><input class="cell note" data-f="note" value="${esc(l.note || "")}" aria-label="Notiz"></td>
      <td><button class="btn small primary" data-save="${esc(l.id)}" type="button">Speichern</button> <button class="linklike" data-cancel type="button">Abbrechen</button></td></tr>`;
  }
  async function saveEdit(id) {
    const tr = body.querySelector(`tr[data-lot="${CSS.escape(id)}"]`);
    const v = (f) => tr.querySelector(`[data-f="${f}"]`).value;
    const shares = F.parseNum(v("shares"));
    const price = F.parseNum(v("price"));
    if (!(shares > 0) || !(price > 0)) { toast("Stück und Kaufkurs müssen Zahlen größer als 0 sein.", { kind: "bad" }); return; }
    try {
      lots = await api.depotUpdate(id, { shares, price, date: v("date") || null, note: v("note") });
      editing = null;
      paint();
      toast("Kauf geändert.", { kind: "good" });
    } catch (err) { toast(err.message, { kind: "bad" }); }
  }
  async function removeLot(id) {
    const lot = lots.find((l) => l.id === id);
    if (!lot) return;
    try { lots = await api.depotRemove(id); } catch (err) { toast(err.message, { kind: "bad" }); return; }
    paint();
    toast(`Kauf ${lot.symbol} (${shareFmt(lot.shares)} Stück${lot.date ? ` vom ${F.date(lot.date)}` : ""}) gelöscht.`, {
      action: "Rückgängig",
      onAction: async () => { lots = await api.depotRestore(lot); if (isCurrent()) paint(); },
    });
  }

  // ---- CSV: Sichern und Importieren (Ticker; Stück; Kaufkurs; Datum; Notiz)
  function exportLots() {
    const header = ["Ticker", "Stück", "Kaufkurs", "Datum", "Notiz", "Währung"];
    const out = [...lots].sort((a, b) => (a.date || "").localeCompare(b.date || "")).map((l) => [l.symbol, csvNum(l.shares, 6), csvNum(l.price, 6),
      l.date ? F.date(l.date) : "", l.note || "", l.currency === "EUR" ? "EUR" : "Kurswährung"]);
    downloadCsv(`depot-kaeufe-${today()}.csv`, header, out);
    toast(`${F.int(out.length)} Käufe als CSV gespeichert (Ordner „Downloads“).`, { kind: "good" });
  }
  function importBox() {
    return `<details class="card import-box" id="import-box" data-v="import${lots.length ? "" : " wert"}" style="margin-top:12px" ${importOpen ? "open" : ""}><summary>Käufe aus Trade Republic oder einer Tabelle übernehmen (CSV)</summary>
      <p class="secondary" style="font-size:14px;margin:10px 0 0"><b>Trade Republic:</b> den Transaktionsexport unverändert als Datei wählen. Verkäufe werden
        abgezogen, Kartenzahlungen, Zinsen und Dividenden übersprungen.</p>
      <p class="secondary" style="font-size:14px;margin:10px 0 8px"><b>Eigene Tabelle:</b> eine Zeile je Kauf: <b>Ticker oder ISIN; Stück; Kaufkurs in €; Datum; Notiz</b> – Datum und Notiz
        dürfen fehlen. Getrennt durch Semikolon, Komma oder Tab (aus Excel kopiert); eine Kopfzeile wird erkannt. Datum als 15.03.2024 oder 2024-03-15.</p>
      <textarea id="imp-text" spellcheck="false" placeholder="ALV.DE; 10; 245,50; 15.03.2024; Sparplan&#10;SAP.DE; 5; 180; 2023-01-02"></textarea>
      <div class="toolbar" style="margin:8px 0 0"><label class="btn small" style="cursor:pointer">Datei wählen …<input type="file" id="imp-file" hidden></label>
        <button class="btn small primary" type="button" id="imp-go" disabled>Importieren</button><span class="import-preview" id="imp-preview"></span></div>
    </details>`;
  }
  // gelesene Zeilen prüfen: Ticker oder ISIN, Stück > 0, Kurs > 0, gültiges Datum
  function parseImport(text) {
    const table = parseCsv(text);
    if (!table.length) return { items: [], errors: [], warnings: [] };
    if (isTradeRepublic(table[0])) {
      const { lots: items, ...tr } = parseTradeRepublic(table);
      return { items, errors: [], warnings: tr.warnings, tr };
    }
    let cols = { symbol: 0, shares: 1, price: 2, date: 3, note: 4 };
    const headerRow = F.parseNum(table[0][1]) == null;
    if (headerRow) {
      const head = table[0].map((h) => h.toLowerCase());
      const find = (re, fallback) => { const i = head.findIndex((h) => re.test(h)); return i >= 0 ? i : fallback; };
      cols = { symbol: find(/ticker|symbol|aktie|wertpapier|isin/, 0), shares: find(/st(ü|ue)ck|anzahl|menge|shares|qty/, 1),
        price: find(/kurs|preis|price/, 2), date: find(/datum|date/, 3), note: find(/notiz|note|bemerkung|kommentar/, 4) };
    }
    const items = [];
    const errors = [];
    (headerRow ? table.slice(1) : table).forEach((r, i) => {
      const line = i + 1 + (headerRow ? 1 : 0);
      const symbol = (r[cols.symbol] || "").trim().toUpperCase();
      const shares = F.parseNum((r[cols.shares] || "").replace(/[^\d.,\-−]/g, ""));
      const price = F.parseNum((r[cols.price] || "").replace(/[^\d.,\-−]/g, ""));
      const rawDate = (r[cols.date] || "").trim();
      const de = rawDate.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
      const date = !rawDate ? null : de ? `${de[3].length === 2 ? `20${de[3]}` : de[3]}-${de[2].padStart(2, "0")}-${de[1].padStart(2, "0")}`
        : /^\d{4}-\d{2}-\d{2}([T ].*)?$/.test(rawDate) ? rawDate.slice(0, 10) : undefined;
      if (!symbol) errors.push(`Zeile ${line}: Ticker fehlt`);
      else if (!(shares > 0)) errors.push(`Zeile ${line} (${symbol}): Stückzahl fehlt oder ist nicht größer als 0`);
      else if (!(price > 0)) errors.push(`Zeile ${line} (${symbol}): Kaufkurs fehlt oder ist nicht größer als 0`);
      else if (date === undefined) errors.push(`Zeile ${line} (${symbol}): Datum „${rawDate}“ nicht erkannt`);
      else items.push({ symbol, shares, price, date, note: r[cols.note] || "" });
    });
    return { items, errors, warnings: [] };
  }
  // ISINs in Ticker übersetzen; was es bei Yahoo nicht gibt, bleibt draußen und wird genannt
  const tickers = new Map(); // ISIN -> Ticker, null: unbekannt
  async function resolveIsins(p) {
    const open = [...new Set(p.items.map((it) => it.symbol))].filter((s) => ISIN_RE.test(s) && !tickers.has(s));
    const failed = new Set();
    for (let i = 0; i < open.length; i += 20) {
      const part = open.slice(i, i + 20);
      const res = await api.isins(part);
      for (const s of part) {
        if (res.fehler.includes(s)) failed.add(s); else tickers.set(s, res.gefunden[s] || null);
      }
    }
    if (failed.size) throw new Error(`${failed.size} ${failed.size === 1 ? "ISIN" : "ISINs"} gerade nicht abrufbar, bitte gleich noch einmal versuchen`);
    const unknown = new Map();
    p.items = p.items.flatMap((it) => {
      if (!ISIN_RE.test(it.symbol)) return [it];
      const symbol = tickers.get(it.symbol);
      if (!symbol) { unknown.set(it.symbol, it.name || it.symbol); return []; }
      return [{ ...it, symbol }];
    });
    for (const [isin, name] of unknown) p.warnings.push(`${name}${name === isin ? "" : ` (${isin})`}: kein Kurs bei Yahoo gefunden, wird nicht übernommen`);
  }
  // schon erfasste Käufe (derselbe Export noch einmal): gleicher Ticker, Tag und Kurs
  function dropKnown(p) {
    const same = (a, b) => a.symbol === b.symbol && (a.date || "") === (b.date || "") && Math.abs(a.price - b.price) < 1e-6;
    const pool = [...lots];
    let changed = 0;
    const before = p.items.length;
    p.items = p.items.filter((it) => {
      let i = pool.findIndex((l) => same(l, it) && Math.abs(l.shares - it.shares) < 1e-6);
      if (i < 0) { i = pool.findIndex((l) => same(l, it)); if (i >= 0) changed++; }
      if (i >= 0) pool.splice(i, 1);
      return i < 0;
    });
    p.known = before - p.items.length;
    if (changed) p.warnings.push(`${changed} ${changed === 1 ? "Kauf steht" : "Käufe stehen"} mit anderer Stückzahl schon im Depot und ${changed === 1 ? "bleibt" : "bleiben"} unverändert`);
  }
  let parsed = { items: [], errors: [], warnings: [] };
  let previewToken = 0;
  async function previewImport() {
    const my = ++previewToken;
    importText = body.querySelector("#imp-text").value;
    const p = parseImport(importText);
    parsed = { items: [], errors: [], warnings: [] };
    const show = (html, ok) => {
      const box = body.querySelector("#imp-preview");
      if (!box) return;
      box.innerHTML = html;
      body.querySelector("#imp-go").disabled = !ok;
      body.querySelector("#imp-go").title = p.errors.length ? "Erst die markierten Zeilen korrigieren" : "";
    };
    if (p.items.some((it) => ISIN_RE.test(it.symbol))) {
      show('<span class="muted">Suche die Ticker zu den ISINs …</span>', false);
      await new Promise((r) => { setTimeout(r, 300); }); // beim Tippen nicht jede Zwischenstufe abfragen
      if (my !== previewToken) return;
      try { await resolveIsins(p); } catch (e) {
        if (my === previewToken) show(`<span class="bad">${esc(e.message)}</span> <button class="btn small" type="button" id="imp-retry">Noch einmal</button>`, false);
        return;
      }
      if (my !== previewToken) return;
    }
    if (p.tr) dropKnown(p);
    parsed = p;
    const { items, errors, warnings, tr } = p;
    const total = items.reduce((s, it) => s + it.shares * it.price, 0);
    const what = `${F.int(items.length)} ${tr ? (items.length === 1 ? "offener Kauf" : "offene Käufe") : items.length === 1 ? "Kauf" : "Käufe"}`;
    const info = tr ? [`${F.int(tr.buys)} Käufe und ${F.int(tr.sells)} Verkäufe gelesen`, tr.sells ? "Verkäufe von den ältesten Käufen abgezogen" : "",
      p.known ? `${F.int(p.known)} schon im Depot` : "", tr.ignored ? `${F.int(tr.ignored)} andere Buchungen übersprungen` : ""].filter(Boolean).join(" · ") : "";
    show(!items.length && !errors.length && !tr && !warnings.length ? ""
      : `${items.length ? `<span class="good">${what} erkannt (zusammen ${F.money(total, "€")})</span>` : tr ? "<span>Nichts Neues zu übernehmen.</span>" : ""}
        ${info ? `<span class="muted">Trade Republic: ${info}</span>` : ""}
        ${errors.length ? `<span class="bad">${errors.length === 1 ? "" : `${errors.length} Fehler: `}${esc(errors.slice(0, 3).join(" · "))}${errors.length > 3 ? " …" : ""}</span>` : ""}
        ${warnings.length ? `<ul class="import-warn">${warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}`, items.length > 0 && !errors.length);
  }
  async function runImport() {
    const { items } = parsed;
    if (!items.length) return;
    try {
      const before = new Set(lots.map((l) => l.id));
      lots = await api.depotImport(items);
      parsed = { items: [], errors: [], warnings: [] };
      importText = "";
      const added = lots.filter((l) => !before.has(l.id)).map((l) => l.id);
      importOpen = false;
      showView("wert");
      toast(`${F.int(added.length)} ${added.length === 1 ? "Kauf" : "Käufe"} übernommen.`, {
        kind: "good", action: "Rückgängig",
        onAction: async () => { for (const id of added) lots = await api.depotRemove(id); if (isCurrent()) paint(); },
      });
      load();
    } catch (err) { toast(err.message, { kind: "bad", ms: 8000 }); }
  }

  // ---- Ereignisse (einmal am Container, der Inhalt wird neu gezeichnet)
  body.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("[data-edit]")) { editing = t.closest("[data-edit]").dataset.edit; paint(); return; }
    if (t.closest("[data-cancel]")) { editing = null; paint(); return; }
    if (t.closest("[data-save]")) { saveEdit(t.closest("[data-save]").dataset.save); return; }
    if (t.closest("[data-del]")) { removeLot(t.closest("[data-del]").dataset.del); return; }
    if (t.closest("#lots-csv")) { exportLots(); return; }
    if (t.closest("#imp-retry")) { previewImport(); return; }
    if (t.closest("#imp-go")) runImport();
  });
  body.addEventListener("keydown", (e) => {
    const tr = e.target.closest("tr.editing");
    if (!tr) return;
    if (e.key === "Enter") { e.preventDefault(); saveEdit(tr.dataset.lot); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); editing = null; paint(); }
  });
  body.addEventListener("toggle", (e) => {
    if (e.target.id === "lots-box") lotsOpen = e.target.open;
    if (e.target.id === "import-box") importOpen = e.target.open;
  }, true);
  body.addEventListener("input", (e) => { if (e.target.id === "imp-text") previewImport(); });
  body.addEventListener("change", async (e) => {
    if (e.target.id !== "imp-file" || !e.target.files[0]) return;
    body.querySelector("#imp-text").value = await e.target.files[0].text();
    e.target.value = ""; // dieselbe Datei noch einmal wählen können
    previewImport();
  });
  trackBrowse(body, "Depot", () => shown.map((p) => [p.sym, p.d?.name || p.sym]));

  function charts(body, positions, total) {
    const months = Array(12).fill(0);
    for (const p of positions) {
      const ms = p.d?.div_payment_months || [];
      if (!ms.length || p.divNetEur == null) continue;
      for (const m of ms) months[m - 1] += p.divNetEur / ms.length;
    }
    C.mount(body.querySelector("#ch-months"), (t) => ({
      ...C.base(t), legend: { show: false }, grid: { ...C.base(t).grid, top: 16 },
      tooltip: { ...C.base(t).tooltip, axisPointer: { type: "shadow" }, valueFormatter: (v) => F.money(v, "€") },
      xAxis: C.categoryAxis(t, MONTHS), yAxis: C.valueAxis(t, { scale: false }),
      series: [{ name: "Dividenden netto", type: "bar", barMaxWidth: 28, data: months.map((v) => Math.round(v * 100) / 100), itemStyle: { color: t.series[0], borderRadius: [4, 4, 0, 0] } }],
    }));
    let key = "country";
    const alloc = C.mount(body.querySelector("#ch-alloc"), (t) => {
      const groups = new Map();
      for (const p of positions) {
        if (p.valueEur == null) continue;
        const k = key === "ccy" ? (p.ccy || "?") : (p.d?.[key] || "unbekannt");
        groups.set(k, (groups.get(k) || 0) + p.valueEur);
      }
      const items = [...groups.entries()].sort((a, b) => a[1] - b[1]);
      return {
        ...C.base(t), legend: { show: false }, grid: { ...C.base(t).grid, top: 8 },
        tooltip: { ...C.base(t).tooltip, axisPointer: { type: "shadow" }, valueFormatter: (v) => `${F.big(v, "€")} (${F.pct(v / total, 1)})` },
        xAxis: { ...C.valueAxis(t, { scale: false }), axisLabel: { color: t.muted, formatter: (v) => F.pct(v / total, 0) } },
        yAxis: { ...C.categoryAxis(t, items.map(([k]) => k)), axisLabel: { color: t.secondary } },
        series: [{ type: "bar", data: items.map(([, v]) => v), barMaxWidth: 18, itemStyle: { color: t.series[0], borderRadius: [0, 4, 4, 0] } }],
      };
    });
    const seg = body.querySelector("#alloc-seg");
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-k]");
      if (!b) return;
      key = b.dataset.k;
      seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      alloc.update();
    });
  }

  load();
}

function tileHtml(label, value, sub) {
  return `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;
}

function sum(values) {
  const v = values.filter(F.isNum);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

// nach Depotwert gewichteter Durchschnitt
function weighted(positions, get) {
  let w = 0;
  let s = 0;
  for (const p of positions) {
    const v = get(p);
    if (F.isNum(v) && F.isNum(p.valueEur)) { w += p.valueEur; s += v * p.valueEur; }
  }
  return w ? s / w : null;
}

function debounce(fn, ms) {
  let t;
  return () => { clearTimeout(t); t = setTimeout(fn, ms); };
}
