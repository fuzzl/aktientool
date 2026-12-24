// Sicherung der eigenen Daten als Datei und die Erinnerung daran auf der Handy-Startseite
import { isLean } from "./mode.js";
import * as store from "./store.js";

const KEY = "letzteSicherung"; // {at: Zeitpunkt, sig: Prüfsumme der gesicherten Daten}
const LATER_KEY = "sicherungSpaeter"; // bis zu diesem Zeitpunkt nicht erinnern
const DAY = 86400000;
const WATCHED = ["depot", "buchungen", "watchlist", "watchgruppen", "notizen"];

const get = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
const set = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* nur Komfort */ } };

function signature() {
  const data = store.exportAll();
  let h = 5381;
  for (const ch of JSON.stringify(WATCHED.map((k) => data[k]))) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return h;
}

export const lastBackup = () => get(KEY)?.at ?? null;
export const markBackup = () => set(KEY, { at: Date.now(), sig: signature() });
export const remindLater = () => set(LATER_KEY, Date.now() + 14 * DAY);

// Erinnern, wenn das Depot noch nie gesichert wurde oder sich seit einer über 30 Tage alten Sicherung etwas geändert hat
export function backupDue(now = Date.now()) {
  if (!store.positions().length && !store.movements().length) return false;
  if ((get(LATER_KEY) || 0) > now) return false;
  const last = get(KEY);
  return !last || (now - last.at > 30 * DAY && last.sig !== signature());
}

// Handy: über „Teilen“, damit die Datei z. B. in „Dateien“ oder iCloud landet; sonst als Download. false: abgebrochen
export async function saveBackup() {
  const name = `aktientool-daten-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(store.exportAll(), null, 1)], name, { type: "application/json" });
  let shared = false;
  if (isLean() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      shared = true;
    } catch (e) {
      if (e.name === "AbortError") return false;
    }
  }
  if (!shared) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  markBackup();
  return true;
}
