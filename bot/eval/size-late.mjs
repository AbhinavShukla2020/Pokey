// Are the marks for a bet SIZE on turns and rivers true? Plan, rule and limits: SIZE-LATE.md; counting: size-late-count.mjs
//   PRIO=1 slot.sh nice node bot/eval/size-late.mjs deal OUT.jsonl HALF STREET DEALS SEED     HALF: choose | judge | dry   STREET: 2 | 3
//   PRIO=1 slot.sh nice node bot/eval/size-late.mjs fine OUT.jsonl REF [SHARE OF]             REF: A | B; the finer solves of what was dealt, to OUT.REF.jsonl; the part SHARE of OF
// Deals as Practice does (its own drills, only the sure pots), then solves the street a second time with about twice as many sizes and a finer goal.
//   REF T0, T1, T2: not a finer solve but the app's river after another turn (DEVICE), to see what a better turn on the device would mend
//   A  the ranges the app has at the start of the street        B  rivers only: ranges out of a turn that was itself solved the finer way
// One line for each deal, written at once. What is there is not dealt again: the seed of a deal goes by its number. Stops with the lid closed or in heat.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const web = new URL("../../trainer/", import.meta.url);
const { install, nested, rng, stopWorkers } = await import(new URL("test/core/shim.mjs", web));
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = +(process.env.CORES || 2);
const D = process.argv[2] === "deal" ? await import(new URL("web/js/drills.js", web)) : null;
const { LATE, TURN, Tree } = await import(new URL("web/js/tree.js", web));
const { RARE, isAggro } = await import(new URL("web/js/model.js", web));
const { names, combo, COMBOS } = await import(new URL("web/js/cards.js", web));
const { canon } = D ? await import(new URL("web/js/flop-pool.js", web)) : {};

export const FINE = {
  turn: { sizes: { turnBet: [0.33, 0.5, 0.75, 1, 1.5, 2], turnRaise: [0.75, 1.25], riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] }, how: { target: 0.0005, maxMs: 600000, maxMb: 3000, allinSpr: 3 } },
  river: { sizes: { riverBet: [0.2, 0.33, 0.5, 0.75, 1, 1.3, 1.75, 2.5], riverRaise: [0.5, 0.75, 1.25] }, how: { target: 0.00003, maxMs: 120000, maxMb: 3000, allinSpr: 1000 } },
};
/** Turns a device could solve before it asks about a river: the app's sizes to a finer goal, and more sizes. The river after them is the app's own. */
const DEVICE = {
  T0: { sizes: TURN, how: LATE.turn },
  T1: { sizes: TURN, how: { target: 0.0005, maxMs: 120000, maxMb: 3000 } },
  T2: { sizes: { turnBet: [0.33, 0.5, 0.75, 1, 1.5], turnRaise: [0.75], riverBet: [0.5, 1.3] }, how: { target: 0.001, maxMs: 120000, maxMb: 3000 } },
};
const DRILLS = { 2: ["turn-barrel", "turn-again", "turn-probe", "turn-defence"], 3: ["river-bet", "river-bluff", "river-thin", "river-call", "river-catch"] };
const fit = () => !/"AppleClamshellState" = Yes/.test(execFileSync("ioreg", ["-r", "-k", "AppleClamshellState", "-d", "1"], { encoding: "utf8" }))
  && +execFileSync("notifyutil", ["-g", "com.apple.system.thermalpressurelevel"], { encoding: "utf8" }).trim().split(/\s+/)[1] === 0;
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 2147483647; return h; };
/** Flops of one half never come in the other, in whatever suits or pot. */
const halves = new Map();
const halfOf = (board) => halves.get(board) ?? (halves.set(board, half1(board)), halves.get(board));
/** Flops that were looked at before: never dealt again (RIVER-RIGHT.md). */
const USED = new Set(process.env.USED ? JSON.parse(fs.readFileSync(process.env.USED, "utf8")) : []);
const half1 = (board) => USED.has(canon(board)) ? "used" : ["choose", "judge", "choose", "judge", "choose", "judge", "choose", "judge", "choose", "dry"][hash("size-late" + canon(board)) % 10];
const n4 = (x) => Math.round(x * 1e4) / 1e4;

const [, , job, out, ...rest] = process.argv;
const sparse = (reach) => reach.map((r) => [...r].flatMap((w, c) => (w > 0 ? [[c, +w.toPrecision(6)]] : [])));
const full = (l) => l.map((r) => { const x = new Float32Array(1326); for (const [c, w] of r) x[c] = w; return x; });
const same = (a, b) => a.t === b.t && (!a.to || !!b.to && Math.abs(b.to / a.to - 1) < 0.02);
/** The decision after the same actions in another solution of the street, or null. */
async function follow(t, from, acts) {
  let steps = from;
  for (const a of acts) {
    const i = (await t.node(steps)).acts.findIndex((b) => same(a, b));
    if (i < 0) return null;
    steps = [...steps, i];
  }
  return { steps, v: await t.node(steps) };
}
const handsOf = (v, only) => [...v.hands].filter(([c]) => only.has(c)).map(([c, h]) => [c, n4(v.reach[v.player][c]), h.freq.map(n4), h.ev.map(n4)]);
const short = (acts) => acts.map((a) => ({ t: a.t, to: a.to, allin: a.allin }));

const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
/** The street with the finer menu, from {reach, board, pot, stacks}. */
const treeOf = (reach, f, g, rake) => Object.assign(new Tree({ ranges: reach, board: f.board, pot: f.pot, stacks: f.stacks, rake }), { sizes: g.sizes, fine: g.how });

async function deal() {
  const [half, street, deals, seed] = rest;
  const begun = Date.now();
  const { drill } = D;
  await D.flopsIn;
  const seen = new Set(lines(out).filter((r) => r.half === half && r.street === +street).map((r) => r.i));
  for (let i = +(process.env.FROM || 0); i < +deals; i++) {
    if (seen.has(i)) continue;
    if (!process.env.ELSEWHERE && !fit()) { console.log("lid closed or heat, stopped before", i); break; }
    if (Date.now() - begun > +(process.env.PART || Infinity)) break; // the rest in the next part
    Math.random = rng(hash(`${seed}|${half}|${street}|${i}`));
    const id = DRILLS[street][i % DRILLS[street].length];
    const base = drill(id);
    const was = base.extra;
    base.extra = (e, p) => (was?.(e, p) ?? true) && halfOf(e.board) === half;
    const t0 = Date.now();
    try {
      const d = await base.make({ level: 2, now: true, avoid: new Set(), flops: [], turns: new Set() });
      if (halfOf(names(d.board.slice(0, 3))) !== half) throw new Error("a flop of the other half");
      const { frame, frameSteps } = d.view;
      // Every decision of the street that has a choice between sizes and is not off the solver's way, and the one dealt.
      const rows = [];
      const walk = async (steps, acts, w) => {
        if (!d.tree.has(steps)) return;
        const v = await d.tree.node(steps);
        const dealt = steps.join() === d.steps.join();
        if (dealt || (v.rare >= RARE && ["b", "r"].some((t) => v.acts.filter((a) => a.t === t).length > 1))) {
          const top = Math.max(...v.reach[v.player]);
          const only = new Set([...v.hands.keys()].filter((c) => v.reach[v.player][c] > top * 0.06));
          rows.push({ dealt: dealt || undefined, w: n4(w), acts: short(acts), p: v.player, pot: v.pot, call: v.toCall, stacks: v.stacks, bets: v.bets, rare: n4(v.rare ?? 1), exploit: v.exploit, a: short(v.acts), app: handsOf(v, only) });
        }
        for (let k = 0; k < v.acts.length; k++) if (v.mix[k] >= RARE && v.next(k) === "node") await walk([...steps, k], [...acts, v.acts[k]], w * v.mix[k]);
      };
      await walk(frameSteps, [], 1);
      const start = (x) => ({ reach: sparse(x.reach), board: x.board, pot: x.pot, stacks: x.stacks });
      const rec = { i, seed, half, drill: id, flop: names(d.board.slice(0, 3)), board: names(d.board), pot: d.entry.match, street: +street, hero: combo(...d.hero.cards), rake: d.tree.rake, start: start(frame), rows };
      if (street === "3") {
        rec.turnActs = short(d.trail.filter((x) => x.street === 2 && x.a).map((x) => x.a));
        rec.turnStart = start(await d.tree.node(frameSteps.slice(0, frameSteps.findIndex((x) => typeof x === "string") + 1)));
      }
      rec.ms = Date.now() - t0;
      fs.appendFileSync(out, JSON.stringify(rec) + "\n");
      console.log(i, id, rec.pot, rec.board, "decisions", rows.length, rec.ms, "ms, exploit", rows[0]?.exploit, Math.round(process.memoryUsage().rss / 1e6) + " MB");
    } catch (e) {
      console.log(i, id, "not dealt:", e.message);
    }
    base.extra = was;
  }
}

/** The finer solve of one deal under A or B, as it is written down. */
export async function finer(r, ref) {
  const key = [r.seed, r.half, r.street, r.i].join("|");
  const ms = {};
  let t = Date.now();
  let reach = full(r.start.reach);
  const device = DEVICE[ref];
  if (ref === "B" || device) {
    const F = treeOf(full(r.turnStart.reach), r.turnStart, device || FINE.turn, r.rake);
    const end = await follow(F, [], r.turnActs.slice(0, -1));
    const last = end ? end.v.acts.findIndex((b) => same(r.turnActs.at(-1), b)) : -1;
    if (last < 0) throw new Error("the finer turn lacks the way there");
    const card = r.start.board.at(-1);
    reach = end.v.reachAfter(last).map((x) => x.map((w, c) => (COMBOS[c].includes(card) ? 0 : w)));
    ms.turn = Date.now() - t, t = Date.now();
  }
  const T = treeOf(reach, r.start, device ? { how: LATE.river } : r.street === 2 ? FINE.turn : FINE.river, r.rake);
  await T.node([]);
  ms.street = Date.now() - t;
  const rows = [];
  for (const row of r.rows) {
    const f = await follow(T, [], row.acts).catch(() => null);
    rows.push(f && { ...(device && { pot: f.v.pot, call: f.v.toCall }), rare: n4(f.v.rare ?? 1), exploit: f.v.exploit, a: short(f.v.acts), hands: handsOf(f.v, new Set(row.app.map((h) => h[0]))) });
  }
  return { key, ref, ms, rows };
}
async function fine() {
  const [ref, share = "0", of = "1"] = rest;
  const to = out.replace(/\.jsonl$/, `.${ref}${of === "1" ? "" : "." + share}.jsonl`);
  const seen = new Set(lines(to).map((r) => r.key));
  for (const [n, r] of lines(out).entries()) {
    const key = [r.seed, r.half, r.street, r.i].join("|");
    if (n % +of !== +share || seen.has(key) || (ref !== "A" && r.street !== 3)) continue;
    if (!process.env.ELSEWHERE && !fit()) { console.log("lid closed or heat, stopped before", key); break; }
    try {
      const x = await finer(r, ref);
      fs.appendFileSync(to, JSON.stringify(x) + "\n");
      console.log(key, ref, r.board, JSON.stringify(x.ms), "exploit", x.rows.find(Boolean)?.exploit, Math.round(process.memoryUsage().rss / 1e6) + " MB");
    } catch (e) {
      console.log(key, ref, "failed:", e.message);
    }
  }
}
await { deal, fine }[job]();
await stopWorkers();
process.exit(0);
