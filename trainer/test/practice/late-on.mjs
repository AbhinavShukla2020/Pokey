// A hand of a turn or river played on past its decision with the page's own playOn(), from the full form and from that of the hosted copy: does the next decision come, does the next street, and does everything have its values?
//   nice -n 10 node trainer/test/practice/late-on.mjs [every nth decision] [WORK of late-add.mjs pick: its hands instead]
// The same dice for both forms. A river behind a turn is solved here, as on the page. The player makes the play the solution makes most; a play that would fold is left for a call, so that the hand goes on.
import fs from "node:fs";
import path from "node:path";
globalThis.pokeyLate = globalThis.pokeyOpeners = "on";
globalThis.pokeyAllSpots = true;
const { load, stop } = await import("../tutor/app.mjs");
const { rng } = await import("../core/shim.mjs");
const [D, M, C, R, F, A] = await Promise.all(["drills", "model", "cards", "late-ready", "flop-pool", "late-tree"].map((f) => load(`${f}.js`)));
const { askedText, usesOf } = await import("../../pack.mjs");
await D.flopsIn;
await D.listsIn;
const data = (f) => JSON.parse(fs.readFileSync(new URL(`../../web/data/late/${f}.json`, import.meta.url), "utf8"));
const by = new Map(D.flops().map((e) => [e.id, e]));
const from = process.argv[3];
const files = new Map();
let list;
if (from) {
  const l = fs.readFileSync(path.join(from, "hands.jsonl"), "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x));
  l.forEach((x, n) => files.set(n, x.streets));
  list = l.flatMap((x, n) => x.hands.map((h) => ({ ...h, f: x.f, n })));
} else list = R.openList(data("index"));
const full = (n) => files.get(n) || files.set(n, data(n)).get(n);
const nth = +process.argv[2] || 1;
const uses = usesOf(list, full);
const short = new Map();
const hosted = (n) => short.get(n) || short.set(n, JSON.parse(askedText(full(n), R, full(n).map((_, i) => uses.get(`${n}.${i}`)))).streets).get(n);
const seen = new Set();
const some = list.filter((x) => by.has(x.f) && ((k) => !seen.has(k) && seen.add(k))(`${x.n} ${x.at} ${x.steps} ${from ? x.c : ""}`)).filter((_, i) => i % nth === 0);
const sum = { hands: 0, later: 0, rivers: 0, over: 0, other: 0, other_play: 0 };
for (const [k, x] of some.entries()) {
  const ways = [];
  for (const form of [full, hosted]) {
    const entry = by.get(x.f);
    const charts = form(x.n)[x.at[0]].t;
    const tree = A.ownTree(await F.openBook(entry), charts);
    tree.cache.clear();
    tree.given = tree.beside = undefined;
    R.give(tree, x.at.map((i) => R.readStreet(form(x.n)[i])), [0, 1, 2, 3]);
    Math.random = rng(1000 + k);
    const way = [];
    let hand;
    try {
      const d = await D.replay({ k: `${x.f}|${x.steps.join(".")}`, c: [...C.COMBOS[x.c]].reverse(), p: M.seatsOf(entry)[entry.seats[x.p]], d: x.ids[0], ...(charts && { sa: charts }) });
      if (d.view.charts !== charts) throw new Error("the wrong tree");
      if (d.view.solvedAs) throw new Error("the first decision was solved here");
      hand = D.playOn(d, true);
      for (let go = 0; go < 8 && hand.state.decision; go++) {
        const now = hand.state.decision;
        if (now.view.bare || [...now.view.hands.values()].some((h) => !h.ev.every(Number.isFinite)) || !now.acts.length || !Number.isFinite(M.grade(now, 0).loss ?? 0)) throw new Error(`no values at ${hand.state.steps.join(".")}`);
        if (now.view.charts !== charts) throw new Error("the wrong tree");
        way.push({ s: now.street, k: hand.state.steps.join("."), f: now.freq.map((v) => +v.toFixed(3)), e: now.ev.map((v) => +v.toFixed(2)), live: !!now.view.solvedAs || now.street > d.street });
        const order = now.freq.map((v, i) => [now.acts[i].t === "f" ? -1 : v, i]).sort((a, b) => b[0] - a[0]);
        const s = await hand.act(order[0][1]);
        if (!s.decision && !s.over) throw new Error("nothing came");
      }
      way.push({ over: hand.state.over });
      if (!hand.state.over) throw new Error("the hand did not end");
    } catch (e) { way.push({ failed: e.message }); } finally { hand?.stop(); tree.cache.clear(); tree.given = tree.beside = undefined; }
    ways.push(way);
  }
  const [a, b] = ways;
  sum.hands++;
  sum.later += Math.max(0, b.filter((w) => w.k && w.s === b[0].s).length - 1);
  sum.rivers += b.filter((w) => w.s > b[0].s).length ? 1 : 0;
  sum.over += +!!b.at(-1).over;
  const line = (l) => JSON.stringify(l.filter((w) => !(w.live)).map(({ live, ...w }) => w));
  const road = (l) => l.map((w) => w.k || w.over || w.failed).join(" > ");
  // A river solved by the clock comes out a little otherwise each time; everything stored has to be the same.
  if (b.some((w) => w.failed) || a.some((w) => w.failed) || line(a.filter((w) => w.k)) !== line(b.filter((w) => w.k))) { sum.other++; console.log(x.f, x.steps.join("."), C.COMBOS[x.c].map(C.name).join(""), "\n  full ", road(a), "\n  short", road(b)); }
  else if (road(a) !== road(b)) sum.other_play++;
}
console.log(JSON.stringify(sum));
await stop();
process.exit(sum.other ? 1 : 0);
