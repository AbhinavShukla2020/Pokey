// Runs of Practice before the flop, played by made-up players: how far looks alone get, what is given away, what repeats, and whether good play still scores.
//   nice node trainer/test/practice/pre-players.mjs OUT.json [SEEDS] [open,bb-defend,mix] [hard,1,2,3] [LENGTH]
//   WEB=file:///<other copy>/web/js/ measures another version .
import fs from "node:fs";
import { nested, rng } from "../core/shim.mjs";
const [, , out, seeds = "10", what = "open,bb-defend,mix", hows = "hard,2,3", length = "200"] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 2;
const { load } = await import("../tutor/app.mjs");
const [D, X, S, C, M, H] = await Promise.all(["drills.js", "mix.js", "store.js", "cards.js", "model.js", "habits.js"].map(load));
await D.flopsIn;
const { lately } = await import("../../web/js/pre-sheet.js");

/** A rule of thumb for how good a starting hand is (Chen), so that a player who knows about seats and prices, and nothing of our charts, can be made up. */
const chen = (c) => {
  const [x, y] = c.map(C.rank).sort((a, b) => b - a);
  const v = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10][x];
  if (x === y) return Math.max(5, 2 * v);
  const gap = x - y - 1;
  return v + (C.suit(c[0]) === C.suit(c[1]) ? 2 : 0) - [0, 1, 2, 4, 5][Math.min(gap, 4)] + (gap < 2 && x < 10 ? 1 : 0);
};
const RAISES = { LJ: 7, HJ: 6.5, CO: 6, BTN: 5 };
/** `d`: the decision, `say`: what the three simple players do. Each gives a kind of play. */
const PLAYERS = {
  looks: (d, say) => say[0], careful: (d, say) => say[1], loose: (d, say) => say[2],
  folds: () => "fold", calls: (d) => (d.kinds.includes("call") ? "call" : "raise"), raises: () => "raise",
  opposite: (d, say) => (say[0] !== "fold" ? "fold" : d.kinds.includes("call") ? "call" : "raise"),
  // Goes by the size of the raise alone, and by who raised alone.
  price: (d, say) => (!d.to ? say[0] : d.to < 2.3 ? "call" : d.to > 2.7 ? "fold" : say[0]),
  seat: (d, say) => (!d.to ? (d.seat === "BTN" ? "raise" : "fold") : d.seat === "BTN" ? "call" : "fold"),
  // Knows that late seats raise more hands and that a small raise is cheap to call, by a rule of thumb.
  // Remembers what was right for this hand the last time, from wherever that was: the same again, or the other way round.
  same: (d, say) => d.last ? (d.last === "fold" ? "fold" : d.kinds.includes("call") ? "call" : "raise") : null,
  flip: (d, say) => d.last ? (d.last !== "fold" ? "fold" : d.kinds.includes("call") ? "call" : "raise") : null,
  sound: (d) => { const q = chen(d.c); return !d.to ? (q >= RAISES[d.seat] ? "raise" : "fold") : q >= 11 ? "raise" : q >= { LJ: 4, HJ: 3.7, CO: 3.2, BTN: 2.2 }[d.seat] + 2.4 * (d.to - 2) ? "call" : "fold"; },
};
const all = [];
for (const how of hows.split(",")) for (const id of what.split(",")) for (let seed = 1; seed <= +seeds; seed++) {
  Math.random = rng(1000 * seed + 17);
  S.put("meta", "settings", { ...(how === "hard" && { hardness: "hard" }), endless: "pre" });
  S.put("meta", "check", { level: +how || 2, right: 5, of: 10, missed: [], when: 1 });
  const pr = D.profile([]);
  const mix = id === "mix" ? X.endlessMix({ random: Math.random }) : null;
  const drill = mix ? null : D.drill(id);
  const avoid = [];
  const l = [];
  const stop = new AbortController();
  let end = null;
  for (let i = 0; i < +length && !end; i++) {
    const opt = { avoid: lately(how === "hard" ? avoid : avoid.slice(-200)), flops: [], signal: stop.signal };
    let d = null;
    for (let go = 0; !d && go < 3; go++) d = await (mix ? mix.source(opt) : drill.make({ ...opt, ...D.tuned(pr, drill), wide: false, stored: true, ...(how === "hard" && { hard: true }) })).catch((e) => ((end = e.spent ? "spent" : e.message), e.spent && (go = 9), null));
    if (!d) break;
    end = null;
    avoid.push(d.sig);
    const k = H.lookOf(d);
    const line = M.readPreKey(d.key).line;
    const up = line.find((t) => t !== "f");
    const x = { d: d.drill, i, line: line.join(" "), to: up ? +up.slice(1) : 0, seat: up ? ["LJ", "HJ", "CO", "BTN"][line.indexOf(up)] : ["LJ", "HJ", "CO", "BTN"][line.length], h: C.className(C.classOf(...d.hero.cards)), c: [...d.hero.cards], kinds: [...new Set(d.acts.map(D.KIND))], best: k.best, marks: k.marks, hard: k.hard, trivial: k.trivial, clear: k.clear, twin: !!d.look?.twin, turn: !!d.turn, before: !!d.before, say: k.say.map((s) => s.kind) };
    x.last = l.findLast((y) => y.h === x.h && !y.to === !x.to)?.best;
    x.did = Object.fromEntries(Object.entries(PLAYERS).map(([n, f]) => [n, x.marks[f(x, x.say)] ?? null]));
    l.push(x);
  }
  all.push({ how, id, seed, end, l });
}
if (out && out !== "-") fs.writeFileSync(out, JSON.stringify(all));

const avg = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
const say = (x) => (Number.isNaN(x) ? "  -" : String(Math.round(100 * x)).padStart(3));
const right = (l, n) => avg(l.map((x) => x.did[n]).filter((x) => x !== null).map(Number));
console.log("share right in %, ± over seeds for looks; hard, giveaway: share of hands most, none of the simple players get wrong; again: same hand, seat and raise dealt before in the run; alike: same hand and same answer, any seat or size");
console.log("what         hands     n  end" + Object.keys(PLAYERS).map((n) => n.slice(0, 7).padStart(8)).join("") + "  | hard give twin turn befo | fold call raise | again alike | LJ HJ CO BTN");
for (const how of hows.split(",")) for (const id of what.split(",")) for (const n of [40, 80, 200].filter((x) => x <= +length)) {
  const runs = all.filter((r) => r.how === how && r.id === id).map((r) => ({ ...r, l: r.l.slice(0, n) }));
  const l = runs.flatMap((r) => r.l);
  const looks = runs.map((r) => right(r.l, "looks"));
  const sd = Math.sqrt(avg(looks.map((x) => (x - avg(looks)) ** 2)));
  const twice = (key) => avg(runs.map((r) => 1 - new Set(r.l.map(key)).size / r.l.length));
  console.log(`${id.padEnd(10)}${how.padEnd(5)}${String(n).padStart(3)}${(l.length / runs.length).toFixed(0).padStart(6)}  ${String(runs.filter((r) => r.end === "spent" && r.l.length < n).length).padStart(3)}${Object.keys(PLAYERS).map((p) => say(right(l, p)).padStart(8)).join("")}  | ${["hard", "trivial", "twin", "turn", "before"].map((k) => say(avg(l.map((x) => +x[k]))) + " ").join("")}| ${["fold", "call", "raise"].map((k) => say(avg(l.map((x) => +(x.best === k))))).join("  ")} | ${say(twice((x) => x.h + x.line))}  ${say(twice((x) => x.h + x.best + !!x.to))} | ${["LJ", "HJ", "CO", "BTN"].map((s) => say(avg(l.map((x) => +(x.seat === s))))).join("")}  ±${say(sd)}`);
}
process.exit(0);
