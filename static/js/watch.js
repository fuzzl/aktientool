// Watchlist umschalten (Stern, „Zur Watchlist“, Tastenkürzel W) mit Rückmeldung und „Rückgängig“
import { getWatchlist, toggleWatch } from "./api.js";
import { toast } from "./toast.js";

// onChange(on): die aufrufende Seite zeichnet Stern bzw. Knopf neu, auch nach „Rückgängig“
export async function flipWatch(sym, name, onChange = null) {
  const on = await toggleWatch(sym);
  onChange?.(on);
  const who = name || sym;
  toast(on ? `${who} steht jetzt auf der Watchlist.` : `${who} ist nicht mehr auf der Watchlist.`, {
    kind: on ? "good" : "",
    action: "Rückgängig",
    onAction: async () => onChange?.(await toggleWatch(sym)),
  });
  return on;
}

// Seite offen, während in der Suche gemerkt wurde: fn(Watchlist) zeichnet ihre Sterne neu
export function onSearchWatch(isCurrent, fn) {
  const handler = async () => {
    if (!isCurrent()) { document.removeEventListener("search-watched", handler); return; }
    const set = await getWatchlist().catch(() => null);
    if (set && isCurrent()) fn(set);
  };
  document.addEventListener("search-watched", handler);
}
