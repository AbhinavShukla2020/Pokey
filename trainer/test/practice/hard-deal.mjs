// What Practice deals, measured by habit players (web/js/habits.js): Endless as the app runs it, with the later streets of the hands played on.
//   nice node trainer/test/practice/hard-deal.mjs OUT.jsonl SEED N LEVEL [adapts|hard] [drill,drill: these drills instead of Endless]
//   WEB=<other copy>/web/js/ measures another version. hard-table.mjs prints the tables.
import fs from "node:fs";
import { nested, rng } from "../core/shim.mjs";
const [, , out, seed = "1", n = "100", level = "2", how = "adapts", only] = process.argv;
globalThis.pokeyAllSpots = false; // the default: only the spots the solver is sure of
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
Math.random = rng(+seed);
nested.cores = 2;
const { load } = await import("../tutor/app.mjs");
const [D, X, S, C] = [await load("drills.js"), await load("mix.js"), await load("store.js"), await load("cards.js")];
const H = await import("../../web/js/habits.js");
await D.flopsIn;
S.put("meta", "settings", { ...(how === "hard" && { hardness: "hard" }), ...(process.env.ENDLESS && { endless: process.env.ENDLESS }) }); // ENDLESS=post: only after the flop
S.put("meta", "check", { level: +level, right: 5, of: 10, missed: [], when: 1 }); // the level of a player without answers yet
const lines = fs.createWriteStream(out, { flags: "a" });
const t0 = Date.now();
let ms = 0;
const put = (d, via) => {
  const l = H.lookOf(d);
  lines.write(JSON.stringify({ how, lv: +level, via, d: d.drill, s: d.street, k: d.key, c: C.names(d.hero.cards), sig: d.sig, best: l.best, marks: l.marks, say: l.say.map((x) => x.kind), t: +l.trivial, h: +l.hard, cl: +l.clear, w: l.wrong, n: l.n, kinds: [...new Set(d.acts.map(D.KIND))], hd: d.hard, look: d.look, seed: +seed }) + "\n");
};
const stop = new AbortController();
const [avoid, flops] = [[], []];
const opt = () => ({ avoid: new Set(avoid.slice(how === "hard" ? 0 : -60)), flops: flops.slice(-8), signal: stop.signal, fast: false });
const mix = only ? null : X.endlessMix();
const pr = D.profile([]);
let bad = 0;
for (let i = 0; i < +n && bad < 25; i++) {
  try {
    const t = Date.now();
    const drill = only && D.drill(only.split(",")[i % only.split(",").length]);
    const d = drill ? await drill.make({ ...opt(), ...D.tuned(pr, drill), pos: undefined, hard: how === "hard" }) : await mix.source(opt());
    ms += Date.now() - t;
    avoid.push(d.sig);
    if (d.flop) flops.push(d.flop);
    put(d, "new");
    if (drill) continue;
    for (let k = 0; k < 3; k++) await mix.ahead(); // what the app does while the player thinks
    if (d.street !== 1 || !d.entry) continue;
    const hand = D.playOn(d);
    for (let x = d; hand && x; ) {
      const s = await hand.act(x.freq.indexOf(Math.max(...x.freq)), undefined, { reading: true }).catch(() => null);
      x = s?.decision;
      if (x && !x.proxy && !x.rough) put(x, "on");
    }
    hand?.stop();
  } catch (e) {
    bad++;
    console.log("  ", e.message);
  }
  if (i % 25 === 24) console.log(i + 1, ((Date.now() - t0) / 60000).toFixed(1), "min, waiting for a spot", Math.round(ms / (i + 1)), "ms");
}
lines.end(() => process.exit(0));
