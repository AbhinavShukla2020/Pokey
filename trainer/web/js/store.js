// Everything the player does, kept on their account and in step across devices.
//
// Three places it can live, best first: the Claude account behind a hosted page, this site's own
// server, and always a copy in the browser so the app opens at once and works offline.
// Records are small documents, one per session, card, chat or report, so two devices never
// overwrite each other's history.
//
// The browser's copy is kept apart for each account:
//   pokey:<kind>:<id>            played before signing in
//   pokey@<account>:<kind>:<id>  that account's documents
//   pokey-dirty...               what still has to go up, named the same two ways
//   pokey-owner                  the account this browser last opened

import { join, mend } from "./join.js";
import { day } from "./util.js";

const KINDS = ["sessions", "cards", "chats", "meta"];
const data = Object.fromEntries(KINDS.map((k) => [k, new Map()]));
const watchers = new Set();
let backend = null;
let owner = null; // {id, email} of the account whose documents are in `data`, or null before any sign-in
/** "kind/id" -> "1" for a changed document, or the time it was deleted. */
const dirty = new Map();
/** "kind/id" -> why the account will not take it. Tried again when it changes or the app restarts. */
const stuck = new Map();
/** "kind/id" of documents this browser had no room for in their present version: they last as long as the page, unless the account has them. */
const loose = new Set();
/** The ones that would be gone with the page. While the account opens or takes them it is too early to say. */
const atRisk = () => !["starting", "synced"].includes(status.state) && [...loose].some((k) => !owner || dirty.has(k));
/** "kind/id" -> when it was deleted, so that one made again under the same name counts as later. */
const buried = new Map();

/**
 * where   "claude", "server" or "device"
 * state   "starting", "synced", "offline", "signed-out" (the session ended), "held" (signed in, but the server waits for
 *         something first: see `wait` in server.info.user) or "local" (no account)
 * user    the account, also while offline or signed out by the server
 * server  "yes", "none" (this copy of the app has no server) or "unreachable"
 * pending how many changes are not on the account yet
 * stale   the page still holds what somebody else did (the table, the last chat): it has to be loaded afresh
 * problem a sentence when something cannot be saved, else ""
 */
export const status = {
  where: "device", state: "starting", user: null, server: "none", stale: false,
  /** Something here is kept nowhere: `blocked` where the browser saves nothing at all, `full` where it has no more room. */
  get full() { return atRisk() && ls.keys().length > 0; },
  get blocked() { return atRisk() && !ls.keys().length; },
  get pending() { return owner ? dirty.size : 0; },
  get problem() {
    return [...stuck.values()][0] || (this.blocked ? "This browser does not let the app save anything, so your hands are gone when you close it." : this.full ? "This browser's storage is full, so new hands may be lost when you close the app." : "");
  },
};
/** The same in a few words, for the menu. */
export function statusText() {
  if (status.state === "starting") return "Opening your account";
  if (status.state === "held") return "Waiting for you";
  if (status.state === "signed-out") return "Signed out, saved on this device";
  if (atRisk()) return status.blocked ? "Not saved on this device" : "Storage full, not everything is saved";
  if (status.where === "device") return "Saved on this device";
  if (status.state === "offline") return "Offline, will sync later";
  return stuck.size ? "Some changes are not synced" : "Synced to your account";
}

/* The copy in this browser */

const side = () => (owner ? "@" + owner.id : "");
const docKey = (kind, id) => `pokey${side()}:${kind}:${id}`;
const dirtyKey = (k) => `pokey-dirty${side()}:${k}`;
const ls = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null; // storage is blocked
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
      return true;
    } catch {
      return false;
    }
  },
  drop(k) {
    try {
      localStorage.removeItem(k);
    } catch { /* nothing to do */ }
  },
  keys() {
    try {
      return Object.keys(localStorage);
    } catch {
      return [];
    }
  },
};
const parse = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/** Write to the browser, making room if need be. */
function write(at, text) {
  if (ls.set(at, text)) return true;
  // Full. The oldest history that is safely on the account can go; it comes back with the next sync.
  if (owner) {
    const old = ["sessions", "chats"].flatMap((kd) => [...data[kd]].filter(([i]) => !dirty.has(kd + "/" + i)).map(([i, d]) => [d.at || 0, docKey(kd, i)])).sort((a, b) => a[0] - b[0]);
    const here = new Set(ls.keys());
    for (const [, key] of old) {
      if (!here.has(key)) continue;
      ls.drop(key);
      if (ls.set(at, text)) return true;
    }
  }
  return false;
}
function saveLocal(kind, id, doc) {
  const k = kind + "/" + id;
  write(docKey(kind, id), JSON.stringify(doc)) ? loose.delete(k) : loose.add(k); // status.problem tells the player where nothing else holds it
}
/** Is this document kept nowhere but on this page? */
export const unsaved = (kind, id) => atRisk() && loose.has(kind + "/" + id);
/** Room was made: what had none before is written now. */
function retry() {
  for (const k of [...loose]) {
    const [kind, id] = k.split(/\/(.*)/);
    const doc = data[kind].get(id);
    doc ? saveLocal(kind, id, doc) : loose.delete(k);
  }
}
/** The version in the browser where another tab wrote a later one than this page knows, else undefined. */
function elsewhere(kind, id) {
  const text = loose.has(kind + "/" + id) ? null : ls.get(docKey(kind, id));
  const doc = text && parse(text);
  return doc && (doc.at || 0) > (data[kind].get(id)?.at || 0) ? mend(kind + "/" + id, doc) : undefined;
}
function loadLocal() {
  KINDS.forEach((k) => data[k].clear());
  dirty.clear();
  stuck.clear();
  buried.clear();
  loose.clear();
  const docs = `pokey${side()}:`;
  const marks = `pokey-dirty${side()}:`;
  for (const k of ls.keys()) {
    if (k.startsWith(marks)) dirty.set(k.slice(marks.length), ls.get(k));
    if (!k.startsWith(docs)) continue;
    const [kind, ...id] = k.slice(docs.length).split(":");
    const doc = data[kind] && parse(ls.get(k));
    if (doc) data[kind].set(id.join(":"), mend(kind + "/" + id.join(":"), doc));
  }
}
function mark(kind, id, v = "1") {
  const k = kind + "/" + id;
  dirty.set(k, v);
  stuck.delete(k);
  write(dirtyKey(k), v);
}
function clean(k) {
  dirty.delete(k);
  stuck.delete(k);
  ls.drop(dirtyKey(k));
}
/** Remove this account's copy from the browser; `synced` keeps whatever has not gone up. */
function wipe(synced) {
  for (const k of ls.keys()) {
    if (k.startsWith(`pokey-dirty${side()}:`)) synced || ls.drop(k);
    else if (k.startsWith(`pokey${side()}:`)) (synced && dirty.has(k.slice(`pokey${side()}:`.length).replace(":", "/"))) || ls.drop(k);
  }
}

let soon;
const tell = () => {
  clearTimeout(soon);
  soon = setTimeout(() => watchers.forEach((f) => f()), 30);
};
export const watch = (f) => (watchers.add(f), () => watchers.delete(f));

/** Always later than the version or deletion it replaces, even when that came from a device with a fast clock. */
const nextTime = (kind, id) => Math.max(Date.now(), 1 + Math.max(data[kind].get(id)?.at || 0, buried.get(kind + "/" + id) || 0, +dirty.get(kind + "/" + id) || 0));

/** Take a document from the account if it is newer than ours. */
function accept(kind, id, doc) {
  if (!data[kind] || !doc) return;
  const k = kind + "/" + id;
  const mine = data[kind].get(id);
  const sent = doc;
  doc = mend(k, doc);
  const at = doc.at || 0;
  const waiting = dirty.get(k);
  if (!mine && +waiting > at) return; // we deleted it later
  const joined = join(k, mine, doc);
  if (joined) return keep(kind, id, joined);
  // A deletion always comes later than what it deletes. With the same time it is our own document, which a version of
  // December 2026 or before took for a deleted one (see mend): the account gets it back.
  if (mine && at && mine.at === at && doc.gone === true) return keep(kind, id, { ...mine, at: at + 1 });
  // Settings made before signing in carry time 1 (see PERSONAL); between two such, the account's stay.
  if (mine && (mine.at || 0) >= at && !(at === 1 && mine.at === 1)) {
    if (mine.at > at && !waiting) keep(kind, id, mine); // the account was put back to an older copy
    return;
  }
  if (doc !== sent) return keep(kind, id, { ...doc, at: at + 1 }); // so that the account holds it mended too
  clean(k);
  if (doc.gone === true) {
    buried.set(k, at);
    data[kind].delete(id);
    ls.drop(docKey(kind, id));
  } else {
    data[kind].set(id, doc);
    saveLocal(kind, id, doc);
  }
  tell();
}
/** Hold a document here and send it up. */
function keep(kind, id, doc) {
  mark(kind, id);
  data[kind].set(id, doc);
  saveLocal(kind, id, doc);
  push(kind + "/" + id);
  tell();
}

/* Sending: a few at a time, never two of the same document at once, always its latest version */

const waiting = new Set();
const sending = new Set();
let pumping;
function push(k, wait = 400) {
  if (!backend || !dirty.has(k) || stuck.has(k)) return;
  waiting.add(k);
  pumping ??= setTimeout(pump, wait);
}
const pushAll = (kind = "") => [...dirty.keys()].forEach((k) => k.startsWith(kind) && push(k, 0));
function pump() {
  clearTimeout(pumping);
  pumping = null;
  for (const k of waiting) {
    if (!backend || sending.size >= 4) return;
    if (sending.has(k)) continue;
    waiting.delete(k);
    sending.add(k);
    send(k, backend).finally(() => {
      sending.delete(k);
      if (waiting.size) pump();
      tell();
    });
  }
}
async function send(k, to) {
  const [kind, id] = k.split(/\/(.*)/);
  const version = () => data[kind]?.get(id)?.at ?? +dirty.get(k);
  const at = version();
  const doc = data[kind]?.get(id) || { gone: true, at };
  if (!data[kind] || (doc.gone === true && !(at > 1))) return clean(k); // a mark left without its document
  try {
    const r = await to.put(kind, id, doc);
    if (to !== backend) return;
    status.state = "synced";
    if (version() === at) clean(k);
    else push(k);
    if (r?.kept === false) to.pull?.().catch(() => {});
  } catch (e) {
    if (to !== backend) return;
    if (barred(e)) connect();
    else if (e.status === 400 || e.status === 413) stuck.set(k, `Some changes cannot be saved to your account. ${e.message}`);
    else {
      status.state = "offline";
      waiting.clear(); // they stay marked, and go up with the next successful sync
    }
  }
}
/** Send everything now. Resolves to how many changes are still only on this device. */
export async function flush(ms = 8000) {
  const end = Date.now() + ms;
  stuck.clear();
  pushAll();
  while (backend && (waiting.size || sending.size) && Date.now() < end) await new Promise((r) => setTimeout(r, 40));
  return owner ? dirty.size : 0;
}

/** Fetch and send right now, for a button. Resolves like flush(). */
export async function syncNow() {
  if (!backend) await connect();
  else if (backend.pull) await sync();
  return flush();
}

/** A document as the pages read it: without answers that are empty or no list at all, which no page can show. One damaged session closed every page that counts answers. What is stored stays as it is, here and in the account. */
const sound = new WeakMap();
const full = (x) => !!x && typeof x === "object";
function read(kind, doc) {
  if (!full(doc) || Array.isArray(doc)) return undefined;
  const bad = kind !== "sessions" ? [] : ["hands", "asks"].filter((k) => doc[k] !== undefined && !(Array.isArray(doc[k]) && doc[k].every(full)));
  if (!bad.length) return doc;
  if (!sound.has(doc)) sound.set(doc, { ...doc, ...Object.fromEntries(bad.map((k) => [k, Array.isArray(doc[k]) ? doc[k].filter(full) : []])) });
  return sound.get(doc);
}
export const all = (kind) => [...data[kind].entries()].flatMap(([id, d]) => ((x) => (x ? [{ id, ...x }] : []))(read(kind, d)));
export const get = (kind, id) => read(kind, data[kind].get(id));
export function put(kind, id, doc) {
  // Another tab may have written since this page last heard of it: what was added there counts too.
  const there = elsewhere(kind, id);
  const d = { ...doc, at: Math.max(nextTime(kind, id), 1 + (there?.at || 0)) };
  delete d.id;
  // A run of practice writes the answers it knows of itself, so those of a second tab in the same session are added every time.
  keep(kind, id, join(kind + "/" + id, there || (kind === "sessions" ? data[kind].get(id) : undefined), d) || d);
  if (loose.size && !loose.has(kind + "/" + id)) retry(); // this one found room: perhaps the others do by now
}
export function remove(kind, id) {
  const at = nextTime(kind, id);
  data[kind].delete(id);
  ls.drop(docKey(kind, id)); // first, so that a full browser has room for the mark
  buried.set(kind + "/" + id, at);
  mark(kind, id, String(at));
  if (loose.size) retry();
  push(kind + "/" + id);
  tell();
}

/* A copy of everything as one text: how a history moves from claude.ai to our own server, or back */

export const copyOut = () => JSON.stringify({ app: "pokey", saved: new Date().toISOString(), ...Object.fromEntries(KINDS.map((k) => [k, all(k)])) });
const answers = (docs) => docs.reduce((n, d) => n + (Array.isArray(d?.hands) ? d.hands.length : 0), 0);

/**
 * Add what a copy holds: the text of copyOut(), or the file our server gives (api/export). Nothing is deleted. Of a document that is on
 * both sides the later version stands, or both together where join.js can join them, so adding the same copy twice changes nothing.
 * Returns {taken, kept, hands}: documents added or changed, documents left as they were, practice answers in the copy.
 */
export function copyIn(text) {
  const c = parse(String(text).replace(/^\uFEFF/, "").trim());
  const old = c?.app === "pokey" && !Array.isArray(c.docs);
  if (c?.app !== "pokey" || (old && !KINDS.some((k) => Array.isArray(c[k])))) throw new Error("That is not a whole copy of Pokey data. It starts with {\"app\":\"pokey\" and ends with a curly bracket.");
  const docs = old ? KINDS.flatMap((kind) => (Array.isArray(c[kind]) ? c[kind] : []).filter((x) => x && typeof x === "object").map(({ id, ...doc }) => ({ kind, id, doc }))) : c.docs;
  const hands = answers(docs.filter((d) => d?.kind === "sessions").map((d) => d.doc));
  // Where this account has played less than the copy, it is the new one, and the settings it began with give way.
  const moving = hands > answers([...data.sessions.values()]);
  let taken = 0;
  let kept = 0;
  for (const d of docs) {
    const { kind, id } = d || {};
    if (!KINDS.includes(kind) || typeof id !== "string" || !/^[\w-]{1,128}$/.test(id) || !d.doc || typeof d.doc !== "object" || Array.isArray(d.doc) || d.doc.gone === true) {
      kept++;
      continue;
    }
    const k = kind + "/" + id;
    const at = moving && PERSONAL.has(k) ? nextTime(kind, id) : Number.isSafeInteger(d.doc.at) && d.doc.at > 0 ? Math.min(d.doc.at, Date.now()) : 1;
    const doc = mend(k, { ...d.doc, at });
    const mine = data[kind].get(id);
    const both = join(k, mine, doc);
    if (both) keep(kind, id, both);
    else if (mine ? at > (mine.at || 0) : !(buried.get(k) >= at)) keep(kind, id, doc);
    else {
      kept++;
      continue;
    }
    taken++;
  }
  return { taken, kept, hands };
}

/* Accounts */

/** Written afresh on every device (the plan as soon as Home opens), so the account's version wins over one made before signing in. */
const PERSONAL = new Set(["meta/settings", "meta/profile", "meta/plan"]);

/** Show this account's documents. What was played before signing in moves to it, unless `adopt` is false. */
function become(user, adopt = true) {
  if (owner?.id === user.id) {
    owner = user;
    ls.set("pokey-owner", JSON.stringify(user));
    return;
  }
  let mine = [];
  if (owner) wipe(true);
  else if (adopt) {
    mine = KINDS.flatMap((kind) => [...data[kind]].map(([id, doc]) => [kind, id, doc]));
    wipe(false);
  }
  owner = user;
  ls.set("pokey-owner", JSON.stringify(user));
  loadLocal();
  for (const [kind, id, doc] of mine) {
    const at = PERSONAL.has(kind + "/" + id) ? 1 : doc.at || 1;
    if (!((data[kind].get(id)?.at || 0) >= at)) keep(kind, id, { ...doc, at });
  }
  tell();
}
/** Back to the state before any sign-in, leaving nothing of the account behind. */
function leave() {
  backend = null;
  waiting.clear();
  wipe(false);
  owner = null;
  ls.drop("pokey-owner");
  loadLocal();
  if (server.info) server.info.user = null;
  Object.assign(status, { where: "device", state: "local", user: null });
  tell();
}

/** The session is over, somebody else's, or the server now waits for something before it goes on. */
const barred = (e) => e.status === 401 || e.status === 409 || (e.status === 403 && /^(notice|switched_off)$/.test(e.code));
/** The server wants something first, so nobody's documents are opened yet. */
function hold(info) {
  server.info = info;
  Object.assign(status, { where: "device", state: "held", user: info.user });
  tell();
}
/** Whether hands from before signing in go to the account. The way to Google and back loads the page again, so the answer is kept for that long. */
export const adoptLater = (yes) => tab("pokey-adopt", yes ? null : "0");
function tab(k, v) {
  try {
    if (v === undefined) return sessionStorage.getItem(k);
    v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v);
  } catch { /* not here: then as usual */ }
  return null;
}

/** `how` is "login", "signup", "google/join" or "google/link". Rejects with a sentence for the player. */
export async function signIn(how, fields, { adopt = tab("pokey-adopt") !== "0" } = {}) {
  const was = owner;
  const other = KINDS.some((k) => data[k].size);
  const r = await server.call(how, fields);
  if (r.user.wait) return adoptLater(adopt), hold({ ...server.info, user: r.user });
  adoptLater(true);
  server.info = { ...server.info, user: r.user };
  become(r.user, adopt);
  if (was ? was.id !== r.user.id : other && !adopt) status.stale = true;
  attach(serverBackend());
}
/** "I have read who can see what I do here." */
export async function agree() {
  await server.call("accept", { accept: true }, server.info?.user?.id);
  await connect();
}
/** Off to Google. `prove`: only to confirm who is signed in, before a change that matters. */
export async function toGoogle(prove) {
  // In the iPhone app this answers only when the phone's sign-in sheet has closed, with the way back already in the address (ios/Pokey/Core/Api.swift).
  const { url } = await server.call("google/start", prove ? { prove: true } : {}, undefined, window.pokeyApp ? 15 * 60e3 : undefined);
  location.assign(url);
}
/**
 * What stands between this visitor and the app, on a server that asks for an account: "" nothing, "in" nobody is signed in,
 * "notice" or "off" the server waits, "away" it cannot be reached and nobody was signed in here. Whoever was signed in goes on without a connection.
 */
export function gate() {
  if (window.claude || window.pokeyApp) return "";
  const info = server.info;
  if (info) return info.user ? info.user.wait || "" : info.required ? "in" : "";
  return !owner && status.server === "unreachable" && ls.get("pokey-needs-account") ? "away" : "";
}
/** Open at once? Not where an account is needed (the server's cookie says so, or it did last time) and this browser does not know whose it is. */
export const known = () => !!(parse(ls.get("pokey-owner")) || globalThis.claude || globalThis.pokeyApp) || !(ls.get("pokey-needs-account") || /(^|; )pokey_door=1/.test(document.cookie));

/**
 * Resolves to {ok, left}. When changes are not on the account yet it stops and says how many, unless forced.
 * It also stops (with `only`) when the server no longer knows this sign-in: the account may be gone, and
 * then the copy here is the only one.
 */
export async function signOut({ force = false } = {}) {
  const left = await flush();
  const only = status.state === "signed-out" && KINDS.some((k) => data[k].size);
  if ((left || only) && !force) return { ok: false, left, only };
  await server.call("logout", {});
  leave();
  status.stale = true;
  return { ok: true, left: 0 };
}
export const signOutOthers = () => server.call("logout-others", {}, owner?.id);
export const changePassword = (current, next) => server.call("password", { current, next }, owner?.id);
export async function deleteAccount(password) {
  await server.call("delete-account", { password }, owner?.id || server.info?.user?.id);
  leave();
  status.stale = true;
}

/* The two kinds of account */

const limit = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("timeout")), ms))]);

async function claudeBackend() {
  const c = window.claude;
  const [db, user] = await Promise.all([limit(c.use("db"), 15000), limit(c.use("user"), 15000)]);
  const id = db && user && (await user.id());
  if (!id) return null;
  const col = (kind) => db.collection(`data/users/${id}/lists/${kind}`);
  // Kinds whose documents on the account are known. Before that a write could cover something newer.
  const heard = new Set();
  const b = {
    where: "claude",
    user: { id: "claude-" + String(id).replace(/[^\w-]/g, "_") },
    async put(kind, key, doc) {
      const at = col(kind).doc(key);
      try {
        if (!heard.has(kind)) {
          const there = await at.get();
          if (there.metadata?.fromCache) throw new Error("the account has not answered");
          if (there.exists && (there.data().at || 0) > (doc.at || 0)) return void accept(kind, key, there.data());
        }
        await at.set(JSON.parse(JSON.stringify(doc)));
      } catch (e) {
        // These two never pass by waiting, so they must not hold up the rest or read as being offline.
        if (e?.code === "quota_exceeded") throw Object.assign(new Error("Its storage is full."), { status: 413 });
        if (e?.code === "invalid_argument") throw Object.assign(new Error("Claude did not accept them."), { status: 400 });
        throw e;
      }
    },
    /** Is the account there again? Nobody says so where nothing had changed meanwhile. */
    async ask() {
      const there = await limit(col("meta").doc("settings").get(), 15000);
      if (b !== backend || there.metadata?.fromCache || status.state !== "offline") return;
      status.state = "synced";
      tell();
    },
    follow() {
      status.state = "synced";
      const listen = (kind) => {
        if (b !== backend) return;
        col(kind).onSnapshot(
          (snap) => {
            snap.docs.forEach((d) => accept(kind, d.id, d.data()));
            if (snap.metadata?.fromCache) return; // a copy from an earlier visit; the account's own answer follows
            heard.add(kind);
            if (status.state === "offline" && !dirty.size) (status.state = "synced"), tell();
            pushAll(kind + "/"); // only now, so that nothing old here replaces something newer there
          },
          (e) => {
            // A listener that ends stays dead, and what other devices do would never arrive.
            heard.delete(kind);
            if (b !== backend) return;
            status.state = "offline";
            tell();
            if (e?.code !== "invalid_argument") setTimeout(() => listen(kind), 20000);
          },
        );
      };
      KINDS.forEach(listen);
      setTimeout(() => b === backend && pushAll(), 15000);
    },
  };
  return b;
}

/** This site's own server, when the app is hosted outside Claude. */
export const server = {
  async call(path, body, as, ms = 30000) {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const headers = { ...(text !== undefined && { "content-type": "application/json" }), ...(as && { "x-pokey-user": as }) };
    let r;
    try {
      // A small last write still goes out while the page is closing.
      r = await fetch("api/" + path, { method: text === undefined ? "GET" : "POST", headers, body: text, signal: AbortSignal.timeout?.(ms), keepalive: document.visibilityState === "hidden" && !!text && text.length < 20000 });
    } catch {
      throw Object.assign(new Error("The server could not be reached. Check your connection."), { code: "offline" });
    }
    const v = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(v.error || "The server could not be reached."), { status: r.status, code: v.code });
    return v;
  },
  info: null,
};
function serverBackend() {
  const me = owner.id;
  let since = 0;
  let pulling;
  let seen = new Set();
  const b = {
    where: "server",
    user: owner,
    put: (kind, id, doc) => server.call("doc", { kind, id, doc }, me),
    /** Everything new since last time, then whatever waits here. One at a time. */
    pull: () => (pulling ??= (async () => {
      for (let more = true; more; ) {
        const r = await server.call("sync?since=" + since, undefined, me);
        if (b !== backend) return;
        if (r.now < since) seen = new Set(); // the server went back to an older copy and sent everything again
        since = r.now;
        more = r.more;
        for (const d of r.docs) {
          seen?.add(d.kind + "/" + d.id);
          accept(d.kind, d.id, d.doc);
        }
      }
      // Deleted documents leave a note behind, so one the account has never heard of was lost there.
      if (seen) for (const kind of KINDS) for (const id of data[kind].keys()) if (!seen.has(kind + "/" + id)) mark(kind, id);
      seen = null;
      status.state = "synced";
      pushAll();
      tell();
    })().finally(() => (pulling = null))),
    follow() {
      status.state = "starting";
      sync();
    },
  };
  return b;
}
const sync = () => backend.pull().catch((e) => {
  if (barred(e)) return connect();
  status.state = "offline";
  tell();
});

function attach(b) {
  backend = b;
  status.where = b.where;
  status.user = b.user;
  b.follow();
  tell();
}

/** Find out who is signed in here, and open their documents. */
let connecting;
const connect = () => (connecting ??= find().finally(() => ((connecting = null), tell())));
async function find() {
  backend = null;
  const here = (where, state) => Object.assign(status, { where, state, user: owner });
  if (window.claude?.use) {
    const b = await claudeBackend().catch(() => null);
    if (!b) return here("device", "local");
    become(b.user);
    return attach(b);
  }
  let info;
  try {
    info = await limit(server.call("me"), 6000);
  } catch (e) {
    server.info = null;
    status.server = e.status === 404 ? "none" : "unreachable";
    return status.server === "unreachable" && owner ? here("server", "offline") : here("device", "local");
  }
  if (!("signups" in info)) {
    status.server = "none"; // some other site's idea of an answer
    return here("device", "local");
  }
  server.info = info;
  status.server = "yes";
  info.required ? ls.set("pokey-needs-account", "1") : ls.drop("pokey-needs-account");
  if (!info.user) return here("device", owner ? "signed-out" : "local");
  if (info.user.wait) return hold(info);
  become(info.user, tab("pokey-adopt") !== "0");
  adoptLater(true);
  attach(serverBackend());
}

function look() {
  if (document.visibilityState !== "visible" || !navigator.onLine || connecting) return;
  if (backend?.pull) sync();
  else if (backend) dirty.size ? pushAll() : status.state === "offline" && backend.ask().catch(() => {});
  else if (window.claude?.use ? status.state === "local" && tries++ < 20 : (status.server === "unreachable" || status.state === "signed-out" || status.state === "held")) connect();
}
let tries = 0; // Claude's storage can take longer to open than the app waits for it

/** Take what other tabs wrote while this page was put away and heard nothing (it comes back from the browser's memory as it was). */
function reread() {
  if ((parse(ls.get("pokey-owner"))?.id) !== owner?.id) return location.reload();
  const [docs, marks] = [`pokey${side()}:`, `pokey-dirty${side()}:`];
  for (const key of ls.keys()) if (key.startsWith(marks) || key.startsWith(docs)) heard({ key, newValue: ls.get(key) });
}
/** A page left open over midnight, as an app on a phone often is, would go on showing yesterday: whoever watches is told of the new day. */
let shown = day();
function newDay() {
  if (document.visibilityState !== "visible" || shown === day()) return;
  shown = day();
  tell();
}

/** Another tab changed something. */
function heard({ key, newValue }) {
  if (key === "pokey-owner") {
    if (parse(newValue)?.id !== owner?.id) location.reload();
    return;
  }
  const docs = `pokey${side()}:`;
  const marks = `pokey-dirty${side()}:`;
  if (key?.startsWith(marks)) {
    const k = key.slice(marks.length);
    const [kind, id] = k.split(/\/(.*)/);
    if (!newValue) return void dirty.delete(k);
    dirty.set(k, newValue);
    if (+newValue > (data[kind]?.get(id)?.at || 0) && +newValue > 1) {
      data[kind]?.delete(id);
      buried.set(k, +newValue);
    }
    tell();
  } else if (key?.startsWith(docs) && newValue) {
    const [kind, ...id] = key.slice(docs.length).split(":");
    const doc = parse(newValue);
    const mine = data[kind]?.get(id.join(":"));
    if (!doc || !data[kind] || (mine && (mine.at || 0) >= (doc.at || 0))) return;
    data[kind].set(id.join(":"), mend(kind + "/" + id.join(":"), doc));
    tell();
  }
}

export async function open() {
  owner = parse(ls.get("pokey-owner"));
  if (typeof owner?.id !== "string") owner = null;
  loadLocal();
  tell();
  addEventListener("storage", heard);
  addEventListener("pageshow", (e) => e.persisted && reread());
  addEventListener("online", look);
  addEventListener("offline", () => {
    if (backend) status.state = "offline";
    tell();
  });
  document.addEventListener("visibilitychange", () => (document.visibilityState === "visible" ? (newDay(), look()) : pump()));
  setInterval(() => (newDay(), look()), 20000);
  await connect();
}

/** Forget every copy on this device, whoever it belongs to. */
export function forget() {
  ls.keys().filter((k) => k.startsWith("pokey")).forEach(ls.drop);
  owner = null;
  loadLocal();
}
