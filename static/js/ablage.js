// Große Antworten des Servers (Weltauswahl, Aktienprofile) im Browser behalten, damit sie beim nächsten Öffnen sofort da sind.
// Nutzt den Cache-Speicher; fehlt er (z. B. ohne HTTPS im Heimnetz), wird einfach jedes Mal geladen.
const NAME = "ablage-v1"; // nicht „aktientool-…“: diese Namen räumt der Service Worker auf
const MAX_AGE = 7 * 86400000;
const MAX = { profil: 30, welt: 1 };

const open = () => (globalThis.caches ? caches.open(NAME) : Promise.reject(new Error("kein Cache")));
const url = (kind, id) => `/ablage/${kind}/${encodeURIComponent(id)}`;

// resp: ungelesene Antwort (clone); meta: kleine Zusatzangaben
export async function keep(kind, id, resp, meta = null) {
  try {
    const cache = await open();
    await cache.put(url(kind, id), new Response(await resp.blob(), { headers: { "Content-Type": "application/json", "X-At": String(Date.now()), "X-Meta": encodeURIComponent(JSON.stringify(meta)) } }));
    const all = [];
    for (const req of await cache.keys()) {
      if (new URL(req.url).pathname.startsWith(`/ablage/${kind}/`)) all.push([Number((await cache.match(req)).headers.get("X-At")), req]);
    }
    for (const [, req] of all.sort((a, b) => b[0] - a[0]).slice(MAX[kind])) await cache.delete(req);
  } catch (e) { /* nur Komfort, z. B. Speicher voll */ }
}

// {data, at, meta} oder null
export async function recallLarge(kind, id) {
  try {
    const hit = await (await open()).match(url(kind, id));
    const at = Number(hit?.headers.get("X-At"));
    if (!at || Date.now() - at > MAX_AGE) return null;
    return { data: await hit.json(), at, meta: JSON.parse(decodeURIComponent(hit.headers.get("X-Meta"))) };
  } catch (e) { return null; }
}

// Alle Daten gelöscht oder Handelbarkeit selbst korrigiert (steckt in Profil und Weltauswahl): neu laden
document.addEventListener("store-changed", (e) => {
  if (["*", "handelbar"].includes(e.detail.name)) globalThis.caches?.delete(NAME).catch(() => {});
});
