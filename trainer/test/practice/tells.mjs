// Can a drill be answered without poker? What each drill deals, with its own code, and how far one answer for everything gets, or a rule that knows only what nobody has to think about.
//   nice node test/practice/tells.mjs deal OUT.jsonl SEED SECONDS [easy|hard] [drill,drill]      deals, for at most so long each
//   nice node test/practice/tells.mjs pool drill,drill                                            before the flop: how many sure hard hands and look-alikes there are, by the plays that are right
//   node test/practice/tells.mjs table FILES...                                                   the table, worst first
// Limits, fixed on 1 January 2027 before anything was counted, for Hard: no single answer right in more than 65% of the hands, no rule without poker in more than 70%. Ordinary practice is
// shown beside it, without a limit: there a hand may be easy.
// "Right" is what the player is told: the play has a grade, and it is 100. Two plays can both be right. A play is one of its kind, the size left out.
// Rules know: the seat (before the flop) or who acts last (after it), whether there is a bet and how big, the kind of the last card, and any of these together. A rule is made on one half of the
// hands and tried on the other, so luck does not make it look good.
import fs from "node:fs";
const [, , job, ...rest] = process.argv;
const LIMIT = { one: 65, rule: 70 };

if (job === "deal") {
  const [out, seed, secs, how = "easy", only] = rest;
  const { nested, rng } = await import("../core/shim.mjs");
  globalThis.pokeyAllSpots = false;
  Math.random = rng(+seed);
  nested.cores = 2;
  const { load } = await import("../tutor/app.mjs");
  const [D, M, X, B] = [await load("drills.js"), await load("model.js"), await load("mix.js"), await load("bb-exact.js")];
  await D.listsIn;
  await B.loadBB?.();
  const Q = await load("which-hand.js");
  const which = { id: "which-hand", ask: true, make: ({ avoid }) => Q.whichQuestion({ avoid: [...avoid].map((x) => String(x).split(" ")) }) };
  const all = [...new Set([...D.DRILLS, ...D.byName(), ...D.lateDrills()]), which];
  if (only === "list") { console.log(all.map((d) => `${d.id}${X.canHard(d) ? "" : "(no hard)"}`).join(" ")); process.exit(0); }
  const pr = D.profile([]);
  const lines = [];
  for (const d of all.filter((x) => (!only || only.split(",").includes(x.id)) && (how !== "hard" || (!x.ask && X.canHard(x))))) {
    const [avoid, flops, turns] = [[], [], new Set()];
    const t0 = Date.now();
    let [n, bad, why] = [0, 0, ""];
    while (Date.now() - t0 < +secs * 1000 && bad < 6 && n < 400) {
      try {
        const x = await d.make({ ...D.tuned(pr, d), pos: undefined, avoid: new Set(avoid.slice(how === "hard" ? 0 : -60)), flops: flops.slice(-8), turns, ...(how === "hard" && { hard: true }) });
        avoid.push(x.sig);
        if (x.flop) flops.push(x.flop);
        const q = x.kind === "question" ? x : null;
        if (q) lines.push({ d: d.id, how, q: true, right: q.options.map((_, i) => `option ${i + 1}`).filter((_, i) => i === q.right), kinds: q.options.map((_, i) => `option ${i + 1}`) });
        else {
          const g = M.byKind(x).map((k) => [k.kind, M.grade(x, k.i, { simple: true })]);
          const b = x.board;
          const [r, s] = [(c) => c >> 2, (c) => c & 3];
          const [last, before] = [b.at(-1), b.slice(0, -1)];
          const card = b.length < 3 ? "" : b.length === 3 ? (new Set(b.map(r)).size < 3 ? "paired" : new Set(b.map(s)).size === 1 ? "one suit" : new Set(b.map(s)).size === 2 ? "two suits" : "rainbow")
            : before.some((c) => r(c) === r(last)) ? "pairs" : before.filter((c) => s(c) === s(last)).length >= 2 ? "suit" : before.every((c) => r(c) < r(last)) ? "over" : "low";
          const z = x.toCall > 0 && x.street ? x.toCall / Math.max(0.01, x.pot - x.toCall) : 0;
          lines.push({ d: d.id, how, t: x.look?.twin ? 1 : 0, h: x.look?.hard ? 1 : 0, s: x.street, k: x.key, c: x.hero.cards, right: g.filter(([, y]) => M.counts(y) && y.score === 100).map(([k]) => k), wrong: g.filter(([, y]) => M.counts(y) && y.score < 100).map(([k]) => k), kinds: g.map(([k]) => k),
            best: M.kindOf(x.acts[M.mainOf(x)]), seat: x.street ? (x.view?.player === 1 ? "last" : "first") : `${x.seats[x.hero.seat].name}`, face: x.street ? (x.toCall > 0 ? (z < 0.4 ? "small" : z < 0.85 ? "middle" : "big") : "none") : `${Math.round(2 * Math.max(...x.seats.map((y) => y.bet))) / 2}`, card });
        }
        n++;
      } catch (e) { bad++; why = e.message; }
    }
    console.log(d.id, how, n, `${Math.round((Date.now() - t0) / 1000)} s`, bad ? `${bad} failed: ${why}` : "");
  }
  fs.appendFileSync(out, lines.map((l) => JSON.stringify(l) + "\n").join(""));
  process.exit(0);
}

if (job === "pool") {
  const { nested, rng } = await import("../core/shim.mjs");
  globalThis.pokeyAllSpots = false;
  Math.random = rng(1);
  nested.cores = 2;
  const { load } = await import("../tutor/app.mjs");
  const [D, B] = [await load("drills.js"), await load("bb-exact.js")];
  await D.listsIn;
  await B.loadBB?.();
  const book = await D.bookOfPre(6);
  const fits = (plan, line) => plan.length === line.length && plan.every((t, i) => (t === "R" ? line[i][0] === "r" : t === line[i]));
  for (const id of rest[0].split(",")) {
    const d = D.ALL_DRILLS?.find((x) => x.id === id) || D.byName().find((x) => x.id === id);
    const pages = book.filter((s) => d.lines.some((l) => l.hero === s.hero && fits(l.line, s.line)));
    for (const kind of ["hard", "twin"]) {
      const c = {};
      for (const s of pages) {
        const lures = new Set(s.hands.filter((l) => l?.hard).map((l) => l.look));
        s.hands.forEach((l, k) => {
          if (!l || !(kind === "hard" ? l.hard : l.plain && !l.hard && (lures.has(l.look) || s.turns[k]))) return;
          const r = Object.keys(l.marks).filter((x) => l.marks[x] === true).join("/");
          c[r] = (c[r] || 0) + 1;
        });
      }
      console.log(id, kind, `${pages.length} spots`, JSON.stringify(c));
    }
  }
  process.exit(0);
}

const all = rest.flatMap((f) => fs.readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)));
const pc = (x) => Math.round(100 * x);
const kinds = (l) => [...new Set(l.flatMap((x) => x.kinds))];
const share = (l, k) => l.filter((x) => x.right.includes(k)).length / (l.length || 1);
const best = (l) => kinds(l).map((k) => [k, share(l, k)]).sort((a, b) => b[1] - a[1])[0] || ["", 0];
const FEATURES = ["seat", "face", "card"];
const SETS = [...Array(8).keys()].map((m) => FEATURES.filter((_, i) => m & (1 << i)));
const cell = (x, set) => set.map((f) => x[f]).join(" ");
/** A rule from `from`: for every cell the answer that is right there most often. A cell with fewer than 5 hands gets the answer for all. */
const rule = (from, set) => {
  const by = Map.groupBy(from, (x) => cell(x, set));
  const usual = best(from)[0];
  return (x) => ((l) => (l?.length >= 5 ? best(l)[0] : usual))(by.get(cell(x, set)));
};
const hits = (l, f) => l.filter((x) => x.right.includes(f(x))).length / (l.length || 1);
function byRule(l) {
  const half = [l.filter((_, i) => i % 2), l.filter((_, i) => !(i % 2))];
  const res = half.map((a, i) => {
    // The set of features is chosen inside the half, too.
    const quarter = [a.filter((_, j) => j % 2), a.filter((_, j) => !(j % 2))];
    const set = SETS.map((s) => [s, hits(quarter[1], rule(quarter[0], s)) + hits(quarter[0], rule(quarter[1], s))]).sort((p, q) => q[1] - p[1] || p[0].length - q[0].length)[0][0];
    return [hits(half[1 - i], rule(a, set)), set];
  });
  return { share: (res[0][0] * half[1].length + res[1][0] * half[0].length) / l.length, sets: [...new Set(res.map((x) => x[1].join("+") || "nothing"))].join(" / ") };
}
const rows = [...Map.groupBy(all, (x) => `${x.d} ${x.how}`)].map(([id, l]) => {
  const [k, one] = best(l);
  const r = l[0].q ? { share: one, sets: "" } : byRule(l);
  const err = (p) => Math.round(196 * Math.sqrt((p * (1 - p)) / l.length));
  return { drill: id.split(" ")[0], how: l[0].how, hands: l.length, answer: k, "right %": pc(one), "+-": err(one), "rule %": pc(r.share), "rule +-": err(r.share), rule: r.sets, others: kinds(l).filter((x) => x !== k).map((x) => `${x} ${pc(share(l, x))}`).join(", "),
    over: l[0].how === "hard" ? [pc(one) > LIMIT.one && "answer", pc(r.share) > LIMIT.rule && "rule"].filter(Boolean).join(" ") : "", bad: Math.max(pc(one) - LIMIT.one, pc(r.share) - LIMIT.rule) };
}).sort((a, b) => (a.how < b.how ? 1 : a.how > b.how ? -1 : 0) || b.bad - a.bad);
for (const { bad, ...r } of rows) console.log(Object.values(r).join(" | "));
