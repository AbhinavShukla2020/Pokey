// The solver, from the page's side. One worker answers quick questions, the other one solves.

import { classSize } from "./cards.js";
import { tooBig } from "./open-limit.js";
import { closeOpens, corrected } from "./close-opens.js";
import { loadTsolver, standardised } from "./tsolver.js";
import { tsolverPre } from "./trust.js";
import { ask as askFile } from "./files.js";

/** The files this page belongs with, if it was made ready by trainer/pack.mjs (js/start.js reads their names off the page). */
const kit = globalThis.pokeyData;
const at = (f) => new URL("../data/" + f, import.meta.url).href;
const own = (f) => new URL("../" + f, import.meta.url).href;

/* How far the charts are, for a player who waits: {bytes, of} (`of` is 0 when the size is not known), and whether they are here. */
export const coming = { bytes: 0, of: kit?.tables ? kit.first : 0, here: false };
const waiting = new Set();
/** fn() is called as the charts arrive. Returns a function that ends it. */
export function onComing(fn) {
  waiting.add(fn);
  return () => waiting.delete(fn);
}
const news = (x) => (Object.assign(coming, x), waiting.forEach((f) => f()));

/** `lost()` is told when the worker is gone for good: its script did not load, or the browser ended it. */
export function start(files, lost) {
  // js/start.js has started the first one already, before any module was here; `mail` is what it has said so far.
  const early = files.preflop && globalThis.pokeyEarly;
  if (early) globalThis.pokeyEarly = null;
  let w = early?.w;
  try {
    w ??= new Worker(new URL("./worker.js", import.meta.url));
  } catch (e) {
    // Not allowed here at all. The rest of the app opens all the same, and what needs the solver says that it did not come.
    w = { postMessage() {}, terminate() {} };
    queueMicrotask(() => w.onerror(e));
  }
  const wait = new Map();
  let id = 0;
  let up;
  const ready = new Promise((res, rej) => (up = { res, rej }));
  ready.catch(() => {});
  w.onmessage = ({ data: m }) => {
    if (m.coming !== undefined) return files.preflop && !coming.here && news({ bytes: m.coming });
    if (m.id === 0) return files.preflop && !m.error && news({ here: true }), m.error ? up.rej(new Error(m.error)) : up.res();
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
  // What the page's own script asks for has to be the same (js/start.js).
  // The mail is read a moment later: whoever called has to hold this worker before `lost()` can take it away from them.
  if (early) queueMicrotask(() => early.mail.splice(0).forEach(([k, x]) => (k === "error" ? w.onerror(x) : w.onmessage(x))));
  else w.postMessage({ boot: true, wasm: at("engine.wasm"), preflop: files.preflop && at("preflop.bin"), ...(kit && { kit: { ...kit, engine: own(kit.engine), tables: kit.tables?.map(own) } }), saving: !!globalThis.navigator?.connection?.saveData, tablet: /Mac/.test(globalThis.navigator?.userAgent || "") && globalThis.navigator.maxTouchPoints > 1 });
  return {
    ready,
    call: (req, onProgress) =>
      new Promise((res, rej) => {
        if (broken) return rej(broken);
        wait.set(++id, { res, rej, onProgress });
        w.postMessage({ id, req });
      }),
    stop: () => w.postMessage({ stop: id }),
    /** The page is about to be put away: a solve that is written down (`id` in solveTo) does so now. */
    hurry: () => w.postMessage({ hurry: true }),
    /** The engine and the charts wait while `on`, unless most of them is here (worker.js). */
    hold: (on) => w.postMessage({ hold: on }),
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
  (prices ??= askFile(new URL("../data/worth.json", import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ((prices = null), {})));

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
/**
 * Preflop decision at the end of a line. Answers are kept, since charts are asked for often. Whoever is first in, and the big blind against one
 * raise, gets the recommended play where a more exact check speaks against the chart (close-opens.js). The ranges further on in a line are still the chart's own.
 */
export const preflop = (line, opt = {}) => (tsolverPre() && !opt.big ? kept("standard", line, opt, () => Promise.all([chartPreflop(line, opt), loadTsolver(), closeOpens()]).then(([pf]) => standardised(pf, line))) : opt.big || !measurable(line) ? chartPreflop(line, opt) : kept("measured", line, opt, () => Promise.all([chartPreflop(line, opt), closeOpens()]).then(([pf]) => corrected(pf, line))));
/** First in, the last to answer one raise, or the opener against one 3-bet: only there single hands were measured. */
const measurable = (line) => line.every((t) => t === "f") || (line.length >= 5 && line.filter((t) => t !== "f").length <= 2 && line.every((t) => t === "f" || t[0] === "r"));
/** The same without that: what the chart itself says. Only for naming and measuring charts. */
export const chartPreflop = (line, opt = {}) => kept("", line, opt, () => Promise.all([engine().call({ op: "preflop", line, ...opt }), opt.big ? {} : worth()]).then(([pf, w]) => {
      const even = !opt.stacks || opt.stacks.every((x) => x === opt.stacks[0]);
      const v = even && w[`${pf.seats.length}|${opt.stacks?.[0] ?? opt.stack ?? 100}|${line.join(" ")}`];
      if (v && v.length === pf.acts?.length) pf.worth = v;
      return learned(pf);
    }));
function kept(what, line, opt, make) {
  const k = what + JSON.stringify([line, opt]);
  if (!memo.has(k)) {
    const p = make();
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
 * An opener who went on against a 3-bet after an open too big for the charts counts too (open-limit.js).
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
  const big = await tooBig(line, opt);
  if (big?.went) out.add(big.seat);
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
 * a raise more than a quarter away from what was trained, or an open too big for the answers to a 3-bet, this gives {text, lean}: a sentence for the player, and which way the answer is off ("tight" when players should really
 * continue with fewer hands, "loose" when with more, else ""). Null when every size was trained.
 */
export async function sizeDoubt(line, opt = {}, ask = preflop) {
  const out = [];
  for (let i = 0; i < line.length; i++) {
    const to = /^r\d/.test(line[i]) ? parseFloat(line[i].slice(1)) : 0;
    if (!to) continue;
    const at = line.slice(0, i);
    const own = async (o) => { const pf = await ask(at, o); return pf.standard ? chartPreflop(at, o) : pf; }; // what our charts know: the chart of tsolver.js puts its own sizes in their place
    const known = (await Promise.all([own(opt), own({ ...opt, big: true })])).flatMap((pf) => (pf.acts || []).filter((a) => a.t === "r").map((a) => a.to));
    const near = known.sort((a, b) => Math.abs(Math.log(a / to)) - Math.abs(Math.log(b / to)))[0];
    if (near && Math.abs(Math.log(near / to)) > 0.25) out.push([to, near]);
  }
  const n = (x) => Math.round(x * 10) / 10;
  if (!out.length) {
    const big = await tooBig(line, opt);
    return big && (big.asks || big.went) ? { lean: "", text: `The opener's answers to a 3-bet hold for opens up to ${n(big.most)} bb, not for ${n(big.to)} bb, so ${big.asks ? "this answer" : "the opener's range here"} is a rough one.` } : null;
  }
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
  const me = { key, hear: [onProgress], flop: req.board.length === 6, far: 0 };
  latest = me;
  me.run = chain.then(() => {
    if (latest !== me) throw new Error("stopped"); // overtaken while waiting for its turn
    return solver().call({ op: "solveTo", ...req }, (p) => ((me.far = p.target / Math.max(p.exploit, p.target)), me.hear.forEach((f) => f?.(p))));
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
/** Is it better to let the solve under way end than to begin another one now? A turn or river takes a few seconds; a flop takes long, and is let go in its first half. */
export const worthWaiting = () => !!latest && (!latest.flop || latest.far > 0.5);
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
/** What every play of one hand is worth against each hand of the other player, on the turn or river that `key` names; null once another spot is in the solver. */
export const solvedAgainst = (key, steps, hand) => (live.key === key && live.info ? ask({ op: "why", steps, hand }) : Promise.resolve(null));
/** The river that `key` names against a player who does one thing differently (study-other.js); null once another spot is in the solver. */
export const solvedLocked = (key, q) => (live.key === key && live.info ? ask({ op: "locked", ...q }) : Promise.resolve(null));
export const leanAgainst = (q) => ask({ op: "exploit", ...q });
