// Turns and rivers with no bet yet: how far does somebody get who knows only what kind of hand they hold? The plan and the limits: bot/eval/FIRST-TO-ACT.md.
//   nice node trainer/test/practice/kind-tell.mjs [SEEDS 501,502,503] [N 120] [3,hard] [river-bet,turn-barrel,turn-probe]      WEB=<other copy>/web/js/ measures another version
import { nested, rng } from "../core/shim.mjs";
const [, , seeds = "501,502,503", n = "120", hows = "3,hard", which = "river-bet,turn-barrel,turn-probe"] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 2;
// What was had is remembered for a visit, so each run needs a process of its own.
if (seeds.includes(",") || hows.includes(",") || which.includes(",")) {
  const { execFileSync } = await import("node:child_process");
  for (const d of which.split(",")) for (const how of hows.split(",")) {
    const all = seeds.split(",").flatMap((s) => JSON.parse(execFileSync(process.execPath, [process.argv[1], s, n, how, d], { encoding: "utf8", maxBuffer: 1e8 }).split("FOUND")[1]));
    say(d, how, all);
  }
  process.exit(0);
}
const { load } = await import("../tutor/app.mjs");
const [D, H, L, C] = await Promise.all(["drills.js", "habits.js", "leaks.js", "cards.js"].map(load));
await D.listsIn;
Math.random = rng(+seeds * 7919);
const d = D.drill(which);
const out = [];
const avoid = new Set();
const flops = [];
for (let i = 0; i < +n; i++) {
  const x = await d.make({ ...(hows === "hard" ? { hard: true, level: 3 } : { level: +hows }), avoid, flops: flops.slice(-60), wide: false, stored: true }).catch(() => null);
  if (!x?.ready) break; // the hands solved ahead are what is looked at
  avoid.add(x.sig);
  flops.push(x.flop);
  const l = H.lookOf(x);
  out.push({ kind: L.handKind({ s: x.street, c: x.hero.cards, b: x.board }), best: l.best, cat: C.read(x.hero.cards, x.board).cat, odd: H.isException(x), rare: !!x.pack?.rare, rules: l.say[0].kind, hard: l.hard, trivial: l.trivial });
}
console.log("FOUND" + JSON.stringify(out));
process.exit(0);

function say(d, how, l) {
  const pc = (k, m = l.length) => `${Math.round((100 * k) / (m || 1))}%`;
  const usual = (from) => { const c = {}; for (const x of from) ((c[x.kind] ??= {})[x.best] = (c[x.kind][x.best] || 0) + 1); return (x) => Object.entries(c[x.kind] || {}).sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const half = [l.filter((_, i) => i % 2), l.filter((_, i) => !(i % 2))];
  const knows = half.reduce((t, h, i) => t + h.filter((x) => usual(half[1 - i])(x) === x.best).length, 0);
  const by = {};
  for (const x of l) ((by[x.kind] ??= {})[x.best] = (by[x.kind][x.best] || 0) + 1);
  console.log(`${d} ${how}: ${l.length} hands; knows the kind only ${pc(knows)}; one answer ${["check", "raise", "fold", "call"].map((k) => [k, l.filter((x) => x.best === k).length]).filter((x) => x[1]).map(([k, n]) => `${k} ${pc(n)}`).join(" ")}; an exception ${pc(l.filter((x) => x.odd).length)}, against its own kind ${pc(l.filter((x) => x.rare).length)}; plain rules ${pc(l.filter((x) => x.rules === x.best).length)}; hard ${pc(l.filter((x) => x.hard).length)}, trivial ${pc(l.filter((x) => x.trivial).length)}; ${Object.entries(by).map(([k, c]) => `${k}: ${Object.entries(c).map(([b, n]) => `${b} ${n}`).join(" ")}`).join(", ")}`);
}
