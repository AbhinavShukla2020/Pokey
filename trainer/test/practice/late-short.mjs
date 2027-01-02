// Turns and rivers in the form of the hosted copy (askedStreet in js/late-ready.js: values only where a hand is asked) against the full ones of web/: the same grades and the same words.
//   nice -n 15 node trainer/test/practice/late-short.mjs [every nth decision, 1 = all] [part of how many] [which part] [OUT]     SHIPPED=1: with the switches as the page has them
// For every hand of the list at a decision, dealt once from each form: every grade, the marks of the simple players, every reason and tip, what changes at low stakes, the hint, the question beside it, what would change
// the answer. Then the same wherever the same player comes to act again on that street, and in other suits. Where a turn is left for the river, the river that follows is solved once behind each form, for some of them.
// One JSON a line for a decision in OUT; what differs is printed. late-short.test.mjs runs a few.
import fs from "node:fs";
if (!process.env.SHIPPED) globalThis.pokeyLate = globalThis.pokeyOpeners = "on";
globalThis.pokeyAllSpots = true;
const { load, stop } = await import("../tutor/app.mjs");
const [D, M, C, R, F, W, L, H, T, B] = await Promise.all(["drills", "model", "cards", "late-ready", "flop-pool", "why", "low-stakes", "habits", "trust", "because"].map((f) => load(`${f}.js`)));
const { askedText, usesOf } = await import("../../pack.mjs");
await D.flopsIn;
await D.listsIn;
const J = JSON.stringify;
const data = (f) => JSON.parse(fs.readFileSync(new URL(`../../web/data/late/${f}.json`, import.meta.url), "utf8"));
const list = R.openList(data("index"));
const by = new Map(D.flops().map((e) => [e.id, e]));
let files = new Map();
const web = (n) => {
  if (!files.has(n)) { if (files.size > 2) files = new Map(); files.set(n, { full: data(n) }); }
  return files.get(n);
};
const all = new Map();
const uses = usesOf(list, (n) => { if (!all.has(n)) all.set(n, data(n).map(({ k }) => ({ k }))); return all.get(n); });
const short = (n) => {
  const x = web(n);
  return (x.short ??= JSON.parse(askedText(x.full, R, x.full.map((_, i) => uses.get(`${n}.${i}`)))).streets);
};

/** Everything the page says about a decision. `like`: the memory of the first run, since of several equally good rules the one that was not read for longest is given. */
async function said(d, like) {
  const kept = [];
  const ask = async (f) => {
    const k = kept.length;
    d.told = { ...like?.[k].told };
    d.rests = { ...like?.[k].rests };
    const random = Math.random;
    Math.random = () => 0.37;
    try { return await f(); } catch (e) { return `failed: ${e.message}`; } finally { Math.random = random; kept[k] = { told: { ...d.told }, rests: { ...d.rests } }; }
  };
  await D.rangeEquity(d);
  await L.meetLow(d);
  const look = H.lookOf(d);
  const o = { grades: d.acts.flatMap((_, i) => [false, true].map((simple) => ((g) => [g.grade, g.score, !!g.close, M.counts(g)])(M.grade(d, i, { simple })))), look: [look.hard, look.plain, look.best, look.trivial, look.clear], why: [], low: [],
    aims: (d.meet || (await B.meet(d)))?.bets?.map((b) => b?.aim || null) ?? null };
  for (const i of d.acts.keys()) {
    o.why.push(await ask(() => { const w = W.why(d, i, {}); return [w.lines, w.tip, w.plain?.text, w.plain?.tip]; }));
    o.low.push(await ask(() => L.lowLines(d, i)));
  }
  Object.assign(o, { hint: await ask(() => W.hint(d)), quiz: await ask(() => W.quiz(d)), flips: await ask(() => D.flips(d)), mix: d.view.mix });
  return { o: JSON.parse(J(o)), kept };
}
// Every street that is solved here and not read: counted, so that nothing passes because both forms were left aside.
let solves = 0;
const { Tree } = await load("tree.js");
const own = Tree.prototype.solveNow;
Tree.prototype.solveNow = async function (...a) { const v = await own.apply(this, a); solves += !!v.solvedAs; return v; };
const differs = (a, b) => Object.keys(a).filter((k) => k !== "solved" && J(a[k]) !== J(b[k]));

export async function compare(nth = 1, parts = 1, part = 0, out, { rivers = 20, print = console.log } = {}) {
  const at = new Map();
  for (const x of list) if (by.has(x.f)) { const k = J([x.f, x.p, x.steps, x.n, x.at]); if (!at.has(k)) at.set(k, []); at.get(k).push(x); }
  const places = [...at.values()].filter((_, i) => i % nth === 0).filter((_, i) => i % parts === part).sort((a, b) => a[0].n - b[0].n);
  const sum = { decisions: 0, hands: 0, plays: 0, later: 0, turned: 0, rivers: 0, other: 0, solves: 0 };
  for (const xs of places) {
    const x = xs[0];
    const lib = by.get(x.f);
    const seat = M.seatsOf(lib)[lib.seats[x.p]];
    const forms = [web(x.n).full, short(x.n)].map((l) => x.at.map((i) => R.readStreet(l[i])));
    const line = { f: x.f, k: x.steps.join("."), other: [] };
    const fail = (what, a, b) => { sum.other++; line.other.push(what); print(x.f, line.k, what, "\n  full ", J(a)?.slice(0, 700), "\n  short", J(b)?.slice(0, 700)); };
    /** One decision from both forms. `p`: in these suits, `entry` the flop in them. */
    const both = async (what, entry, steps, c, p = [0, 1, 2, 3]) => {
      const [res, like] = [[], []];
      for (const streets of forms) {
        const tree = await F.openBook(entry);
        tree.cache.clear();
        tree.given = tree.beside = undefined;
        R.give(tree, streets, p);
        const before = solves;
        try {
          const d = await D.replay({ k: `${entry.id}|${steps.join(".")}`, c: [...C.COMBOS[c]].reverse(), p: seat, d: x.ids[0] });
          const s = await said(d, like[0]);
          like.push(s.kept);
          res.push({ ...s.o, solved: solves - before, bare: !!d.view.bare });
        } finally { tree.cache.clear(); tree.given = tree.beside = undefined; }
      }
      const q = differs(...res);
      for (const k of q) fail(`${what}, ${k}`, res[0][k], res[1][k]);
      if (/^river/.test(what) ? res[1].solved !== 1 : res[0].solved || res[1].solved) fail(`${what}: streets solved here`, res[0].solved, res[1].solved);
      sum.solves += res[1].solved;
      return res[0];
    };
    for (const y of xs) { sum.hands++; sum.plays += (await both("hand", lib, x.steps, y.c)).grades.filter((g) => g[3]).length; }
    // Further on in the street, and where it ends.
    const root = forms[0].at(-1).steps.length;
    const rel = x.steps.slice(root).join(".");
    const nodes = new Map(forms[1].at(-1).nodes.map((n) => [n.s.join("."), n]));
    const me = nodes.get(rel).player;
    const later = [...nodes].filter(([s, n]) => s !== rel && (rel === "" || s.startsWith(`${rel}.`)) && n.player === me && n.hands.has(x.c));
    if (later.some(([, n]) => n.bare)) fail("later, no values", null, null);
    for (const [s] of later.slice(0, 2)) { sum.later++; await both(`later ${s}`, lib, [...x.steps.slice(0, root), ...s.split(".").map(Number)], x.c); }
    if (sum.decisions % 4 === 0) { // the flop is dealt in other suits
      const re = F.recolour(lib, () => 0.71);
      if (re.id !== lib.id) {
        const q = F.between(C.parse(lib.board), C.parse(re.board));
        const t = R.turned(q, x);
        sum.turned++;
        await both("other suits", re, t.steps, t.c, q);
      }
    }
    if (sum.rivers < rivers && x.at.length === 1 && sum.decisions % 3 === 0) { // the river after the turn is solved here, as in the page
      const n = nodes.get(rel);
      // A play this hand does make: behind any other the page puts the hand into a tree of its own.
      const i = n.acts.findIndex((a, j) => (a.t === "c" || (a.t === "x" && me === 1)) && n.hands.get(x.c).freq[j] > 0.2);
      if (i >= 0) {
        const dead = new Set([...C.parse(lib.board), ...x.steps.filter((s) => typeof s === "string").map((s) => C.parse(s)[0]), ...C.COMBOS[x.c]]);
        const card = [30, 9, 44, 17, 2, 51].find((c) => !dead.has(c));
        sum.rivers++;
        const r = await both(`river ${C.name(card)}`, lib, [...x.steps, i, C.name(card), ...(me === 1 ? [0] : [])], x.c);
        if (!r.solved) fail("the river was not solved", 1, 0);
      }
    }
    sum.decisions++;
    if (out) fs.appendFileSync(out, `${J(line)}\n`);
  }
  return sum;
}
export { stop };
if (process.argv[1]?.endsWith("late-short.mjs")) {
  const [n, parts, part, out] = process.argv.slice(2);
  console.log(J(await compare(+n || 1, +parts || 1, +part || 0, out)));
  await stop();
  process.exit(0);
}
