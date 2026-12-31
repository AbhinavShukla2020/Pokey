// "Solve this flop properly": the long solve of one flop for a hand the player really played, in workers of its own, so that Practice and Study go on beside it.
// What it finds is kept on this device for good (IndexedDB) and never solved twice. What may be graded with it, and how, is in own-flop.js.
//
//   recordFor(id)          the solved flop, or null                       has(id)  the same without waiting, once ready() is over
//   check(id, req)         tries this device for some seconds: {mb, low, high} in megabytes and minutes, or {why}
//   begin(id, req, done)   solves it now or behind the one under way      stop(id)
//   stateOf(id)            {state: "none" | "kept" | "checking" | "waiting" | "running" | "failed", ...}
//   listen(fn)             fn() at every change; returns a function that ends it
import { start } from "./engine.js";
import { GOAL, recordOf } from "./own-flop.js";

/* ---------- what is kept ---------- */

const held = new Map(); // solved while the page is open, or read from the device
let ids = null;
let db;
const open = () => (db ??= new Promise((res) => {
  try {
    const q = indexedDB.open("pokey-own-flops", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("flops", { keyPath: "id" });
    q.onsuccess = () => ((q.result.onclose = () => (db = null)), res(q.result));
    q.onerror = q.onblocked = () => res(null);
    setTimeout(res, 3000, null); // an iPhone sometimes never answers
  } catch {
    res(null);
  }
}));
async function act(mode, fn) {
  const d = await open();
  if (!d) return (db = null), null;
  return new Promise((res) => {
    try {
      const t = d.transaction("flops", mode);
      const q = fn(t.objectStore("flops"));
      t.oncomplete = () => res({ value: q.result });
      t.onerror = t.onabort = () => res(null);
    } catch {
      db = null;
      res(null);
    }
  });
}
let reading;
/** Reads once which flops are kept here. */
export const ready = () => (reading ??= act("readonly", (s) => s.getAllKeys()).then((r) => ((ids = new Set(r?.value || [])), !r && (reading = null), tell())));
export const has = (id) => held.has(id) || !!ids?.has(id);
export async function recordFor(id) {
  if (held.has(id)) return held.get(id);
  const r = (await act("readonly", (s) => s.get(id)))?.value;
  if (!r || !(r.exploit <= GOAL.target) || !Array.isArray(r.nodes)) return null;
  held.set(id, r);
  return r;
}
/** Resolves to whether the device took it. Until the page is closed it is there all the same. */
async function keep(r) {
  held.set(r.id, r);
  const ok = !!(await act("readwrite", (s) => s.put(r)));
  if (ok) (ids ??= new Set()).add(r.id);
  return ok;
}

/* ---------- what a page may find after it was closed ---------- */

const NOTE = "pokey-flop-going";
const note = (x) => { try { x ? localStorage.setItem(NOTE, JSON.stringify(x)) : localStorage.removeItem(NOTE); } catch {} };
const noted = () => { try { return JSON.parse(localStorage.getItem(NOTE)); } catch { return null; } };
const left = noted(); // the solve that was under way when the page was last closed: {id, cut: how often that happened}

/* ---------- one at a time ---------- */

const ears = new Set();
const tell = () => ears.forEach((f) => f());
export const listen = (f) => (ears.add(f), () => ears.delete(f));
let job = null; // {id, req, done, desk, state, at, ms, exploit, iters, mb, low, high}
const line = []; // the ones behind it
const failed = new Map(); // id -> words
const tried = new Map(); // id -> {mb, low, high}

/** The solver's own distance has a floor of 0.1% (`distance` in engine/src/lib.rs); what is above it falls with the rounds. */
const above = (e) => Math.max(1e-6, e - 0.001);
/** Rounds from the start to the goal: a low and a high guess before anything is known. Measured flops took ROUNDS. */
const ROUNDS = [250, 1100];
/** Minutes to go, by how the distance has fallen since the solve was half as old. */
function rest(j) {
  const now = j.seen.at(-1);
  if (!now || now.ms < 20000) return null;
  const was = j.seen.find((x) => x.iters >= now.iters / 2.5) || j.seen[0];
  const pow = Math.min(2, Math.max(0.7, Math.log(above(was.exploit) / above(now.exploit)) / Math.log(now.iters / was.iters) || 1));
  const rounds = now.iters * ((above(now.exploit) / above(GOAL.target)) ** (1 / pow) - 1);
  return Math.max(0, (rounds * now.ms) / now.iters / 60000);
}

export function stateOf(id) {
  if (job?.id === id) return { state: job.state, mb: job.mb, ms: job.ms || 0, left: job.state === "running" ? rest(job) : null, ...tried.get(id) };
  if (has(id)) return { state: "kept" };
  if (line.some((x) => x.id === id)) return { state: "waiting", ...tried.get(id) };
  if (failed.has(id)) return { state: "failed", why: failed.get(id) };
  return { state: "none", ...tried.get(id), ...(left?.id === id && !done.has(id) && { cut: left.cut }) };
}
const done = new Set();
export const busy = () => (job?.state === "running" ? job.id : null);

const TOO_BIG = "This device does not have the memory for this flop. A computer may have it.";
const saysNo = (e) => (/stopped/.test(e?.message) ? "" : /MB|could not handle|memory|grow|unreachable/i.test(e?.message) ? TOO_BIG : `The solver ended before it was done${e?.message ? ` (${e.message})` : ""}.`);

/** A try of some seconds. The first rounds are slow, so the time of a round is taken from the later part. */
export async function check(id, req) {
  if (job || tried.has(id)) return tried.get(id) || null;
  const me = (job = { id, state: "checking", desk: null });
  failed.delete(id);
  tell();
  try {
    me.desk = start({}, () => (me.lost = true));
    const seen = [];
    const r = await me.desk.call({ op: "solveTo", ...req, maxMs: 9000 }, (p) => seen.push(p));
    const half = seen.find((p) => p.ms > 3500) || seen[0];
    const end = seen.at(-1);
    const round = end && half !== end ? (end.ms - half.ms) / (end.iters - half.iters) : end.ms / end.iters;
    const x = { mb: r.mb, low: Math.max(1, Math.round((ROUNDS[0] * round) / 60000)), high: Math.max(2, Math.ceil((ROUNDS[1] * round) / 60000)) };
    tried.set(id, x);
    return x;
  } catch (e) {
    const why = saysNo(e);
    why && failed.set(id, why);
    return why ? { why } : null;
  } finally {
    me.desk?.end();
    if (job === me) job = null, next();
    tell();
  }
}

export function begin(id, req, after) {
  if (has(id) || job?.id === id || line.some((x) => x.id === id)) return;
  failed.delete(id);
  line.push({ id, req, after });
  navigator.storage?.persist?.()?.catch?.(() => {}); // or a browser short of room may drop what took so long
  job ? tell() : next();
}
export function stop(id) {
  const i = line.findIndex((x) => x.id === id);
  if (i >= 0) line.splice(i, 1);
  if (job?.id === id) {
    job.gone = true;
    job.desk?.end();
    job = null;
    note(null);
    done.add(id);
    awake();
    next();
  }
  tell();
}
async function next() {
  if (job || !line.length) return;
  const me = (job = { ...line.shift(), state: "running", seen: [], ms: 0 });
  note({ id: me.id, cut: (left?.id === me.id ? left.cut : 0) + 1 });
  awake();
  tell();
  let heard = 0;
  try {
    let lost;
    const gone = new Promise((_, rej) => (lost = () => rej(new Error("out of memory"))));
    gone.catch(() => {});
    me.desk = start({}, () => lost());
    const info = await Promise.race([gone, me.desk.call({ op: "solveTo", ...me.req }, (p) => {
      if (p.iters) me.seen.push({ iters: p.iters, exploit: p.exploit, ms: p.ms });
      me.ms = p.ms;
      if (me.seen.length > 4000) me.seen = me.seen.filter((_, i) => i % 2);
      if (Date.now() - heard > 1000) (heard = Date.now()), tell();
    })]);
    if (me.gone) return;
    if (!(info.exploit <= GOAL.target)) throw Object.assign(new Error("slow"), { say: "After an hour this device had not come close enough to the end. What it has is not good enough to judge you by, so it is not kept." });
    const r = { id: me.id, ...(await recordOf(me.req, info, (steps) => me.desk.call({ op: "node", steps }))), ms: Math.round(me.ms), made: Date.now() };
    me.stays = await keep(r);
    done.add(me.id);
    note(null);
  } catch (e) {
    if (me.gone) return;
    failed.set(me.id, e.say || saysNo(e) || "It was stopped.");
    note(null);
  } finally {
    me.desk?.end();
    if (!me.gone) {
      job = null;
      awake();
      tell();
      me.after?.({ ok: has(me.id), stays: !!me.stays, why: failed.get(me.id) });
      next();
    }
  }
}

/* A phone that goes dark stops every page. While a flop is solved and the app is in front, the screen is asked to stay on. */
let lamp = null;
async function awake() {
  const on = job?.state === "running" && globalThis.document?.visibilityState === "visible";
  if (!on) return void (lamp?.release?.().catch(() => {}), (lamp = null));
  if (!lamp || lamp.released) lamp = (await navigator.wakeLock?.request?.("screen").catch(() => null)) || null;
}
globalThis.document?.addEventListener?.("visibilitychange", awake);
