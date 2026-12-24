// Suche mit Vorschlägen (Kopfzeile, Startseite und Eingabefelder für Ticker)
import { api, getWatchlist } from "./api.js";
import { NOT_TR_TAG } from "./broker.js";
import { escapeHtml } from "./format.js";
import { recent } from "./recent.js";
import { toast } from "./toast.js";
import { flipWatch } from "./watch.js";

// Öffnet die Suche Profile, lässt sich jeder Vorschlag per Stern merken; ist sie danach zu, meldet „search-watched“ die Änderung.
// onPick: statt das Profil zu öffnen, wird der gewählte Ticker übergeben (z. B. im Depot-Formular)
export function attachSearch(input, list, onPick = null) {
  let items = [];
  let heading = ""; // „Zuletzt angesehen“, solange das Feld leer ist
  let active = -1;
  let timer = null;
  let seq = 0;
  let watch = new Set();
  let changed = false;

  const close = () => { list.hidden = true; active = -1; };
  const announce = () => { if (changed && list.hidden) { changed = false; document.dispatchEvent(new CustomEvent("search-watched")); } };
  const star = (it) => {
    if (onPick) return "";
    const on = watch.has(it.symbol);
    const label = `${it.name || it.symbol}: ${on ? "aus Watchlist entfernen" : "zur Watchlist"}`;
    return `<button type="button" class="star ${on ? "on" : ""}" tabindex="-1" aria-pressed="${on}" aria-label="${escapeHtml(label)}" title="${on ? "Aus Watchlist entfernen" : "Zur Watchlist"}">${on ? "★" : "☆"}</button>`;
  };
  const go = (sym) => {
    close();
    if (onPick) { onPick(sym); return; }
    input.value = ""; input.blur(); location.hash = `#/aktie/${encodeURIComponent(sym)}`;
  };
  const paint = () => {
    list.innerHTML = (heading && items.length ? `<li class="sr-head" role="presentation">${escapeHtml(heading)}</li>` : "") + items.map((it, i) => `
      <li role="option" data-i="${i}" aria-selected="${i === active}">
        <span class="sym">${escapeHtml(it.symbol)}</span>
        <span>${escapeHtml(it.name)}${it.tr === false ? NOT_TR_TAG : ""}</span>
        <span class="ex">${escapeHtml(it.exchange || "")}</span>${star(it)}
      </li>`).join("");
    list.hidden = items.length === 0;
  };

  // leeres Feld: die zuletzt angesehenen Aktien zum schnellen Wiederfinden
  const showRecent = async () => {
    if (input.value.trim()) return;
    if (!onPick) watch = await getWatchlist().catch(() => watch);
    if (input.value.trim() || document.activeElement !== input) return;
    items = recent().map((r) => ({ symbol: r.symbol, name: r.name, exchange: "" }));
    heading = "Zuletzt angesehen";
    active = -1;
    paint();
  };
  input.addEventListener("focus", showRecent);
  input.addEventListener("click", () => { if (list.hidden) showRecent(); });

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) { seq++; showRecent(); return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const res = await api.search(q);
        if (!onPick) watch = await getWatchlist().catch(() => watch);
        if (my !== seq) return;
        items = res;
        heading = "";
        active = items.length ? 0 : -1;
        paint();
      } catch (e) { /* Vorschläge sind optional; Enter mit Ticker funktioniert trotzdem */ }
    }, 250);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && list.hidden && !input.value.trim()) { showRecent(); e.preventDefault(); return; }
    if (e.key === "ArrowDown" && items.length) { active = (active + 1) % items.length; paint(); e.preventDefault(); }
    else if (e.key === "ArrowUp" && items.length) { active = (active - 1 + items.length) % items.length; paint(); e.preventDefault(); }
    else if (e.key === "Enter") {
      const q = input.value.trim();
      const open = !list.hidden && active >= 0 && items[active];
      if (onPick && !open) return; // Formular normal absenden
      if (open) go(items[active].symbol);
      else if (q) go(q.toUpperCase()); // direkte Tickereingabe, z. B. ALV.DE
      e.preventDefault();
    } else if (e.key === "Escape") {
      if (list.hidden) input.blur();
      close();
    }
  });
  list.addEventListener("mousedown", (e) => {
    if (e.target.closest(".star")) { e.preventDefault(); return; } // Feld behält den Fokus, die Liste bleibt offen
    const li = e.target.closest("li[data-i]");
    if (li) { e.preventDefault(); go(items[Number(li.dataset.i)].symbol); }
  });
  list.addEventListener("click", async (e) => {
    const b = e.target.closest(".star");
    if (!b) return;
    const it = items[Number(b.closest("li").dataset.i)];
    b.disabled = true;
    try {
      // läuft auch nach „Rückgängig“ in der Meldung
      await flipWatch(it.symbol, it.name, async () => {
        watch = await getWatchlist();
        changed = true;
        if (!list.hidden) paint();
        announce();
      });
    } catch (err) { b.disabled = false; toast(err.message, { kind: "bad" }); }
  });
  input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement === input) return; close(); announce(); }, 150));
}
