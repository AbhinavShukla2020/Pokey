// The hands Practice really serves after the flop, dealt with a fixed seed and written down whole: every grade, every word under it, the
// solution it rests on and what a finer solve needs to check it (served-jobs.mjs).
//   nice node trainer/test/practice/served.mjs OUT.jsonl SEED [PER_DRILL] [drill,drill | all]     FLOPS_PER_DRILL=24  KEEP=folder for the flops
// The spots are those of the setting "only the most reliable ones"; with `all` as a prefix (all:3bet-pots,...) every kind of spot.
// A name like limped-river, raised-turn or 3bet-flop is a drill of that pot and street, as a player can make one.
// "played" is the rest of a hand after its flop answer, as Practice goes on with it: the player takes a play of the solver, or now and then any other.
// The seed fixes the deals as long as every solve ends by its goal and not by the clock, so give it a quiet machine.
import fs from "node:fs";
import { nested, rng } from "../core/shim.mjs";

const [, , out, seed = "1", per = "40", which = ""] = process.argv;
const every = which.startsWith("all:");
globalThis.pokeyAllSpots = every;
Math.random = rng(+seed);
const A = await import("../tutor/app.mjs");
nested.cores = 2; // one helper: two threads
const { cards: C, model: M, drills: D } = A;
const pool = await A.load("flop-pool.js");
const { verdict } = await A.load("honest.js");
const { why } = await A.load("why.js");
const claims = await import("../tutor/claims.mjs");

const ids = which ? which.replace("all:", "").split(",") : D.DRILLS.filter((d) => d.street).map((d) => d.id);
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const range = (r) => [...r].flatMap((w, c) => (w > 0 ? [[c, r4(w)]] : []));
await D.flopsIn;
const own = new Map();
const drillOf = (id) => {
  const [, pot, street] = /^(raised|3bet|4bet|limped)-(flop|turn|river)$/.exec(id) || [];
  if (!pot) return D.drill(id);
  if (!own.has(id)) own.set(id, D.customDrill({ name: id, pot: [pot], street }));
  return own.get(id);
};
const t0 = Date.now();
const say = (...x) => console.log(((Date.now() - t0) / 60000).toFixed(1), ...x);

// A device that has practised for a while has flops of its own; without them the one stored flop would be dealt over and over.
const flopsPer = +(process.env.FLOPS_PER_DRILL || 6);
for (const id of ids.flatMap((x) => (x === "played" ? ["cbet-ip", "vs-cbet", "cbet-oop"] : x))) {
  const d = drillOf(id);
  for (let i = 0; i < flopsPer && (await D.stock(d, {}, flopsPer).catch((e) => (say(id, e.message), true))); i++);
  say(id, "flops on hand", pool.kept().length);
}
if (process.env.KEEP) for (const e of pool.kept()) {
  fs.mkdirSync(process.env.KEEP, { recursive: true });
  const name = e.id.replaceAll(":", "_");
  fs.writeFileSync(`${process.env.KEEP}/${name}.flop`, Buffer.from((await pool.openBook(e)).buf));
  fs.writeFileSync(`${process.env.KEEP}/${name}.entry`, JSON.stringify(e));
}

/** The street's own start: what the solver was given. */
function frame(d) {
  const v = d.view;
  const f = v.frame;
  if (!f) return { steps: [], board: C.names(d.tree.board), pot: d.tree.start.pot, stack: d.tree.start.stacks, ranges: d.tree.start.reach.map(range) };
  return { steps: v.frameSteps, board: C.names(f.board), pot: f.pot, stack: f.stacks, ranges: f.reach.map(range) };
}
const pr = D.profile([]);
const lines = fs.createWriteStream(out);
const avoid = [];
const flops = [];
let n = 0;
/** Write one decision down. `id`: where it came from. */
async function keep(d, id) {
  const v = d.view;
  const t = await claims.truth(d).catch((e) => (say(d.key, e.message), null));
  const faults = t ? (await claims.verdicts(d, t, false).catch((e) => ({ r: [{ kind: "crash", ok: false, text: e.stack }] }))).r.filter((x) => x.ok === false) : [];
  const acts = d.acts.map((a, i) => ({ label: M.actLabel(a, { pot: d.toCall ? 0 : d.pot }), freq: r4(d.freq[i]), ev: d.ev[i], grade: M.grade(d, i), simple: M.grade(d, i, { simple: true }),
    verdict: verdict(d, i), verdictSimple: verdict(d, i, { simple: true }), plain: why(d, i).plain }));
  lines.write(JSON.stringify({ n: n++, seed: +seed, sure: !every, drill: id, key: d.key, title: d.title, street: d.street, pot: d.pot, toCall: d.toCall, win: d.toCall > 0 ? M.price(d).win : d.pot, board: C.names(d.board), hero: C.names(d.hero.cards), p: v.player,
    made: C.read(d.hero.cards, d.board).label, history: d.history, main: M.mainOf(d), exploit: d.exploit, margin: M.margin(d), rare: v.rare, source: v.source, equity: t?.equity, need: t?.need, acts, raw: d.acts, mix: v.mix.map(r4),
    line: d.entry.line, matchup: d.entry.who, entry: { board: d.entry.board, pot: d.entry.pot, stack: d.entry.stack, pot_type: d.entry.pot_type, exploit: d.entry.exploit, base: d.entry.base }, path: d.path, frame: frame(d), local: d.steps, hc: C.combo(...d.hero.cards),
    foe: range(v.reach[1 - v.player]), hands: [...v.hands].map(([c, h]) => [c, r4(v.reach[v.player][c]), h.freq, h.ev]), faults }) + "\n");
  if (n % 20 === 0) say(n, "dealt");
}
const opt = (drill) => ({ ...D.tuned(pr, drill), pos: undefined, avoid: new Set(avoid.slice(-60)), flops: flops.slice(-8) });
/** A hand played on from its flop answer; what follows is written down, the flop itself is not. */
async function played() {
  const drill = D.drill(["cbet-ip", "vs-cbet", "cbet-oop"][Math.floor(Math.random() * 3)]);
  const d = await drill.make(opt(drill));
  avoid.push(d.sig);
  flops.push(d.flop);
  const hand = D.playOn(d);
  for (let at = d; at; ) {
    const may = at.acts.map((_, i) => i).filter((i) => at.acts[i].t !== "f");
    let t = Math.random();
    let i = Math.random() < 0.65 ? at.freq.findIndex((f) => (t -= f) < 0) : may[Math.floor(Math.random() * may.length)];
    if (i < 0 || at.acts[i].t === "f") i = may[0];
    at = (await hand.act(i)).decision;
    if (!at) break;
    await D.rangeEquity(at);
    await keep(at, "played");
  }
  hand.stop();
}
for (let k = 0; k < +per; k++) for (const id of ids) {
  try {
    if (id === "played") {
      await played();
      continue;
    }
    const drill = drillOf(id);
    const d = await drill.make(opt(drill));
    avoid.push(d.sig);
    flops.push(d.flop);
    await D.rangeEquity(d);
    await keep(d, id);
  } catch (e) {
    say(id, "not dealt:", e.message);
  }
}
lines.end();
say("done", n);
await A.stop();
