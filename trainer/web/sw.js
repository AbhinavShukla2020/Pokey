// Keeps the whole app on the device, so it opens at once and without a connection.
//
// The server lists its files with a fingerprint each (precache.json). Files are stored once per
// fingerprint, so an update fetches only what changed. A page is served from one list from start
// to finish; a newer list, once complete, is used from the next launch. That way modules of two
// versions never meet. Accounts, sync and the tutor (api/) never come near the cache.

const BASE = new URL(self.registration.scope).pathname;
const FILES = "pokey-files";
const LISTS = "pokey-lists";
const FONTS = "pokey-fonts";
const FONT_HOSTS = new Set(["https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
// Solved spots: far too many to bring onto every phone at the first visit. Each is stored when it is opened. The same rule stands in server/src/static.js.
const FLOPS = /^data\/((flops|multi)\/.*\.bin|(late|next|turns|day)\/(?!index\.json$).+\.json)$/;
const ROOM = 150e6; // bytes for solved flops and pots; the ones stored first go first
// The spots that are plain text are stored packed, which takes about a third of the room, and unpacked when they are asked for. A browser that cannot do that stores them as they are.
const packs = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";
const THIN = 0.37; // what is left of the text (0.29 to 0.43)
const NEVER = /^(api\/|precache\.json$|healthz$|sw\.js$)/;

const at = (p) => new URL(p, self.registration.scope).href;
const fileKey = (path, print) => at(`${path}?print=${print}`);
// A packed file has a name of its own: a worker of before, which knows nothing of them, never takes one for the file itself, and files stored by it go on being used.
const packKey = (path, print) => `${fileKey(path, print)}&packed=gzip`;
const listKey = (version) => at(`list/${version}`);
const pageKey = (id) => at(`page/${id}`);

/* Lists */

const known = new Map(); // version -> Map(path -> fingerprint)
async function listOf(version) {
  if (!version) return null;
  if (!known.has(version)) {
    const r = await (await caches.open(LISTS)).match(listKey(version));
    if (!r) return null;
    const l = await r.json();
    known.set(version, new Map([...l.shell, ...l.flops].map(([p, print]) => [p, print])));
  }
  return known.get(version);
}
async function note(key) {
  const r = await (await caches.open(LISTS)).match(key);
  return r ? r.text() : "";
}
const newest = () => note(at("newest"));

async function print(buf) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  return btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").slice(0, 22);
}
/** Fetch one file, but only if it is the version asked for: {buf, type}. */
async function bring(path, want) {
  const r = await fetch(at(path), { cache: "no-cache", credentials: "same-origin" });
  // The solver's files are only for people with an account. Without one the rest is kept all the same, and these come later.
  if ((r.status === 401 || r.status === 403) && path.startsWith("data/")) {
    await r.body?.cancel(); // an answer nobody reads keeps its connection, and there are only six
    throw Object.assign(new Error("Sign in first"), { later: true });
  }
  if (r.status === 404) throw Object.assign(new Error(`${path} is gone`), { changed: true });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const buf = await r.arrayBuffer();
  if ((await print(buf)) !== want) throw Object.assign(new Error(`${path} changed while updating`), { changed: true });
  return { buf, type: r.headers.get("Content-Type") || "application/octet-stream" };
}
const whole = ({ buf, type }) => new Response(buf, { headers: { "Content-Type": type } }); // the bytes are unpacked already, so only the type is carried over
async function keep(path, want, got) {
  const files = await caches.open(FILES);
  if (!FLOPS.test(path) || !path.endsWith(".json") || !packs()) return files.put(fileKey(path, want), whole(got));
  const buf = await new Response(new Response(got.buf).body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  await files.put(packKey(path, want), whole({ ...got, buf }));
}
const store = async (path, want) => keep(path, want, await bring(path, want));
/** A stored file as it was, or undefined. */
async function stored(files, path, want) {
  const hit = await files.match(fileKey(path, want));
  if (hit || !FLOPS.test(path) || !packs()) return hit;
  const r = await files.match(packKey(path, want));
  return r && new Response(r.body.pipeThrough(new DecompressionStream("gzip")), { headers: { "Content-Type": r.headers.get("Content-Type") } });
}
/** The room a spot of `n` bytes takes on this device: as it is stored, or as it would be. */
const taken = (path, n, packed = path.endsWith(".json") && packs()) => (packed ? Math.round(n * THIN) : n);

/** Keep the solved flops within their room. The shell never goes. */
async function room(version) {
  if (await note(at("all"))) return; // the player wants all of them
  const r = await (await caches.open(LISTS)).match(listKey(version));
  if (!r) return;
  const size = new Map((await r.json()).flops.flatMap(([p, print, n]) => [[fileKey(p, print), n], [packKey(p, print), taken(p, n, true)]]));
  const files = await caches.open(FILES);
  const mine = (await files.keys()).map((k) => k.url).filter((u) => size.has(u)); // in the order they were stored
  let all = mine.reduce((s, u) => s + size.get(u), 0);
  while (all > ROOM && mine.length > 1) {
    const u = mine.shift();
    all -= size.get(u);
    await files.delete(u);
  }
}

/** Bring the newest version onto the device. Fails as a whole, leaving the present one in use. */
let updating;
const update = () => (updating ??= fetchNewest().finally(() => (updating = null)));
async function fetchNewest() {
  const r = await fetch(at("precache.json"), { cache: "no-store" });
  if (!r.ok) throw new Error("No file list");
  const text = await r.text();
  const list = JSON.parse(text);
  if (list.version === (await newest()) && !(await note(at("missing")))) return;
  const files = await caches.open(FILES);
  const todo = [];
  let missing = false;
  for (const [path, want] of list.shell) if (!(await files.match(fileKey(path, want)))) todo.push([path, want]);
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f; (f = todo.pop()); ) await store(...f).catch((e) => {
      if (!e.later) throw e;
      missing = true;
    });
  }));
  const lists = await caches.open(LISTS);
  missing ? await lists.put(at("missing"), new Response("1")) : await lists.delete(at("missing"));
  await lists.put(listKey(list.version), new Response(text));
  await lists.put(at("newest"), new Response(list.version));
  await tidy();
  await fonts(list).catch(() => {}); // the app works with the system's own fonts too
}

/** Drop lists no open page uses, and then files on no list. */
async function tidy() {
  const lists = await caches.open(LISTS);
  const open = new Set((await self.clients.matchAll({ includeUncontrolled: true, type: "all" })).map((c) => pageKey(c.id)));
  const keep = new Set([await newest()]);
  const keys = (await lists.keys()).map((k) => k.url);
  for (const k of keys.filter((k) => k.startsWith(at("page/")))) {
    // A page that is just opening is not among the clients yet, but `started` knows it.
    if (open.has(k) || started.has(k.slice(at("page/").length))) keep.add(await note(k));
    else await lists.delete(k);
  }
  for (const k of keys.filter((k) => k.startsWith(at("list/")))) if (!keep.has(k.slice(at("list/").length))) await lists.delete(k);
  const wanted = new Set();
  for (const v of keep) for (const [p, x] of (await listOf(v)) || []) wanted.add(fileKey(p, x)).add(packKey(p, x));
  const files = await caches.open(FILES);
  for (const k of await files.keys()) if (!wanted.has(k.url)) await files.delete(k);
}

/** The first visit loads its fonts before this worker is in charge, so fetch the Latin ones here. */
async function fonts(list) {
  const page = list.shell.find(([p]) => p === "index.html");
  const html = page && (await (await (await caches.open(FILES)).match(fileKey(...page)))?.text());
  const href = html?.match(/https:\/\/fonts\.googleapis\.com\/[^"']+/)?.[0].replace(/&amp;/g, "&");
  if (!href) return;
  const css = await (await font(href)).text();
  const latin = css.split("/*").filter((b) => /^ latin \*\//.test(b)).flatMap((b) => b.match(/https:\/\/fonts\.gstatic\.com\/[^)"']+/g) || []);
  await Promise.all([...new Set(latin)].map(font));
}
async function font(url) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(url);
  if (hit) return hit;
  const r = await fetch(url, { mode: "cors", credentials: "omit" });
  if (r.ok) await cache.put(url, r.clone());
  return r;
}

/* All solved spots at once, for whoever wants them (js/keep-all.js). The page asks for one after the other, so that it can count and stop. */

const keeping = {
  /** What there is for a page's version, and what of it is here already. */
  async state(m, version) {
    const r = version && (await (await caches.open(LISTS)).match(listKey(version)));
    if (!r) return null;
    const here = new Set((await (await caches.open(FILES)).keys()).map((k) => k.url));
    const out = { all: !!(await note(at("all"))), files: 0, bytes: 0, have: 0, kept: [], todo: [] };
    for (const [p, print, n] of (await r.json()).flops) {
      const plain = here.has(fileKey(p, print));
      const on = plain || (packs() && here.has(packKey(p, print)));
      const room = plain ? n : taken(p, n);
      out.files++;
      out.bytes += room;
      if (on) out.have += room;
      on ? out.kept.push(p) : out.todo.push([p, room]);
    }
    return out;
  },
  async spot({ path }, version) {
    const want = (await listOf(version))?.get(path);
    if (!want || !FLOPS.test(path)) return { why: "newer" };
    try {
      const files = await caches.open(FILES);
      if (!(await files.match(fileKey(path, want))) && !(packs() && (await files.match(packKey(path, want))))) await store(path, want);
      return { ok: true };
    } catch (e) {
      return { why: e.later ? "account" : e.changed ? "newer" : /quota/i.test(e.name + e.message) ? "room" : "away" };
    }
  },
  /** Said once, and it holds until it is taken back: nothing makes room for others, and what a new version brings is fetched too. */
  async want({ on }) {
    const lists = await caches.open(LISTS);
    await (on ? lists.put(at("all"), new Response("1")) : lists.delete(at("all")));
    return { ok: true };
  },
  async clear() {
    await keeping.want({ on: false });
    const files = await caches.open(FILES);
    for (const k of await files.keys()) if (FLOPS.test(decodeURIComponent(new URL(k.url).pathname.slice(BASE.length)))) await files.delete(k);
    return { ok: true };
  },
};

/* Answering */

/** Which list a page or worker was started with. */
const started = new Map();
async function versionFor(id) {
  if (!id) return newest();
  if (!started.has(id)) {
    const version = await note(pageKey(id));
    // The page of the first visit is older than this worker, which takes it over: noted like the others, or an update would clear its files away.
    version ? started.set(id, version) : await remember(id, await newest());
  }
  return started.get(id);
}
async function remember(id, version) {
  if (!id || !version) return;
  started.set(id, version);
  await (await caches.open(LISTS)).put(pageKey(id), new Response(version));
}

async function answer(e, path) {
  const launch = e.request.mode === "navigate";
  const version = launch ? await newest() : await versionFor(e.clientId);
  if (e.resultingClientId) await remember(e.resultingClientId, version); // a new page, or a worker of this one
  const want = (await listOf(version))?.get(path);
  if (!want) return fetch(e.request);
  const files = await caches.open(FILES);
  const hit = await stored(files, path, want);
  if (hit) return hit;
  // A solved flop, stored the first time it is opened, or a file the browser threw away.
  try {
    const got = await bring(path, want);
    const kept = keep(path, want, got);
    // The page need not wait until a spot is packed and stored, nor go without where there is no room for it.
    if (FLOPS.test(path)) e.waitUntil(kept.then(() => room(version)).catch(() => {}));
    else await kept;
    return whole(got);
  } catch (x) {
    // The server has a newer version by now. Its file would not fit the others of this page, which hears so instead (js/stored.js).
    // By the time it does, the next launch has the new version.
    if (x.changed && !launch) return update().catch(() => {}).then(() => new Response(null, { status: 410 }));
    return fetch(e.request);
  }
}

self.addEventListener("install", (e) => e.waitUntil(update().then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim().then(() => self.clients.matchAll({ type: "all" })).then((l) => Promise.all(l.map((c) => versionFor(c.id))))));
self.addEventListener("message", (e) => {
  if (e.data === "update") return e.waitUntil(update().catch(() => {}));
  if (!Object.hasOwn(keeping, e.data?.keep || "") || !e.ports?.[0]) return;
  e.waitUntil(versionFor(e.source?.id).then((v) => keeping[e.data.keep](e.data, v)).catch(() => null).then((x) => e.ports[0].postMessage(x)));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (FONT_HOSTS.has(url.origin)) return e.respondWith(font(url.href).catch(() => Response.error()));
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  const path = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (NEVER.test(path)) return;
  e.respondWith(answer(e, path));
  if (e.request.mode === "navigate") e.waitUntil(update().catch(() => {}));
});
