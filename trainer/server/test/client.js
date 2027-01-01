// Runs the app's own store.js without a browser: each device has its own storage, cookie and clock.
import fs from "node:fs";
import { join, mend } from "../../web/js/join.js";
import { day } from "../../web/js/util.js";

const SOURCE = fs.readFileSync(new URL("../../web/js/store.js", import.meta.url), "utf8").replace(/^import .*$/gm, "");
const NAMES = [...SOURCE.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]);
const run = new Function("day", "join", "mend", "window", "document", "localStorage", "fetch", "addEventListener", "navigator", "location", "setInterval", "Date",
  `${SOURCE.replace(/^export /gm, "")}\nreturn { ${NAMES.join(", ")} };`);

/** localStorage with a size limit, as a browser has. */
function storage() {
  const s = {};
  let room = Infinity;
  const used = () => Object.entries(s).reduce((n, [k, v]) => n + k.length + v.length, 0);
  const hide = (name, value) => Object.defineProperty(s, name, { value });
  hide("getItem", (k) => (Object.hasOwn(s, k) ? s[k] : null));
  hide("setItem", (k, v) => {
    if (used() - (Object.hasOwn(s, k) ? k.length + s[k].length : 0) + k.length + String(v).length > room) throw new Error("QuotaExceededError");
    s[k] = String(v);
  });
  hide("removeItem", (k) => void delete s[k]);
  hide("fill", (spare = 0) => (room = used() + spare));
  return s;
}

/** A browser on `base`. `clock` is how far its clock is off, in milliseconds. */
export function browser(base, { clock = 0 } = {}) {
  const ls = storage();
  const b = { ls, clock, online: true, cookie: "" };
  const fetchHere = async (path, o = {}) => {
    if (!b.online) throw new TypeError("offline");
    const r = await fetch(`${base}/${path}`, { ...o, keepalive: false, headers: { ...o.headers, origin: base, ...(b.cookie && { cookie: b.cookie }) } });
    const set = r.headers.get("set-cookie");
    if (set) b.cookie = set.split(";")[0];
    return r;
  };
  class Clock extends Date {
    static now() { return Date.now() + b.clock; }
  }
  /** Open the app afresh, in this browser. */
  b.open = async () => {
    const nothing = () => {};
    const s = run(day, join, mend, {}, { visibilityState: "visible", addEventListener: nothing }, ls, fetchHere, nothing, { onLine: true }, { reload: nothing }, nothing, Clock);
    await s.open();
    b.store = s;
    await b.until(() => s.status.state !== "starting");
    return s;
  };
  b.until = async (f) => {
    for (let i = 0; i < 200; i++) {
      if (f(b.store)) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("never happened: " + f + " " + JSON.stringify(b.store?.status));
  };
  /** Both ways, now. */
  b.sync = async () => {
    await b.store.syncNow();
    await b.until((s) => s.status.state !== "starting");
    return b.store.flush();
  };
  return b;
}
