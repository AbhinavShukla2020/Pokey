// Are the marks for a bet SIZE on turns and rivers true? Plan, rule and limits: SIZE-LATE.md; counting: size-late-count.mjs
//   PRIO=1 slot.sh nice node bot/eval/size-late.mjs OUT.jsonl HALF STREET DEALS SEED     HALF: choose | judge | dry   STREET: 2 | 3
// Deals as Practice does (its own drills, only the sure pots), then solves the street a second time with about twice as many sizes and a finer goal.
//   A  the ranges the app has at the start of the street        B  rivers only: ranges out of a turn that was itself solved the finer way
// One line for each deal, written at once. What is there is not dealt again: the seed of a deal goes by its number. Stops with the lid closed or in heat.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const web = new URL("../../trainer/", import.meta.url);
const { install, nested, rng, stopWorkers } = await import(new URL("test/core/shim.mjs", web));
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const D = await import(new URL("web/js/drills.js", web));
const { Tree } = await import(new URL("web/js/tree.js", web));
const { RARE, isAggro } = await import(new URL("web/js/model.js", web));
const { names, combo, COMBOS } = await import(new URL("web/js/cards.js", web));
const { canon } = await import(new URL("web/js/flop-pool.js", web));

export const FINE = {
  turn: { sizes: { turnBet: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2], turnRaise: [0.5, 0.75, 1.25], riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] }, how: { target: 0.0005, maxMs: 600000, maxMb: 3000, allinSpr: 3 } },
  river: { sizes: { riverBet: [0.2, 0.33, 0.5, 0.75, 1, 1.3, 1.75, 2.5], riverRaise: [0.5, 0.75, 1.25] }, how: { target: 0.00003, maxMs: 120000, maxMb: 3000, allinSpr: 1000 } },
};
const DRILLS = { 2: ["turn-barrel", "turn-again", "turn-probe", "turn-defence"], 3: ["river-bet", "river-bluff", "river-thin", "river-call", "river-catch"] };
const fit = () => !/"AppleClamshellState" = Yes/.test(execFileSync("ioreg", ["-r", "-k", "AppleClamshellState", "-d", "1"], { encoding: "utf8" }))
  && +execFileSync("notifyutil", ["-g", "com.apple.system.thermalpressurelevel"], { encoding: "utf8" }).trim().split(/\s+/)[1] === 0;
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 2147483647; return h; };
/** Flops of one half never come in the other, in whatever suits or pot. */
const halfOf = (board) => ["choose", "judge", "choose", "judge", "choose", "judge", "choose", "judge", "choose", "dry"][hash("size-late" + canon(board)) % 10];
const n4 = (x) => Math.round(x * 1e4) / 1e4;

const [, , out, half, street, deals, seed] = process.argv;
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

const { drill } = D;
await D.flopsIn;
const seen = new Set(fs.existsSync(out) ? fs.readFileSync(out, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).i) : []);
for (let i = 0; i < +deals; i++) {
  if (seen.has(i)) continue;
  if (!fit()) { console.log("lid closed or heat, stopped before", i); break; }
  Math.random = rng(hash(`${seed}|${half}|${street}|${i}`));
  const id = DRILLS[street][i % DRILLS[street].length];
  const base = drill(id);
  const was = base.extra;
  base.extra = (e, p) => (was?.(e, p) ?? true) && halfOf(e.board) === half;
  const t0 = Date.now();
  try {
    const d = await base.make({ level: 2, now: true, avoid: new Set(), flops: [], turns: new Set() });
    const ms = { deal: Date.now() - t0 };
    if (halfOf(names(d.board.slice(0, 3))) !== half) throw new Error("a flop of the other half");
    const { frame, frameSteps } = d.view;
    // Every decision of the street that has a choice between sizes and is not off the solver's way.
    const spots = [];
    const walk = async (steps, acts, w) => {
      if (!d.tree.has(steps)) return;
      const v = await d.tree.node(steps);
      const dealt = v === d.view;
      if (dealt || (v.rare >= RARE && ["b", "r"].some((t) => v.acts.filter((a) => a.t === t).length > 1))) spots.push({ v, acts, dealt, w });
      for (let k = 0; k < v.acts.length; k++) if (v.mix[k] >= RARE && v.next(k) === "node") await walk([...steps, k], [...acts, v.acts[k]], w * v.mix[k]);
    };
    await walk(frameSteps, [], 1);
    const fine = FINE[street === "2" ? "turn" : "river"];
    const treeOf = (reach, f, g) => Object.assign(new Tree({ ranges: reach, board: f.board, pot: f.pot, stacks: f.stacks, rake: d.tree.rake }), { sizes: g.sizes, fine: g.how });
    const R = {};
    let t1 = Date.now();
    R.A = treeOf(frame.reach, frame, fine);
    await R.A.node([]);
    ms.A = Date.now() - t1;
    const turn = d.trail.filter((x) => x.street === 2 && x.a).map((x) => x.a);
    if (street === "3" && process.env.B !== "0") {
      t1 = Date.now();
      const cut = frameSteps.lastIndexOf(frameSteps.filter((x) => typeof x === "string")[0]) + 1;
      const T = await d.tree.node(frameSteps.slice(0, cut));
      const F = treeOf(T.reach, { board: T.board, pot: T.pot, stacks: T.stacks }, FINE.turn);
      const end = await follow(F, [], turn.slice(0, -1));
      const last = end && end.v.acts.findIndex((b) => same(turn.at(-1), b));
      if (end && last >= 0) {
        const card = frame.board[4];
        const reach = end.v.reachAfter(last).map((r) => r.map((x, c) => (COMBOS[c].includes(card) ? 0 : x)));
        ms.T = Date.now() - t1;
        t1 = Date.now();
        R.B = treeOf(reach, frame, fine);
        await R.B.node([]);
        ms.B = Date.now() - t1;
      }
    }
    const rows = [];
    for (const s of spots) {
      const top = Math.max(...s.v.reach[s.v.player]);
      const only = new Set([...s.v.hands.keys()].filter((c) => s.v.reach[s.v.player][c] > top * 0.06));
      const row = { dealt: s.dealt || undefined, w: n4(s.w), acts: short(s.acts), p: s.v.player, pot: s.v.pot, call: s.v.toCall, stacks: s.v.stacks, bets: s.v.bets, rare: n4(s.v.rare ?? 1), exploit: s.v.exploit, a: short(s.v.acts), app: handsOf(s.v, only) };
      for (const [k, t] of Object.entries(R)) {
        const f = await follow(t, [], s.acts).catch(() => null);
        if (f) row[k] = { rare: n4(f.v.rare ?? 1), exploit: f.v.exploit, a: short(f.v.acts), hands: handsOf(f.v, only) };
      }
      rows.push(row);
    }
    fs.appendFileSync(out, JSON.stringify({ i, seed, half, drill: id, flop: names(d.board.slice(0, 3)), board: names(d.board), pot: d.entry.match, seats: d.entry.seats, street: +street, hero: combo(...d.hero.cards), turn: short(turn), ms, rows }) + "\n");
    console.log(i, id, d.entry.match, names(d.board), "decisions", rows.length, JSON.stringify(ms), "exploit", rows[0]?.exploit, rows[0]?.A?.exploit, rows[0]?.B?.exploit, Math.round(process.memoryUsage().rss / 1e6) + " MB");
  } catch (e) {
    console.log(i, id, "not dealt:", e.message);
  }
  base.extra = was;
}
await stopWorkers();
process.exit(0);
