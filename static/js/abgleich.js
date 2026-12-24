// Handy: Wie aktuell ist das Depot laut Trade-Republic-Export, und wann lohnt sich ein neuer?
import * as store from "./store.js";

const KEY = "standTradeRepublic"; // Zeitpunkt des letzten übernommenen Exports
const LATER_KEY = "abgleichSpaeter"; // bis zu diesem Zeitpunkt auf der Startseite nicht erinnern
const DAY = 86400000;

const get = (key) => { try { return Number(localStorage.getItem(key)) || 0; } catch (e) { return 0; } };
const set = (key, value) => { try { if (value) localStorage.setItem(key, String(value)); else localStorage.removeItem(key); } catch (e) { /* nur Komfort */ } };
const newest = (moves) => Math.max(0, ...moves.map((m) => Date.parse(`${m.date}T12:00:00`) || 0));

// Alles gelöscht oder eine Sicherung eingespielt: Der gemerkte Zeitpunkt passt nicht mehr zu den Buchungen
document.addEventListener("store-changed", (e) => { if (e.detail.name === "*") set(KEY, 0); });

// {at, exact}: Zeitpunkt des Exports oder, wenn unbekannt, der letzten Buchung (exact: false). null ohne Buchungen
export function standing() {
  const moves = store.movements();
  if (!moves.length) return null;
  const at = get(KEY);
  return at ? { at, exact: true } : { at: newest(moves), exact: false };
}

// Nach dem Import merken. made: Änderungszeit der Datei; ältere Exporte setzen den Stand nicht zurück. Liefert den alten Wert
export function markStanding(made, moves) {
  const before = get(KEY);
  const now = Date.now();
  // Zeitangaben vor der letzten Buchung der Datei oder in der Zukunft können nicht stimmen
  const at = made && made <= now && made >= newest(moves) - DAY ? made : now;
  set(KEY, Math.max(before, at));
  return before;
}
export const resetStanding = (before) => set(KEY, before);

export const isOld = (s, now = Date.now()) => Boolean(s) && now - s.at > 30 * DAY;
export const standingDue = (now = Date.now()) => isOld(standing(), now) && get(LATER_KEY) <= now;
export const standingLater = () => set(LATER_KEY, Date.now() + 14 * DAY);

export const STEPS = `<ol class="steps"><li>In der Trade-Republic-App: <b>Profil → Kontoauszüge → Transaktionsexport</b></li>
  <li><b>Alle Transaktionen</b> wählen, erstellen und in „Dateien“ sichern</li>
  <li>Hier auf <b>Aktualisieren</b> tippen und die Datei auswählen</li></ol>`;
