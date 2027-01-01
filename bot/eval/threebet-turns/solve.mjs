// One turn of THREEBET-TURNS-2.md (and, but for FLOOR, of THREEBET-TURNS.md), and the river after it, with one set of ranges: node solve.mjs ID SOURCE OUT SOLVES   writes OUT/ID.SOURCE.json.gz. queue.py calls it. CORES: see queue.py
//
// SOURCE: app    our stored flop. To be done first: it says which decisions are judged, what the app would grade there, and how the turn was played before the river
//         long, dec23, s102, s103 (voters), next, gtopen (judges)    SOLVES/POT_SOURCE-FLOP.bin: the same flop solved with their ranges. What reaches the turn comes from that solve, and what reaches the river from its own turn
//         (each with every hand that we have there, see lift())
//         finer    our ranges, about twice the bet sizes and a finer goal (FINE, the one of SIZE-LATE.md). River B: ranges out of that finer turn; river A: the ranges the app has
// Turns and rivers are solved by the app's own code (tree.js) with its own sizes, to half its distance, as the hands that ship are (late-pack.mjs).
//
// The file: {id, source, ms, turn, river | riverA and riverB}, each of them {exploit, at, rows} or {lacks: why}; `lifted`: see lift(). app: at = [{acts, facing, rare}], a decision each; the others: [rare or null where it has no such decision].
// A row: [decision, hand, kind of play, how often, loss as a share of what grade() measures by, is it the favourite?], for the app also [.., share of the street, mark]: 1 right, 0 wrong, -1 no grade, by grade() without sizes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
const web = new URL("../../../trainer/", import.meta.url);
const { install, nested, stopWorkers } = await import(new URL("test/core/shim.mjs", web));
install({ library: "bare" });
nested.cores = +(process.env.CORES || 2);
const { decision, open } = await import(new URL("agree.mjs", web));
const { LATE, Tree } = await import(new URL("web/js/tree.js", web));
const M = await import(new URL("web/js/model.js", web));
const { COMBOS, parse } = await import(new URL("web/js/cards.js", web));

const LONG = 1200000;
const half = (street) => ({ target: LATE[street].target / 2, maxMs: LONG });
/** As in size-late.mjs, which cannot be imported: it runs when it is. */
export const FINE = {
  turn: { sizes: { turnBet: [0.33, 0.5, 0.75, 1, 1.5, 2], turnRaise: [0.75, 1.25], riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] }, how: { target: 0.0005, maxMs: LONG, maxMb: 3000, allinSpr: 3 } },
  river: { sizes: { riverBet: [0.2, 0.33, 0.5, 0.75, 1, 1.3, 1.75, 2.5], riverRaise: [0.5, 0.75, 1.25] }, how: { target: 0.00003, maxMs: LONG, maxMb: 3000, allinSpr: 1000 } },
};
const WAY = 0.07; // as on the flop (pick.mjs)
const FLOPS = new URL("web/data/flops/", web);
const say = (a) => a.t + (a.to ?? "");
const act = (s) => ({ t: s[0], to: s.length > 1 ? +s.slice(1) : undefined });
const same = (a, b) => a.t === b.t && (!a.to || (!!b.to && Math.abs(b.to / a.to - 1) < 0.02));
const cut = (x) => Math.round(x * 1e4) / 1e4;
const sum = (l) => l.reduce((a, b) => a + b, 0);

/** The steps of named actions from `from` on, or null where this solution has no such action. */
async function follow(tree, from, acts) {
  let steps = from;
  for (const a of acts) {
    const i = (await tree.node(steps)).acts.findIndex((b) => same(act(a), b));
    if (i < 0) return null;
    steps = [...steps, i];
  }
  return steps;
}
/** By kind of play: {i, f, loss, top}. All bets are one play and so are all raises; any size speaks for its kind. */
export function plays(d) {
  const l = M.byKind(d).map((x) => ({ kind: x.kind, i: x.i, f: sum(x.all.map((j) => d.freq[j])), ev: Math.max(...x.all.map((j) => d.ev[j])) }));
  const [best, top] = [Math.max(...l.map((x) => x.ev)), Math.max(...l.map((x) => x.f))];
  const base = Math.max(d.toCall > 0 ? M.price(d).win : d.pot, 1);
  return l.map((x) => ({ ...x, loss: cut((best - x.ev) / base), top: x.f >= top - 1e-6 ? 1 : 0 }));
}
const rowsOf = (v, k, more = () => []) => [...v.hands].flatMap(([c, h]) => {
  if (!(v.reach[v.player][c] > 0)) return [];
  const d = decision(v, c, h);
  return plays(d).map((x) => [k, c, x.kind, cut(x.f), x.loss, x.top, ...more(d, x, c)]);
});

/** Every decision of a street that the app grades, with its marks. */
async function own(tree, root) {
  const out = { at: [], rows: [] };
  const walk = async (steps, acts, came) => {
    const v = await tree.node(steps);
    out.exploit ??= v.exploit;
    const reach = v.reach[v.player];
    const all = sum([...v.hands.keys()].map((c) => reach[c]));
    if (!(all > 0)) return;
    const k = out.at.push({ acts, facing: v.toCall > 0, rare: cut(v.rare ?? 1) }) - 1;
    out.rows.push(...rowsOf(v, k, (d, x, c) => {
      const g = M.grade(d, x.i, { simple: true });
      return [+((came * reach[c]) / all).toPrecision(4), !M.counts(g) ? -1 : g.score === 100 ? 1 : 0];
    }));
    for (const [i, a] of v.acts.entries()) if (v.mix[i] >= M.RARE && v.next(i) === "node") await walk([...steps, i], [...acts, say(a)], came * v.mix[i]);
  };
  await walk(root, [], 1);
  return out;
}
/** The same decisions in another solution of the street. */
async function theirs(tree, root, at) {
  const out = { at: [], rows: [] };
  out.exploit = (await tree.node(root)).exploit;
  for (const [k, x] of at.entries()) {
    const steps = await follow(tree, root, x.acts);
    const v = steps && (await tree.node(steps));
    out.at.push(v ? cut(v.rare ?? 1) : null);
    if (v) out.rows.push(...rowsOf(v, k));
  }
  return out;
}
/** Ways from a turn to the river that the app may grade after (turnDoubt in model.js: not where the first player bet or anybody raised): [{acts, w}]. */
async function ways(tree, steps, acts = [], w = 1) {
  const v = await tree.node(steps);
  const out = [];
  for (const [i, a] of v.acts.entries()) {
    if (v.mix[i] < WAY || a.allin || a.t === "r" || (a.t === "b" && v.player === 0)) continue;
    const go = [[...steps, i], [...acts, say(a)], w * v.mix[i]];
    if (v.next(i) === "card") out.push({ acts: go[1], w: go[2] });
    else if (v.next(i) === "node") out.push(...(await ways(tree, ...go)));
  }
  return out;
}
/** What a street begins with after `steps` and a card, before anything is solved: what Tree.node() hands to its solver. */
async function begin(tree, steps, card) {
  const [v, i, c] = [await tree.node(steps.slice(0, -1)), steps.at(-1), parse(card)[0]];
  const m = v.after(i);
  const back = m.bets.map((b, p) => Math.max(0, b - m.bets[1 - p]));
  return { ranges: v.reachAfter(i).map((r) => Array.from(r, (x, k) => (COMBOS[k].includes(c) ? 0 : x))), board: [...v.board, c], pot: m.pot - sum(back), stacks: m.stacks.map((x, p) => x + back[p]), rake: tree.rake, began: Math.min(v.rare ?? 1, v.mix[i]) };
}
const sparse = (x) => ({ ...x, ranges: x.ranges.map((r) => r.flatMap((w, c) => (w > 0 ? [[c, +w.toPrecision(6)]] : []))) });
const full = (x) => ({ ...x, ranges: x.ranges.map((r) => { const l = Array(1326).fill(0); for (const [c, w] of r) l[c] = w; return l; }) });
const finer = (from, street) => Object.assign(new Wide(from), { sizes: FINE[street].sizes, fine: FINE[street].how });
/** In some solutions nobody gets this far with any hand: then it says nothing about the river. */
const reached = (p) => p.catch((e) => { if (/ranges is empty/.test(e.message)) return { lacks: "never gets there", exploit: 0 }; throw e; });
const close = (x, goal) => { if (!(x.exploit <= goal * 1.001)) throw new Error(`only within ${x.exploit}, goal ${goal}`); return x; };

/**
 * The solver leaves out hands under 1% of the commonest one (request() in tree.js). Of the hands we have on a turn all four voters together hold only half (cover.mjs), and without an answer from each there is no grade.
 * So the others hold every hand of ours at least at FLOOR, as they did on the flop (SMALL in the queue there): what is asked is how such a hand is played against their ranges. `lifted`: how much that adds, as a share
 * of the range, the larger of the two. At 1% it was up to a third of a range, so these solves take hands from 0.1% on (Wide), and ours alone goes by the 1% of the app.
 * FLOOR has to be over 0.1%: the engine itself leaves out what is not more than that (deal_hands in bot/src/solver.rs). In the first test it was exactly 0.1%, and the hands it should have kept were gone again (THREEBET-TURNS-2.md).
 */
const FLOOR = 0.0011;
const CUT = 0.001;
class Wide extends Tree {
  request(from) {
    const list = (r) => ((top) => r.flatMap((x, c) => (x > top * CUT ? [[c, Math.round((x / top) * 1e5) / 1e5]] : [])))(Math.max(...r));
    return { ...super.request(from), ranges: from.reach.map((r) => list([...r])) };
  }
}
export function lift(from, ours) {
  const has = full(ours).ranges;
  let lifted = 0;
  const ranges = from.ranges.map((r, p) => {
    const [top, mine] = [Math.max(...r), Math.max(...has[p])];
    const out = r.map((x, c) => (has[p][c] > 0.01 * mine ? Math.max(x, FLOOR * top) : x));
    lifted = Math.max(lifted, sum(out) / (sum(r) || 1) - 1);
    return out;
  });
  return { from: { ...from, ranges }, lifted: cut(lifted) };
}

/** One job. `app`: what the job "app" of the same turn gave, for all others. */
export async function run(spec, source, app, solves) {
  const t0 = Date.now();
  const mine = source === "app" || source === "finer";
  const tree = open(mine ? fileURLToPath(new URL(`${spec.pot}-${spec.flop}.bin`, FLOPS)) : path.join(solves, `${spec.pot}_${source}-${spec.flop}.bin`));
  const out = { id: spec.id, source, ms: {} };
  const flop = await follow(tree, [], spec.line);
  if (!flop) throw new Error("this flop has no such way to the turn: another tree");
  const first = await begin(tree, flop, spec.turn);
  const usual = (from, street) => Object.assign(new (source === "app" ? Tree : Wide)(from), { fine: half(street) });
  if (source === "app") {
    const turn = usual(first, "turn");
    out.turn = close(await own(turn, []), turn.fine.target);
    out.ms.turn = Date.now() - t0;
    out.start = { turn: sparse(first) };
    const l = await ways(turn, []);
    if (l.length) {
      let r = spec.roll * sum(l.map((x) => x.w));
      out.line = (l.find((x) => (r -= x.w) < 0) || l.at(-1)).acts;
      const next = await begin(turn, await follow(turn, [], out.line), spec.river);
      out.start.river = sparse(next);
      const river = usual(next, "river");
      out.river = close(await own(river, []), river.fine.target);
    } else out.river = { lacks: "no way through this turn after which a river is graded" };
  } else {
    const make = source === "finer" ? finer : usual;
    /** A street from `from`, held against the same one of ours. */
    const street = async (from, which) => {
      const x = lift(from, app.start[which]);
      const t = make(x.from, which);
      return [t, { lifted: x.lifted, ...close(await reached(theirs(t, [], app[which].at)), t.fine.target) }];
    };
    const [turn, said] = await street(first, "turn");
    out.turn = said;
    out.ms.turn = Date.now() - t0;
    const names = source === "finer" ? ["riverA", "riverB"] : ["river"];
    if (app.river.lacks || said.lacks) for (const n of names) out[n] = app.river.lacks ? app.river : said;
    else {
      [, out[names.at(-1)]] = await street(await begin(turn, await follow(turn, [], app.line), spec.river), "river");
      if (source === "finer") [, out.riverA] = await street(full(app.start.river), "river");
    }
  }
  out.ms.all = Date.now() - t0;
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [id, source, to, solves] = process.argv.slice(2);
  const spec = JSON.parse(fs.readFileSync(new URL("test.json", import.meta.url), "utf8")).find((x) => x.id === id);
  const name = (s) => path.join(to, `${id}.${s}.json.gz`);
  let code = 0;
  try {
    const x = await run(spec, source, source === "app" ? null : JSON.parse(gunzipSync(fs.readFileSync(name("app")))), solves);
    fs.writeFileSync(`${name(source)}.new`, gzipSync(JSON.stringify(x)));
    fs.renameSync(`${name(source)}.new`, name(source)); // whole or not at all
    console.log(JSON.stringify({ ms: x.ms, exploit: x.turn.exploit, rows: x.turn.rows.length, mb: Math.round(process.memoryUsage().rss / 1e6) }));
  } catch (e) {
    console.log(`failed: ${e.message}`);
    code = 1;
  }
  await stopWorkers();
  process.exit(code);
}
