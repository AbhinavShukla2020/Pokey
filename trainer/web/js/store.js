// Everything the player does, kept on their account and in step across devices.
//
// Four places it can live, best first: the Claude account behind a hosted page, this site's own
// server, and always a copy in the browser so the app opens at once and works offline.
// Records are small documents, one per session, card, chat or report, so two devices never
// overwrite each other's history.

const KINDS = ["sessions", "cards", "chats", "meta"];
const data = Object.fromEntries(KINDS.map((k) => [k, new Map()]));
const watchers = new Set();
let backend = null;
export const status = { where: "device", state: "starting", user: null };

const LS = "pokey:";
const saveLocal = (kind, id, doc) => {
  try {
    localStorage.setItem(`${LS}${kind}:${id}`, JSON.stringify(doc));
  } catch {
    /* storage may be full or blocked; the account copy is what counts */
  }
};
const dropLocal = (kind, id) => {
  try {
    localStorage.removeItem(`${LS}${kind}:${id}`);
  } catch { /* nothing to do */ }
};
function loadLocal() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith(LS)) continue;
      const [kind, ...id] = k.slice(LS.length).split(":");
      if (data[kind]) data[kind].set(id.join(":"), JSON.parse(localStorage.getItem(k)));
    }
  } catch { /* private window */ }
}

let soon;
const tell = () => {
  clearTimeout(soon);
  soon = setTimeout(() => watchers.forEach((f) => f()), 30);
};
export const watch = (f) => (watchers.add(f), () => watchers.delete(f));

// What still has to go up: "1" for a changed document, or the time it was deleted.
const DIRTY = "pokey-dirty:";
function mark(kind, id, v) {
  try {
    if (v) localStorage.setItem(`${DIRTY}${kind}/${id}`, v);
    else localStorage.removeItem(`${DIRTY}${kind}/${id}`);
  } catch { /* fine */ }
}
function deletedAt(kind, id) {
  try {
    const v = +localStorage.getItem(`${DIRTY}${kind}/${id}`);
    return v > 1 ? v : 0;
  } catch {
    return 0;
  }
}
/** Always later than the version it replaces, even when that came from a device with a fast clock. */
const nextTime = (kind, id) => Math.max(Date.now(), (data[kind].get(id)?.at || 0) + 1);

/** Take a document from elsewhere if it is newer than ours. */
function accept(kind, id, doc) {
  const mine = data[kind]?.get(id);
  if (!mine && deletedAt(kind, id) > (doc.at || 0)) return;
  if (!data[kind] || (mine && (mine.at || 0) >= (doc.at || 0))) return;
  if (doc.gone) {
    data[kind].delete(id);
    dropLocal(kind, id);
  } else {
    data[kind].set(id, doc);
    saveLocal(kind, id, doc);
  }
  tell();
}

// One write at a time per document, always sending the latest version.
const queue = new Map();
function push(kind, id) {
  if (!backend) return;
  const k = kind + "/" + id;
  const q = queue.get(k);
  if (q) {
    q.again = true;
    return;
  }
  const job = { again: false };
  queue.set(k, job);
  setTimeout(async () => {
    job.again = false;
    if (!backend) return void queue.delete(k); // signed out in the meantime
    const doc = data[kind].get(id) || { gone: true, at: deletedAt(kind, id) || Date.now() };
    try {
      await backend.put(kind, id, doc);
      status.state = "synced";
      if (!job.again) mark(kind, id);
    } catch {
      status.state = "offline";
      job.again = false;
    }
    queue.delete(k);
    if (job.again) push(kind, id);
    tell();
  }, 400);
}

export const all = (kind) => [...data[kind].entries()].map(([id, d]) => ({ id, ...d }));
export const get = (kind, id) => data[kind].get(id);
export function put(kind, id, doc) {
  const d = { ...doc, at: nextTime(kind, id) };
  delete d.id;
  data[kind].set(id, d);
  saveLocal(kind, id, d);
  mark(kind, id, "1");
  push(kind, id);
  tell();
}
export function remove(kind, id) {
  mark(kind, id, String(nextTime(kind, id)));
  data[kind].delete(id);
  dropLocal(kind, id);
  push(kind, id);
  tell();
}

const limit = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("timeout")), ms))]);

async function claudeBackend() {
  const c = window.claude;
  if (!c?.use) return null;
  const [db, user] = await Promise.all([limit(c.use("db"), 15000), limit(c.use("user"), 15000)]);
  const id = db && user && (await user.id());
  if (!id) return null;
  const col = (kind) => db.collection(`data/users/${id}/lists/${kind}`);
  return {
    where: "claude",
    put: (kind, key, doc) => col(kind).doc(key).set(JSON.parse(JSON.stringify(doc))),
    follow() {
      for (const kind of KINDS) {
        col(kind).onSnapshot(
          (snap) => snap.docs.forEach((d) => accept(kind, d.id, d.data())),
          () => { status.state = "offline"; tell(); },
        );
      }
    },
  };
}

/** This site's own server, when the app is hosted outside Claude. */
export const server = {
  async call(path, body) {
    const r = await fetch("api/" + path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const v = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(v.error || "The server could not be reached."), { status: r.status });
    return v;
  },
  info: null,
};
async function serverBackend() {
  if (window.claude?.use) return null;
  try {
    server.info = await limit(server.call("me"), 6000);
  } catch {
    return null;
  }
  if (!server.info?.user) return null;
  let since = 0;
  const pull = async () => {
    const r = await server.call("sync?since=" + since);
    since = r.now;
    r.docs.forEach((d) => accept(d.kind, d.id, d.doc));
    status.state = "synced";
    tell();
  };
  return {
    where: "server",
    user: server.info.user,
    put: (kind, id, doc) => server.call("doc", { kind, id, doc }),
    follow() {
      const go = () => pull().catch(() => { status.state = "offline"; tell(); });
      go();
      setInterval(() => document.visibilityState === "visible" && go(), 20000);
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && go());
    },
  };
}

export async function open() {
  loadLocal();
  tell();
  try {
    backend = (await claudeBackend()) || (await serverBackend());
  } catch {
    backend = null;
  }
  status.where = backend?.where || "device";
  status.user = backend?.user || null;
  status.state = backend ? "synced" : "local";
  if (backend) {
    backend.follow();
    // Anything written while offline goes up now.
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k?.startsWith("pokey-dirty:")) push(...k.slice(12).split(/\/(.*)/).slice(0, 2));
      }
    } catch { /* fine */ }
  }
  tell();
}

/** Forget the copy on this device, for example after signing out. */
export function forget() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith("pokey")).forEach((k) => localStorage.removeItem(k));
  } catch { /* fine */ }
  KINDS.forEach((k) => data[k].clear());
}
