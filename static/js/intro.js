// Kurze Einführung auf dem Handy: drei Karten zum Durchwischen. Erscheint einmal bei leerem Depot und leerer Watchlist,
// danach nur noch über „Mehr“. Das ausführliche Tutorial ist für den Laptop gemacht.
const KEY = "handyEinfuehrung";
const CARDS = [
  ["Depot füllen", "Den Transaktionsexport von Trade Republic unverändert als Datei wählen, oder einzelne Käufe über „＋ Kauf“ eintragen. Alles bleibt auf diesem Gerät.", "Zum Depot", "#/depot"],
  ["Aktien finden", "In der Weltauswahl stehen rund 6.000 Aktien mit einem Score von 0 bis 100: Je höher, desto besser schneidet die Aktie im Vergleich ab. Mit ☆ merken Sie sich Kandidaten.", "Zur Weltauswahl", "#/welt"],
  ["Aktien beurteilen", "Im Aktienprofil zeigen Tabs Kurs, fairen Wert, Zahlen und Dividende. Scores und faire Werte sind Rechenergebnisse aus Vergangenheitsdaten, keine Kaufempfehlung.", "Verstanden", ""],
];

export function introSeen() {
  try { return localStorage.getItem(KEY) === "1"; } catch (e) { return true; }
}

export function openIntro() {
  const opener = document.activeElement;
  const box = document.createElement("div");
  box.className = "intro-box";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "Kurze Einführung");
  box.innerHTML = `<div class="intro-card">
    <button type="button" class="linklike intro-skip" data-close>Überspringen</button>
    <div class="intro-track">${CARDS.map(([title, text, action, href], i) => `<section>
      <span class="intro-no" aria-hidden="true">${i + 1}</span><h2>${title}</h2><p>${text}</p>
      ${i < CARDS.length - 1 ? '<button type="button" class="btn primary" data-next>Weiter</button>' : ""}
      <a class="btn${i < CARDS.length - 1 ? "" : " primary"}" href="${href || "#/"}" data-close>${action}</a></section>`).join("")}</div>
    <div class="intro-dots" aria-hidden="true">${CARDS.map(() => "<i></i>").join("")}</div></div>`;
  const track = box.querySelector(".intro-track");
  const paint = () => {
    const at = Math.round(track.scrollLeft / (track.clientWidth || 1));
    box.querySelectorAll(".intro-dots i").forEach((d, i) => d.classList.toggle("on", i === at));
  };
  const close = () => {
    try { localStorage.setItem(KEY, "1"); } catch (e) { /* dann erscheint sie beim nächsten Mal wieder */ }
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("hashchange", close);
    box.remove();
    opener?.focus?.();
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  box.addEventListener("click", (e) => {
    if (e.target.closest("[data-next]")) track.scrollBy({ left: track.clientWidth, behavior: "smooth" });
    else if (e.target.closest("[data-close]") || e.target === box) close();
  });
  track.addEventListener("scroll", paint, { passive: true });
  document.addEventListener("keydown", onKey);
  window.addEventListener("hashchange", close);
  document.body.append(box);
  paint();
  box.querySelector("[data-next]").focus();
}
