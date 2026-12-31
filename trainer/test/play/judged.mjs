// How many decisions at a table can be judged: node trainer/test/play/judged.mjs [HANDS] [MS] [SEED]
// The player is a solver-like bot. Preflop and flop decisions are graded for real; a turn or river of two players with known ranges counts as
// judged, since the page solves those afterwards (it can still run out of time there).
import { load as app, engine, model as M, stop } from "../tutor/app.mjs";
import { load, seeded } from "./engine.mjs";
import { act, alive, deal, fromToken, inBB, legal, shuffled, token } from "../../web/js/dealer.js";
const B = await app("playbot.js");
const S = await app("play-steer.js");
const R = await app("play-review.js");
const T = await app("tree.js");
const { NodeView } = T;

export async function run(call, cfg, { hands = 200, ms = 40, seed = 1, n = 6, each } = {}) {
  const r = seeded(seed);
  const index = await T.libraryIndex();
  const c = { hands: 0, n: 0, judged: 0, hard: 0, all: 0, street: [0, 1, 2, 3].map(() => [0, 0]), why: {}, flops: 0, two: 0, mine: 0, threebet: 0 };
  for (let k = 0; k < hands; k++) {
    const b = S.buttonFor(cfg.only, n);
    const hero = b === null ? k % n : n - 1 - b;
    const g = { id: `j${seed}-${k}`, seed: Math.floor(r() * 1e9), h: deal(Array(n).fill(10000), { deck: shuffled(r) }), hero, kinds: Array.from({ length: n }, (_, p) => (p === hero ? "balanced" : B.seatKind(cfg.kind, r))), notes: [] };
    g.plan = S.planOf(cfg, r);
    const { h } = g;
    const opt = { stacks: h.start.map(inBB) };
    const ask = (p) => ({ bot: async (kind) => call(B.askSeat(g, p, kind, ms)).act, chart: (l) => engine.preflop(l, opt), guess: async (l) => (await engine.guessed(l, opt)).size > 0 });
    await S.dealHero(g, ask(hero), r);
    while (!h.done) {
      const p = h.toAct;
      let t = p === hero ? null : await S.steered(g, p, ask(p), r);
      t ??= call(B.askSeat(g, p, g.kinds[p], ms)).act;
      if (p !== hero && cfg.kind === "mix") t = B.typical(h, p, t, g.kinds[p], r);
      const did = fromToken(h, t);
      const was = h.street;
      const at = h.log.length;
      const x = p === hero && B.note(g, "x");
      act(h, did);
      if (x) (x.did = token(h.log[at])), g.notes.push(x);
      if (h.street === 1 && !was) {
        if (g.plan) S.pickFlop(h, index, r);
        c.flops++;
        if (!h.folded[hero]) c.mine++, (c.two += alive(h).length === 2);
        if (h.log.filter((e) => e.street === 0 && e.t === "r").length > 1 && !h.folded[hero]) c.threebet++;
      }
    }
    const guess = await B.guessedPot(h, engine.preflop);
    const m = B.matchFlop({ ...h, board: h.board.slice(0, 3), street: 1, folded: h.folded }, index);
    const tree = m && (await T.openFlop(m.entry.id).catch(() => null));
    for (const x of g.notes) {
      const live = x.d.seats.filter((s) => !s.folded).length;
      if (R.earlySeat(h, hero, x.at) || S.given(g, x)) Object.assign(x, { state: "none", why: "seat" });
      else if (!x.street) await B.gradePreflop(g, x, engine.preflop);
      else if (live > 2) Object.assign(x, { state: "none", why: "three or more" });
      else if (x.street === 1) tree ? B.gradeFlop(g, x, await B.walkFlop(h, m, tree, x.at + 1).catch(() => null), m, NodeView) : Object.assign(x, { state: "none", why: "no flop" });
      else Object.assign(x, guess ? { state: "none", why: "guessed" } : { state: "graded", grade: "best" });
      const ok = x.state === "graded" && !x.hint && M.counts(x.grade);
      c.n++;
      c.judged += ok;
      c.street[x.street][0] += ok;
      c.street[x.street][1]++;
      if (!ok) c.why[`${x.street} ${x.why || x.grade}`.slice(0, 60)] = (c.why[`${x.street} ${x.why || x.grade}`.slice(0, 60)] || 0) + 1;
    }
    c.hands++;
    each?.(g);
  }
  return c;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [hands = 200, ms = 40, seed = 1, pick = ""] = process.argv.slice(2);
  const call = await load();
  for (const [name, cfg] of [["anything", {}], ["judged", { judged: true }], ["bb", { only: "bb" }], ["button", { only: "button" }], ["threebet", { only: "threebet" }], ["judged, solver-like", { judged: true, kind: "balanced" }]]) {
    if (pick && pick !== name) continue;
    const t = Date.now();
    const c = await run(call, { kind: "mix", ...cfg }, { hands: +hands, ms: +ms, seed: +seed });
    const pc = ([a, b]) => `${b ? Math.round((100 * a) / b) : 0}% of ${b}`;
    console.log(`${name}: ${pc([c.judged, c.n])} decisions judged. ${["preflop", "flop", "turn", "river"].map((s, i) => `${s} ${pc(c.street[i])}`).join(", ")}. After the flop ${pc([1, 2, 3].reduce((q, i) => [q[0] + c.street[i][0], q[1] + c.street[i][1]], [0, 0]))}. The player saw ${c.mine} flops in ${c.hands} hands, ${c.two} against one, ${c.threebet} 3-bet. ${Math.round((Date.now() - t) / 1000)} s`);
    console.log("   not: " + Object.entries(c.why).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([w, q]) => `${q} ${w}`).join("; "));
  }
  stop();
  process.exit(0);
}
