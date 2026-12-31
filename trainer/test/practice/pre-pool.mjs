// How many different questions before the flop Practice has: every hand of every spot trust.js lets through, by what habits.js calls it.
//   nice node trainer/test/practice/pre-pool.mjs [OUT.json]
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [D, H, T, C, M] = [await load("drills.js"), await load("habits.js"), await load("trust.js"), await load("cards.js"), await load("model.js")];
await D.flopsIn;
const N = ["LJ", "HJ", "CO", "BTN"];
const out = [];
for (const n of [6]) for (let i = 0; i < 4; i++) for (const to of [0, ...T.CHECKED_RAISES]) {
  const line = [...Array(n - 6 + i).fill("f"), ...(to ? ["r" + to, ...Array(4 - i).fill("f")] : [])];
  if (!T.sureLine(line, { n })) throw new Error(line.join(" "));
  for (let k = 0; k < 169; k++) {
    const d = await D.replay({ k: M.preKey(line, 100, n), c: C.COMBOS[C.classCombos(k)[0]] }).catch(() => null);
    if (!d) continue;
    const l = H.lookOf(d);
    out.push({ at: `${to ? "BB v " : ""}${N[i]}${to ? " " + to : ""}`, seat: N[i], to, h: C.className(k), k, size: C.classSize(k), clear: l.clear, hard: l.hard, trivial: l.trivial, plain: l.plain, best: l.best, look: l.look, marks: l.marks, wrong: l.wrong, odd: M.outOfOrder?.(d.view, k) ?? null, doubt: M.doubtful(d) });
  }
}
const row = (a, l) => {
  const g = l.filter((x) => !x.doubt && x.odd === null);
  const lures = new Set(g.filter((x) => x.hard).map((x) => x.look));
  const tw = g.filter((x) => x.plain && !x.hard && lures.has(x.look));
  const by = (m) => ["fold", "call", "raise"].map((k) => m.filter((x) => x.best === k).length).join("/");
  const hard = g.filter((x) => x.hard);
  console.log(a.padEnd(12), "all", g.length, " clear", g.filter((x) => x.clear).length, " hard", hard.length, by(hard), " same look, plain", tw.length, by(tw), " live", g.filter((x) => !x.trivial).length, " hands:", hard.map((x) => x.h + (x.best === "fold" ? "-" : x.best === "call" ? "c" : "+")).join(" "));
};
for (const at of [...new Set(out.map((x) => x.at))]) row(at, out.filter((x) => x.at === at));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out));
stop();
process.exit(0);
