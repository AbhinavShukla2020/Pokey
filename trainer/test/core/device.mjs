// Devices, a server and a Claude account for testing js/store.js without a browser.
import fs from "node:fs";

const at = new URL("../../web/js/store.js", import.meta.url);
const pageNames = ["localStorage", "fetch", "window", "document", "navigator", "location", "addEventListener", "setTimeout", "clearTimeout", "setInterval", "Date"];
globalThis.pokeyPages = [];
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(f, what = "", ms = 3000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) throw new Error("waited too long: " + (what || f));
    await sleep(5);
  }
}

/** What a browser keeps between visits. `room` limits how many characters fit. */
export class Storage {
  constructor() {
    const hide = (k, value) => Object.defineProperty(this, k, { value, writable: true });
    hide("room", Infinity);
    hide("getItem", (k) => (Object.hasOwn(this, k) ? this[k] : null));
    hide("removeItem", (k) => delete this[k]);
    hide("setItem", (k, v) => {
      const used = Object.entries(this).reduce((n, [a, b]) => n + (a === k ? 0 : a.length + b.length), 0);
      if (used + k.length + String(v).length > this.room) throw new Error("QuotaExceededError");
      this[k] = String(v);
    });
  }
}

/** One open page: its own copy of store.js. Waiting times run 20 times faster. */
export async function page({ disk = new Storage(), net, claude, clock = 0, start = true } = {}) {
  const timers = new Set();
  const on = {};
  const p = { disk, net, timers, on };
  const FakeDate = class extends Date {
    static now() {
      return Date.now() + clock;
    }
  };
  globalThis.pokeyPages.push({
    localStorage: disk, window: claude ? { claude } : {}, location: { reload: () => (p.reloaded = true) }, navigator: { get onLine() { return !p.offline; } },
    document: { visibilityState: "visible", addEventListener() {} }, addEventListener: (k, f) => (on[k] = f), Date: FakeDate,
    fetch: async (path, o = {}) => {
      await sleep(2);
      if (p.closed || p.offline || !net) throw new TypeError("Failed to fetch");
      const r = net.handle(p, path, o);
      return { ok: r.status < 400, status: r.status, json: async () => JSON.parse(JSON.stringify(r.body)) };
    },
    setTimeout: (f, ms = 0) => { const t = setTimeout(f, ms / 20); timers.add(t); return t; },
    clearTimeout, setInterval: (f, ms) => { const t = setInterval(f, ms / 20); timers.add(t); return t; },
  });
  const src = `const {${pageNames}} = globalThis.pokeyPages[${globalThis.pokeyPages.length - 1}];\n` + fs.readFileSync(at, "utf8").replace(/from "\.\//g, `from "${new URL("./", at)}`);
  p.store = await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"));
  p.close = () => {
    p.closed = true;
    timers.forEach((t) => (clearTimeout(t), clearInterval(t)));
  };
  if (start) await p.store.open();
  return p;
}

/** The rules of trainer/server for documents and sign-in, in memory. A page's cookie is `page.who`. */
export class Server {
  users = new Map();
  fail = null; // a status to answer every write with
  handle(p, path, o) {
    const ok = (body) => ({ status: 200, body });
    const no = (status, error) => ({ status, body: { error } });
    const [name, q] = path.replace(/^api\//, "").split("?");
    const body = o.body ? JSON.parse(o.body) : {};
    if (name === "me") return ok({ user: p.who ? { id: p.who, email: p.who } : null, tutor: false, signups: true });
    if (name === "login" || name === "signup") {
      p.who = body.email;
      return ok({ user: { id: p.who, email: p.who } });
    }
    if (name === "logout") return (p.who = null), ok({});
    if (!p.who) return no(401, "Sign in first.");
    if (o.headers?.["x-pokey-user"] && o.headers["x-pokey-user"] !== p.who) return no(409, "Another account is signed in now.");
    if (!this.users.has(p.who)) this.users.set(p.who, { seq: 0, docs: new Map() });
    const u = this.users.get(p.who);
    if (name === "sync") {
      let since = +new URLSearchParams(q).get("since");
      if (since > u.seq) since = 0;
      return ok({ now: u.seq, more: false, docs: [...u.docs.values()].filter((d) => d.seq > since).sort((a, b) => a.seq - b.seq) });
    }
    if (name === "doc") {
      if (this.fail) return no(this.fail, "This account is full.");
      const k = body.kind + "/" + body.id;
      if (!Number.isSafeInteger(body.doc.at)) return no(400, "The document has no valid time.");
      if (u.docs.get(k)?.doc.at >= body.doc.at) return ok({ kept: false });
      u.docs.set(k, { kind: body.kind, id: body.id, doc: body.doc, seq: ++u.seq });
      return ok({ kept: true });
    }
    return no(404, "?");
  }
  doc(who, k) {
    return this.users.get(who)?.docs.get(k)?.doc;
  }
}

/** The account storage behind a page hosted on Claude: the last write stands, listeners hear every change. */
export class ClaudeAccount {
  lists = new Map();
  heard = new Set();
  fail = false;
  silent = false; // listeners hear nothing, as while permission is being asked
  cached = false; // answers come from an earlier visit
  refuse = null; // (key) -> an error code
  for(id = "u1") {
    const list = (path) => this.lists.get(path) || this.lists.set(path, new Map()).get(path);
    const snap = (path) => ({ metadata: { fromCache: this.cached }, docs: [...list(path)].map(([k, d]) => ({ id: k, data: () => structuredClone(d) })) });
    const db = {
      collection: (path) => ({
        doc: (key) => ({
          get: async () => ({ exists: list(path).has(key), data: () => structuredClone(list(path).get(key)), metadata: { fromCache: this.cached } }),
          set: async (d) => {
            await sleep(2);
            if (this.refuse?.(key)) throw Object.assign(new Error("no"), { code: this.refuse(key) });
            if (this.fail) throw new Error("write refused");
            list(path).set(key, structuredClone(d));
            this.heard.forEach((l) => l.path === path && setTimeout(() => l.next(snap(path)), 2));
          },
        }),
        onSnapshot: (next, error) => {
          this.heard.add({ path, next, error });
          if (!this.silent) setTimeout(() => next(snap(path)), 5);
        },
      }),
    };
    return { use: async (what) => (what === "db" ? db : { id: async () => id }) };
  }
}
