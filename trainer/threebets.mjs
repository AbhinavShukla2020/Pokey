// Does our solver call 3-bets from the blinds with too many hands? Measured by playing them out, for the mark in Practice.
//   node trainer/threebets.mjs [PREFLOP.bin ENGINE.wasm] [--flops 36] [--threads 4] [--dry] [--rows FILE]
// Writes web/data/threebets.json, which js/seats.js reads: without it, or once the charts have changed since, such pots keep
// their warning and stay out of the daily session and the endless mix. --dry only prints.
//
// How: the button and the cutoff open, a blind 3-bets, the opener calls with the hands of the charts. Flops that stand for
// all others (flop-set.mjs, library.json) are solved for both ranges (the app's solver, with rake), which says what every call earns beyond its price. A hand that belongs in the
// range earns at least about nothing. The hands that earn least on one half of the flops are judged by the other half, so that
// bad luck on a few flops is not taken for a bad call.
import fs from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { weigh } from "./flop-set.mjs";
import { install, rawEngine } from "./test/core/shim.mjs";

/** The weakest third of the calls loses more than this many big blinds: too many hands are called. */
export const LIMIT = 0.75;
const PART = 1 / 3;
const sum = (l) => l.reduce((a, b) => a + b, 0);

/**
 * What the calls earn. rows: {class: {g: how much of it calls, eq: its equity over all boards, at: [[flop, weight, value, equity]]}}.
 * Values are evened out for lucky flops by the hand's equity on them. `share(flops)`: how much each of some flops counts. Returns {mean, weak, err}, in big blinds.
 */
export function judge(rows, share = (l) => new Map(l.map((f) => [f, 1]))) {
  const l = Object.values(rows).filter((r) => r.g > 0 && r.at.length > 3);
  let [xy, xx] = [0, 0];
  for (const r of l) {
    const n = sum(r.at.map((a) => a[1]));
    const [mv, me] = [2, 3].map((i) => sum(r.at.map((a) => a[1] * a[i])) / n);
    for (const [, c, v, e] of r.at) xy += r.g * c * (v - mv) * (e - me), xx += r.g * c * (e - me) ** 2;
  }
  const slope = xx ? xy / xx : 0;
  const every = [...new Set(l.flatMap((r) => r.at.map((a) => a[0])))].sort((a, b) => a - b);
  const known = new Map();
  const weights = (keep) => {
    const list = every.filter(keep);
    const k = list.join();
    if (!known.has(k)) known.set(k, share(list));
    return known.get(k);
  };
  const worth = (r, keep) => {
    const w = weights(keep);
    const at = r.at.filter((a) => keep(a[0])).map(([f, c, v, e]) => [f, c * w.get(f), v, e]);
    const n = sum(at.map((a) => a[1]));
    return n ? sum(at.map(([, c, v, e]) => c * (v - slope * (e - r.eq)))) / n : null;
  };
  const third = (pick, test) => {
    const list = l.map((r) => [worth(r, pick), worth(r, test), r.g]).filter((x) => x[0] !== null && x[1] !== null).sort((a, b) => a[0] - b[0]);
    let left = PART * sum(list.map((x) => x[2]));
    const all = left;
    let t = 0;
    for (const [, v, g] of list) {
      const w = Math.min(g, left);
      t += w * v;
      left -= w;
      if (left <= 1e-9) break;
    }
    return t / all;
  };
  const weakOf = (keep) => (third((f) => keep(f) && f % 2 === 0, (f) => keep(f) && f % 2 === 1) + third((f) => keep(f) && f % 2 === 1, (f) => keep(f) && f % 2 === 0)) / 2;
  const meanOf = (keep) => {
    const list = l.map((r) => [worth(r, keep), r.g]).filter((x) => x[0] !== null);
    return sum(list.map(([v, g]) => v * g)) / sum(list.map((x) => x[1]));
  };
  // How far off chance may have put it: leave out one group of flops after the other.
  const groups = 8;
  const pair = (f) => Math.floor(f / 2) % groups;
  const jack = Array.from({ length: groups }, (_, i) => weakOf((f) => pair(f) !== i));
  const mid = sum(jack) / groups;
  return { mean: meanOf(() => true), weak: weakOf(() => true), err: Math.sqrt(((groups - 1) / groups) * sum(jack.map((x) => (x - mid) ** 2))) };
}

if (!isMainThread && workerData?.threebets) {
  const { data } = workerData;
  install({ data });
  const call = rawEngine();
  const { COMBOS, CLASS, name } = await import("./web/js/cards.js");
  parentPort.on("message", ({ id, flop, spot }) => {
    const board = flop.map(name).join("");
    const { pot, stack, ranges, calls, cost } = spot;
    // One small and one big bet on the flop, one size later: enough to tell what a hand earns, at a tenth of the time.
    const s = call({ op: "solve", board, pot, stack, ranges, flopBet: [0.33, 0.75], turnBet: [0.6], riverBet: [0.7], flopRaise: [0.6], turnRaise: [0.7], riverRaise: [0.7], maxMb: 1500 });
    if (s.error) throw new Error(`${board}: ${s.error}`);
    let m;
    for (let i = 0; i < 80; i++) if ((m = call({ op: "more", iters: 10, ms: 4000 })).exploit < 0.01) break;
    const root = call({ op: "node", steps: [] });
    const them = root.hands.map(([c, w, st]) => [...COMBOS[c], w, st]);
    const got = new Map();
    const mass = new Map(); // how much of the 3-bettor's range is left beside these two cards: that weighs flops and hands as they are dealt
    root.acts.forEach((_, i) => {
      for (const [c, , st, v] of call({ op: "node", steps: [i] }).hands || []) {
        const [a, b] = COMBOS[c];
        let [part, all] = [0, 0];
        for (const [x, y, w, q] of them) if (x !== a && x !== b && y !== a && y !== b) (all += w), (part += w * q[i]);
        if (all) mass.set(c, all), got.set(c, (got.get(c) || 0) + (part / all) * sum(st.map((y, j) => y * v[j])));
      }
    });
    const eq = new Map(call({ op: "equity", board, a: calls, b: ranges[0], combos: true }).combos);
    const out = {};
    for (const [c, v] of got) {
      if (!eq.has(c)) continue;
      const o = (out[CLASS[c]] ??= [0, 0, 0]);
      const w = mass.get(c);
      o[0] += w, (o[1] += w * (v - cost)), (o[2] += w * eq.get(c));
    }
    parentPort.postMessage({ id, exact: m.exploit, ev: m.ev, out: Object.entries(out).map(([k, [n, v, e]]) => [+k, n, v / n, e / n]) });
  });
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (k, d) => (args.includes("--" + k) ? args[args.indexOf("--" + k) + 1] : d);
  const files = args.filter((a) => /\.(bin|wasm)$/.test(a));
  const data = Object.fromEntries(files.map((f) => [f.endsWith(".wasm") ? "engine.wasm" : "preflop.bin", f]));
  install({ data });
  const { blindAnswers, printOf } = await import("./web/js/seats.js");
  const call = rawEngine();
  const ask = async (line, o) => call({ op: "preflop", line, ...o });
  const { CLASS, classSize, parse } = await import("./web/js/cards.js");
  const boards = JSON.parse(fs.readFileSync(new URL("./library.json", import.meta.url))).flops.slice(0, +opt("flops", 36));
  const flops = boards.map(parse);
  const n = flops.length;
  const share = (list) => {
    const w = weigh(list.map((f) => boards[f]));
    return new Map(list.map((f, i) => [f, w[i]]));
  };
  const spots = [];
  // At eight seats the button and the cutoff have the same choice as at six once everybody before them has folded. Only charts
  // that answer differently there are measured twice.
  for (const a of await blindAnswers(ask)) {
    const { pf, line, players, name } = a;
    const { hero, i } = { hero: pf.seat, i: pf.acts.findIndex((x) => x.t === "c") };
    const same = spots.find((s) => s.short === a.short && String(s.pf.grid) === String(pf.grid));
    if (same) continue;
    const end = await ask([...line, "c"], { players });
    const calls = pf.grid.map((q, k) => (q ? q[i] * pf.seats[hero].reach[k] : 0));
    const ranges = [end.seats[a.blind].reach, end.seats[hero].reach];
    spots.push({ name, short: a.short, pf, line, pot: end.pot, stack: end.seats[hero].stack, ranges, calls, cost: pf.toCall, rows: {} });
  }
  for (const s of spots) {
    const by = {};
    for (const [c, e] of call({ op: "equity", a: s.calls, b: s.ranges[0], combos: true }).combos) (by[CLASS[c]] ??= []).push(e);
    for (const k in by) s.rows[k] = { g: s.calls[k] * classSize(+k), eq: sum(by[k]) / by[k].length, at: [] };
  }
  const jobs = spots.flatMap((spot, s) => flops.map((flop, f) => ({ id: [s, f], flop, spot: { pot: spot.pot, stack: spot.stack, ranges: spot.ranges, calls: spot.calls, cost: spot.cost } })));
  const all = jobs.length;
  let done = 0;
  await Promise.all(Array.from({ length: +opt("threads", 4) }, () => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { threebets: true, data } });
    const next = () => (jobs.length ? w.postMessage(jobs.shift()) : w.terminate().then(ok));
    w.on("error", no);
    w.on("message", ({ id: [s, f], out }) => {
      for (const [k, c, v, e] of out) spots[s].rows[k]?.at.push([f, c, v, e]);
      if (++done % 12 === 0) console.error(`${done} of ${all} flops`);
      next();
    });
    next();
  })));
  const round = (x) => Math.round(x * 100) / 100;
  const out = spots.map((s) => {
    const j = judge(s.rows, share);
    return { spot: s.name, line: s.line.join(" "), mean: round(j.mean), weak: round(j.weak), err: round(j.err) };
  });
  const loose = out.some((x) => x.weak < -LIMIT);
  for (const x of out) console.log(`${x.spot.padEnd(24)} ${x.line.padEnd(26)} a call earns ${x.mean} bb on average, the weakest third ${x.weak} (give or take ${x.err})`);
  console.log(loose ? "Too many hands are called: the mark stays." : "The calls pay for themselves: the mark goes.");
  if (opt("rows")) fs.writeFileSync(opt("rows"), JSON.stringify(spots.map((s) => ({ name: s.name, rows: s.rows }))));
  if (!args.includes("--dry")) fs.writeFileSync(new URL("./web/data/threebets.json", import.meta.url), JSON.stringify({ charts: await printOf(ask), loose, flops: n, spots: out }) + "\n");
}
