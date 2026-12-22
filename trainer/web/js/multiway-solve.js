// Turns and rivers with three or more players, solved on this device (engine/src/crowd.rs). A solved street is added to its pot
// (multiway-lib.js) and from then on reads like a stored one. Flops are never solved here: a good one takes a computer many minutes.
//
//   solveStreet(pot, k, path, card, opt)   the street that follows line `path` of street `k` with this card: its number in pot.streets.
//     opt: {ms: the longest it may take, signal, enough: a signal to stop early and show what there is, onProgress({ready, gain, iters}), lane: "front" | "back", more: solve on although it is there}
//     The street has `settled`: whether the engine finds it exact enough to grade answers. The limit lives in crowd.rs only.
//   keptStreets(pot, k, path, card?)   takes in what an earlier visit has solved and kept, without solving
//   placeAt(pot, text)   the decision a key names ("0.0.0.0~2s.1"), solving what is missing
//
// Streets exact enough to grade by are kept on the device, so that an old hand opens at once.
// The two lanes are workers of their own: "front" for what somebody is waiting for, "back" for what may be wanted later.
import { start } from "./engine.js";
import { name, parse } from "./cards.js";

export const SLICE = 400; // ms between looks at whether to stop
const lanes = {};
function lane(id) {
  return (lanes[id] ??= { chain: Promise.resolve(), w: null, at: null, idle: 0 });
}
const stopped = () => Object.assign(new Error("stopped"), { stopped: true });

/** Run a job on a lane once the one before it is over. The worker goes when it has had nothing to do for a while. */
function queue(l, job) {
  clearTimeout(l.idle);
  const run = l.chain.then(async () => {
    clearTimeout(l.idle);
    l.w ??= start({});
    await l.w.ready;
    return job(l);
  });
  l.chain = run.catch(() => {}).then(() => {
    clearTimeout(l.idle);
    l.idle = setTimeout(() => (l.w?.end(), (l.w = l.at = null)), 90000);
    l.idle?.unref?.();
  });
  return run;
}
/* ---------- kept on the device ---------- */

const MOST = 40;
let base;
const db = () => (base ??= new Promise((res) => {
  try {
    const q = indexedDB.open("pokey-multi", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("streets", { keyPath: "key" }).createIndex("at", "at");
    q.onsuccess = () => res(q.result);
    q.onerror = q.onblocked = () => res(null);
  } catch {
    res(null); // a page that may not store anything solves again
  }
}));
async function shelf(mode, fn) {
  const d = await db();
  if (!d) return null;
  return new Promise((res) => {
    try {
      const t = d.transaction("streets", mode);
      const q = fn(t.objectStore("streets"));
      t.oncomplete = () => res(q?.result ?? null);
      t.onerror = t.onabort = () => res(null);
    } catch {
      res(null);
    }
  });
}
// A pot that has been solved again since has another size, and what followed from it no longer fits. The first number changes when
// what is kept gets better (2: equities on rivers).
const keyOf = (pot, k, path, card) => `2|${pot.id}|${pot.data.byteLength}|${[pot.streets[k].tag, ...path].join(".")}~${name(card)}`;
async function keep(key, street, data) {
  await shelf("readwrite", (s) => void s.put({ key, street, data, at: Date.now() }));
  const all = await shelf("readonly", (s) => s.index("at").getAllKeys());
  if (all?.length > MOST) await shelf("readwrite", (s) => void all.slice(0, all.length - MOST).forEach((x) => s.delete(x)));
}

/** Take in the next cards that were solved here on an earlier day, all of them or one. Solves nothing. Returns how many came. */
export async function keptStreets(pot, k, path, only = null) {
  const top = keyOf(pot, k, path, 0).slice(0, -2);
  const keys = ((await shelf("readonly", (s) => s.getAllKeys())) || []).filter((x) => x.startsWith(top) && x.length === top.length + 2);
  let n = 0;
  for (const key of keys) {
    const c = parse(key.slice(-2))[0];
    if ((only !== null && c !== only) || pot.live(k, path, c) !== undefined) continue;
    const old = await shelf("readonly", (s) => s.get(key));
    if (old && pot.live(k, path, c) === undefined) pot.add(k, path, c, old.street, old.data), n++;
  }
  return n;
}

/* ---------- solving ---------- */

const fail = (l) => (e) => {
  // After a crash the worker is of no more use.
  if (!e.stopped) l.w?.end(), (l.w = l.at = null);
  throw e;
};

/** What the engine is told: everybody still in, in the order they act, with the ranges the line leaves them. */
export function request(pot, k, path, card) {
  const e = pot.ending(k, path);
  if (!e) throw new Error("That line does not end the street.");
  return {
    op: "multi", board: pot.streets[k].board + name(card), pot: e.pot, agg: e.agg < 0 ? undefined : e.agg,
    seats: e.who.map((q) => ({ stack: e.stacks[q], in: e.put[q], range: [...e.reach[q]].map((w, c) => [c, Math.round(w * 1e4) / 1e4]).filter((x) => x[1] > 0) })),
  };
}

export const bytes = (t) => {
  const s = atob(t);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
};

export function solveStreet(pot, k, path, card, { ms = 60000, signal, enough, onProgress, lane: id = "front", more = false } = {}) {
  const had = pot.live(k, path, card);
  if (had !== undefined && (!more || pot.streets[had].settled)) return Promise.resolve(had);
  const l = lane(id);
  return queue(l, async () => {
    const check = () => {
      if (signal?.aborted) throw stopped();
    };
    check();
    const again = pot.live(k, path, card);
    if (again !== undefined && !more) return again;
    const token = keyOf(pot, k, path, card);
    const old = again === undefined && (await shelf("readonly", (s) => s.get(token)));
    check();
    if (old) return pot.add(k, path, card, old.street, old.data);
    // The same spot goes on from where it was left, if nothing else has been solved since.
    if (l.at !== token) {
      l.at = null;
      await l.w.call(request(pot, k, path, card));
      l.at = token;
    }
    const t0 = performance.now();
    let p;
    do {
      p = await l.w.call({ op: "multiMore", ms: SLICE });
      check();
      onProgress?.({ ...p, ms: performance.now() - t0 });
    } while (!p.settled && !enough?.aborted && performance.now() - t0 < ms);
    // The engine deals fewer hands out for the equities of a river. With its own number they were up to 8 points off.
    const river = pot.streets[k].cards.length === 4;
    const r = await l.w.call({ op: "multiStreet", ...(river && { runs: 4000 }) });
    check();
    const [street, data] = [{ ...r.street, live: true, settled: r.settled, unit: r.unit }, bytes(r.data)];
    if (street.settled) await keep(token, street, data);
    return pot.add(k, path, card, street, data, again);
  }).catch(fail(l));
}

/** "0.0.0.0~2s.1" as [{path: [0, 0, 0, 0]}, {card, path: [1]}]: a stored place, then streets solved here. */
export function readKey(text) {
  return String(text).split("~").map((t, i) => {
    const [a, ...path] = t.split(".");
    return i ? { card: parse(a)[0], path: path.map(Number) } : { k: Number(a), path: path.map(Number) };
  });
}
export const ROUGH = "This device did not get far enough with that street to grade an answer fairly.";
export async function placeAt(pot, text, opt = {}) {
  const [first, ...rest] = readKey(text);
  let { k, path } = first;
  for (const x of rest) {
    k = await solveStreet(pot, k, path, x.card, opt);
    if (!pot.streets[k].settled) throw new Error(ROUGH);
    path = x.path;
  }
  return pot.node(k, path);
}
