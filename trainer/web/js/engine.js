// The solver, from the page's side. One worker answers quick questions, the other one solves.

import { classSize } from "./cards.js";

/** `lost()` is told when the worker is gone for good: its script did not load, or the browser ended it. */
export function start(files, lost) {
  const url = new URL("./worker.js", import.meta.url);
  const w = new Worker(url);
  const wait = new Map();
  let id = 0;
  let up;
  const ready = new Promise((res, rej) => (up = { res, rej }));
  ready.catch(() => {});
  w.onmessage = ({ data: m }) => {
    if (m.id === 0) return m.error ? up.rej(new Error(m.error)) : up.res();
    const p = wait.get(m.id);
    if (!p) return;
    if (m.progress) return p.onProgress?.(m.progress);
    wait.delete(m.id);
    m.error ? p.rej(new Error(m.error)) : p.res(m.res);
  };
  let broken;
  w.onerror = (e) => {
    broken = new Error(e.message || "the solver could not start");
    up.rej(broken);
    wait.forEach((p) => p.rej(broken));
    wait.clear();
    w.terminate?.();
    lost?.();
  };
  const at = (f) => new URL("../data/" + f, import.meta.url).href;
  w.postMessage({ boot: true, wasm: at("engine.wasm"), preflop: files.preflop && at("preflop.bin") });
  return {
    ready,
    call: (req, onProgress) =>
      new Promise((res, rej) => {
        if (broken) return rej(broken);
        wait.set(++id, { res, rej, onProgress });
        w.postMessage({ id, req });
      }),
    stop: () => w.postMessage({ stop: id }),
    end: () => w.terminate(),
  };
}

let quick;
let heavy;
// A worker that is gone makes room, so that asking again starts another one.
export const engine = () => (quick ??= start({ preflop: true }, () => (quick = null)));
const solver = () => (heavy ??= start({}, () => ((heavy = null), (live.info = null))));

/** What each preflop action is worth, for the common lines ("6|100|f f r2.5" -> [act][class], 0.01 bb). */
let prices;
const worth = () =>
  (prices ??= fetch(new URL("../data/worth.json", import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ((prices = null), {})));

/**
 * An even split over every action is what training starts from: nobody ever got there with that hand, so it is no answer. It is
 * even to the last digit; a hand that was trained and really is a coin toss, such as A2o on the button, reads 0.498 to 0.502.
 */
export const untaught = (q) => Math.max(...q) - Math.min(...q) < 0.0005;
const learned = (pf) => {
  if (!pf.grid) return pf;
  const reach = pf.seats[pf.seat]?.reach || [];
  pf.flat = 0; // how many hands that get here had no answer
  pf.grid = pf.grid.map((q, k) => (q && q.length > 1 && untaught(q) ? ((pf.flat += reach[k] >= 1e-3 ? 1 : 0), null) : q));
  return pf;
};

const memo = new Map();
/** Preflop decision at the end of a line. Answers are kept, since charts are asked for often. */
export function preflop(line, opt = {}) {
  const k = JSON.stringify([line, opt]);
  if (!memo.has(k)) {
    const p = Promise.all([engine().call({ op: "preflop", line, ...opt }), opt.big ? {} : worth()]).then(([pf, w]) => {
      const even = !opt.stacks || opt.stacks.every((x) => x === opt.stacks[0]);
      const v = even && w[`${pf.seats.length}|${opt.stacks?.[0] ?? opt.stack ?? 100}|${line.join(" ")}`];
      if (v && v.length === pf.acts?.length) pf.worth = v;
      return learned(pf);
    });
    memo.set(k, p);
    p.catch(() => memo.delete(k));
    if (memo.size > 400) memo.delete(memo.keys().next().value);
  }
  return memo.get(k);
}

/**
 * The seats still in after this line whose range is a guess: they went on where the charts have no answer for a good part of the
 * hands they hold. Nothing after the flop can be graded against such a range. A limp from a seat where the solver never limps
 * does not count: for that there is a model of a loose player (limper() in the engine), and the app says so.
 */
export async function guessed(line, opt = {}, ask = preflop) {
  const out = new Set();
  for (let i = 0; i < line.length; i++) {
    const pf = await ask(line.slice(0, i), opt);
    if (pf.over || !pf.grid) break;
    if (line[i] === "f") out.delete(pf.seat);
    else if (line[i] !== "c" || pf.raises || pf.acts.some((a) => a.t === "c")) {
      const reach = pf.seats[pf.seat].reach;
      let [all, bare] = [0, 0];
      pf.grid.forEach((q, k) => ((all += reach[k] * classSize(k)), !q && (bare += reach[k] * classSize(k))));
      if (bare > 0.25 * all || !all) out.add(pf.seat);
    }
  }
  return out;
}

/**
 * The chart to hold a raise to `to` against. The first raise was trained in two sizes, a usual one and a big one as at live
 * tables, each with its own chart: the nearer one counts. Any other action, and any later raise, has one chart only.
 */
export async function preflopFor(line, opt, to, ask = preflop) {
  const pf = await ask(line, opt);
  if (!to || pf.raises || pf.over || !pf.known) return pf;
  const big = await ask(line, { ...opt, big: true });
  const off = (x) => Math.min(...(x.acts || []).filter((a) => a.t === "r" && !a.allin).map((a) => Math.abs(Math.log(a.to / to))), Infinity);
  return big.known && big.grid && off(big) < off(pf) ? Object.assign(big, { other: pf }) : pf; // `other`: the usual size's chart, to compare with
}
/**
 * The strategy knows one raise size at each point (two for an open) and reads any other as the nearest. Where a line has
 * a raise more than a quarter away from what was trained, or a 3-bet after an open a tenth away, this gives {text, lean}: a sentence for the player, and which way the answer is off ("tight" when players should really
 * continue with fewer hands, "loose" when with more, else ""). Null when every size was trained.
 */
export async function sizeDoubt(line, opt = {}, ask = preflop) {
  const out = [];
  let raises = 0;
  let open = null; // [size, the size it was read as], for a big open
  for (let i = 0; i < line.length; i++) {
    const to = /^r\d/.test(line[i]) ? parseFloat(line[i].slice(1)) : 0;
    if (!to) continue;
    const at = line.slice(0, i);
    const known = (await Promise.all([ask(at, opt), ask(at, { ...opt, big: true })])).flatMap((pf) => (pf.acts || []).filter((a) => a.t === "r").map((a) => a.to));
    const near = known.sort((a, b) => Math.abs(Math.log(a / to)) - Math.abs(Math.log(b / to)))[0];
    if (++raises === 1 && line.slice(0, i).every((t) => t === "f") && near >= 3.6) open = [to, near];
    if (near && Math.abs(Math.log(near / to)) > 0.25) out.push([to, near]);
  }
  const n = (x) => Math.round(x * 10) / 10;
  // Measured with the button and the cutoff: 0.3 to 0.7 bb a decision given up at 5 bb, nothing at the 4.2 bb of the training.
  if (!out.length && raises > 1 && open && Math.abs(Math.log(open[0] / open[1])) > 0.1) return { lean: "", text: `The answers to a 3-bet were trained after a raise to ${n(open[1])} bb, not ${n(open[0])} bb, and do not fit that size well. Take the opener's range here as a rough one.` };
  if (!out.length) return null;
  const up = out.every(([to, near]) => to > near);
  const down = out.every(([to, near]) => to < near);
  return { lean: up ? "tight" : down ? "loose" : "", text: `The solver was not trained on ${out.length > 1 ? "raises" : "a raise"} to ${out.map(([to]) => n(to)).join(" and ")} bb here and read ${out.length > 1 ? "them" : "it"} as ${out.map(([, near]) => n(near)).join(" and ")}.${up ? " Against the bigger size players should continue with fewer hands than this shows." : down ? " Against the smaller size players should continue with more hands than this shows." : " Read the ranges as a guide."}` };
}
export const sizeNote = async (...a) => (await sizeDoubt(...a))?.text || "";
export const equity = (req) => engine().call({ op: "equity", ...req });

/** Only one spot is in the solver at a time; `key` tells callers whether it is still theirs. */
export const live = { key: null, info: null };
let chain = Promise.resolve();
let latest = null; // {key, hear, run} of the newest request while it is under way
export function solveSpot(key, req, onProgress) {
  if (live.key === key && live.info) return Promise.resolve(live.info);
  if (live.key === key && latest?.key === key) {
    latest.hear.push(onProgress);
    return latest.run;
  }
  solver().stop();
  live.key = key;
  live.info = null;
  const me = { key, hear: [onProgress] };
  latest = me;
  me.run = chain.then(() => {
    if (latest !== me) throw new Error("stopped"); // overtaken while waiting for its turn
    return solver().call({ op: "solveTo", ...req }, (p) => me.hear.forEach((f) => f?.(p)));
  }).then((r) => {
    if (latest === me && live.key === key) live.info = r;
    return r;
  }).finally(() => {
    if (latest === me) latest = null;
  });
  chain = me.run.catch(() => {});
  return me.run;
}
/** Is a spot with two players being solved right now? */
export const solving = () => !!latest;
/** Give up on whatever is being solved; its promise fails with "stopped". */
export const stopSolve = () => {
  latest = null;
  heavy?.stop();
};
/** Ask about the spot in the solver. After a failure (it may have crashed) the spot has to be solved again. */
const ask = (req) => {
  const { key } = live;
  return solver().call(req).catch((e) => {
    if (live.key === key) live.info = null;
    throw e;
  });
};
export const solvedNode = (steps) => ask({ op: "node", steps });
export const leanAgainst = (q) => ask({ op: "exploit", ...q });
