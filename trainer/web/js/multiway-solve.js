// Turns and rivers with three or more players, solved on this device (engine/src/crowd.rs). A solved street is added to its pot
// (multiway-lib.js) and from then on reads like a stored one. Flops are never solved here: a good one takes a computer many minutes.
//
//   solveStreet(pot, k, path, card, opt)   the street that follows line `path` of street `k` with this card: its number in pot.streets.
//     opt: {ms: the longest it may take, signal, enough: a signal to stop early and show what there is, onProgress({ready, gain, iters}), lane: "front" | "back", more: solve on although it is there,
//     patient: on a computer, go on after `ms` until it is settled, as long as the page is in front,
//     spare: nobody waits for it, so it lets the front lane go first and rests when the device should}
//     The street has `settled`: whether the engine finds it exact enough to grade answers. The limit lives in crowd.rs only.
//   keptStreets(pot, k, path, card?)   takes in what an earlier visit has solved and kept, without solving
//   placeAt(pot, text)   the decision a key names ("0.0.0.0~2s.1"), solving what is missing
//   goOn(pot, k, opt)   makes a solved turn with three or four players better while nobody waits for it, up to FURTHER times the
//     work. opt: {signal, lane, draft, onProgress(times the work so far), onBetter()}. The better street takes the place of the old one.
//     With `draft` it is shown once on the way with values as rough as those of the first answer, which takes half as long; answers are
//     never graded by such values (`priced` in multiway-lib.js).
//     It gives way to every other solve, and rests when the device should (spare.js).
//
// Streets exact enough to grade by are kept on the device, so that an old hand opens at once.
// The two lanes are workers of their own: "front" for what somebody is waiting for, "back" for what may be wanted later.
import { solving, start } from "./engine.js";
import { name, parse } from "./cards.js";
import { TURNS, noTurn } from "./multiway-lib.js";
import { handheld, resting, spent } from "./spare.js";

/** Would the street after street `k` be a turn that is not shown? */
export const hidden = (pot, k) => !TURNS.shown && pot.streets[k].cards.length === 3;
/** No solution rather than a rough one. `ungraded`: practice deals another spot instead of this one. */
const refused = (pot) => Object.assign(new Error(noTurn(pot.names.length)), { ungraded: true, noTurn: true });

export const SLICE = 400; // ms between looks at whether to stop
const lanes = {};
function lane(id) {
  return (lanes[id] ??= { chain: Promise.resolve(), w: null, at: null, idle: 0, jobs: 0 });
}
/** Ordinary solves wanted on other lanes, or a flop with two players under way. */
const others = (l) => solving() || Object.values(lanes).some((x) => x !== l && x.jobs > 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stopped = () => Object.assign(new Error("stopped"), { stopped: true });

let extra = null; // the going on under way: {l, stop()}
/** Run a job on a lane once the one before it is over. The worker goes when it has had nothing to do for a while. */
function queue(l, job, more = false) {
  clearTimeout(l.idle);
  if (!more) {
    l.jobs++;
    if (extra?.l === l) extra.stop();
  }
  const run = l.chain.then(async () => {
    clearTimeout(l.idle);
    l.w ??= start({});
    await l.w.ready;
    return job(l);
  });
  l.chain = run.catch(() => {}).then(() => {
    if (!more) l.jobs--;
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
  if (hidden(pot, k)) return 0;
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

/** `rounds`: look every so many rounds, and not by the clock, until it is settled. For tests: the same solution on every computer, however busy. */
export function solveStreet(pot, k, path, card, { ms = 60000, signal, enough, onProgress, lane: id = "front", more = false, spare = false, patient: calm = false, rounds = 0 } = {}) {
  if (hidden(pot, k)) return Promise.reject(refused(pot));
  const patient = calm && !handheld();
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
    let t0 = performance.now();
    let p;
    do {
      while ((spare && (resting() || others(l))) || (patient && performance.now() - t0 >= ms && resting())) {
        const t = performance.now();
        await sleep(250);
        t0 += performance.now() - t; // resting does not count
        check();
      }
      p = await l.w.call(rounds ? { op: "multiMore", iters: (p?.iters || 0) + rounds, ms: 600000 } : { op: "multiMore", ms: SLICE });
      check();
      onProgress?.({ ...p, ms: performance.now() - t0, patient });
    } while (!p.settled && !enough?.aborted && (patient || rounds || performance.now() - t0 < ms));
    // The engine deals fewer hands out for the equities of a river. With its own number they were up to 8 points off.
    const river = pot.streets[k].cards.length === 4;
    const r = await l.w.call({ op: "multiStreet", ...(river && { runs: 4000 }) });
    check();
    const [street, data] = [{ ...r.street, live: true, settled: r.settled, unit: r.unit }, bytes(r.data)];
    if (street.settled) await keep(token, street, data);
    return pot.add(k, path, card, street, data, again);
  }).catch(fail(l));
}

export const FURTHER = 3; // times the work of a first answer
const LOOK = 200; // ms between looks at whether to stop: shorter, since nobody waits for the result
/** Can more work on this street be of use? Not once something has been solved on top of it: that began with these ranges. */
export const canGoOn = (pot, k) => {
  const s = pot.streets[k];
  return TURNS.shown && !!s?.live && s.settled && !s.over && (s.times || 1) < FURTHER && s.cards.length === 4 && s.nodes[0].in.reduce((a, b) => a + b, 0) < 5 && !pot.streets.some((x) => x.from?.[0] === k);
};
/** A better solution must still know every decision that anybody may be looking at. */
const covers = (s, old) => old.nodes.every((x) => x.odds < 0.01 || s.nodes.some((y) => y.s.join() === x.s.join() && y.acts.length === x.acts.length));

/** Resolves to whether the street got better. Rejects with `stopped` when it was told to stop or something else needed the worker. */
export function goOn(pot, k, { signal, lane: id = "front", draft = false, onProgress, onBetter } = {}) {
  if (!canGoOn(pot, k)) return Promise.resolve(false);
  const l = lane(id);
  const { from: [up, path], cards } = pot.streets[k];
  const card = cards.at(-1);
  const token = keyOf(pot, up, path, card);
  let better = false;
  const me = { l, off: false, pricing: false };
  const halted = new Promise((_, rej) => {
    me.stop = () => {
      if (me.off) return;
      me.off = true;
      // A round of solving ends in a moment. Pricing takes seconds and cannot be interrupted, so the worker goes.
      if (me.pricing) l.w?.end(), (l.w = l.at = null);
      rej(stopped());
    };
  });
  halted.catch(() => {});
  if (signal?.aborted) me.stop();
  signal?.addEventListener("abort", me.stop, { once: true });
  return queue(l, async () => {
    if (me.off) throw stopped();
    extra = me;
    const call = async (req) => {
      const r = await l.w.call(req);
      if (me.off) throw stopped();
      return r;
    };
    let ms = 0;
    /** Wait while something else goes first. False once this device has done its share. */
    const turn = async () => {
      while (!spent(ms) && (resting() || others(l))) {
        await sleep(250);
        if (me.off) throw stopped();
      }
      return !spent(ms);
    };
    if (!(await turn())) return false;
    if (l.at !== token) {
      l.at = null;
      await call(request(pot, up, path, card));
      l.at = token;
    }
    let p = { iters: 0, need: Infinity };
    for (let step = Math.floor((pot.streets[k].times || 1) + 1); step <= FURTHER; step++) {
      while (p.iters < step * p.need) {
        if (!(await turn())) break;
        const t = performance.now();
        p = await call({ op: "multiMore", ms: LOOK });
        ms += performance.now() - t;
        onProgress?.(p.iters / p.need);
      }
      const times = p.iters / p.need;
      if (!(times > (pot.streets[k].times || 1) + 0.3)) break; // too little to be worth pricing
      if (resting() || others(l)) await turn();
      me.pricing = true;
      // Whoever comes now does not wait for this, nor does this go on beside them, or on a phone that was put down.
      const watch = setInterval(() => (others(l) || (handheld() && resting())) && me.stop(), 100);
      const t = performance.now();
      const quick = draft && times >= step && step < FURTHER; // a device that has done its share gets no other chance for good values
      let r;
      try {
        r = await Promise.race([call({ op: "multiStreet", ...(quick && { samples: Math.round(p.need / 8) }) }), halted]);
      } finally {
        clearInterval(watch);
        ms += performance.now() - t;
        me.pricing = false;
      }
      const old = pot.streets[k];
      if (!canGoOn(pot, k) || !covers(r.street, old)) break;
      // Answers are graded with the share of the pot of the first solution, kept in `held`. The better figure was checked for three
      // players and the whole work only, and with more memory than a browser has (DOUBT in multiway-lib.js), so it is not used yet.
      const street = { ...r.street, live: true, settled: r.settled, unit: r.unit, times, held: old.held ?? old.gain[0], ...(quick && { full: old.full || old }) };
      const data = bytes(r.data);
      const kept = { ...street }; // `add` fits the street into its pot
      if (!quick) await keep(token, kept, data);
      if (me.off) throw stopped();
      pot.add(up, path, card, street, data, k);
      better = true;
      onBetter?.();
      if (times < step) break; // the device has done its share
    }
    pot.streets[k].over = true;
    return better;
  }, true).catch(fail(l)).finally(() => {
    if (extra === me) extra = null;
    signal?.removeEventListener("abort", me.stop);
  });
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
