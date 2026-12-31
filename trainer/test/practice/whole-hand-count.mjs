// How whole hands come and how players do in them who always do the same.   node test/practice/whole-hand-count.mjs [hands] [solver|check|call|fold|raise|tight|stay|push|random] [hard] [slow]
import { load, stop } from "../tutor/app.mjs";
const [N, who = "solver", hard] = [+process.argv[2] || 40, process.argv[3], process.argv[4] === "hard"];
const slow = process.argv[5] === "slow"; // somebody who thinks for a while: then the app looks for a harder next card
const L = await load("lean.js");
const Z = await load("size-mark.js");
const kept = [];
const [W, M, D, S] = [await load("whole-hand.js"), await load("model.js"), await load("drills.js"), await load("bb-exact.js")];
await D.flopsIn; await S.loadBB();
const has = (d, t) => d.acts.findIndex((a) => a.t === t);
const PLAY = {
  solver: (d) => { let u = Math.random(); const i = d.freq.findIndex((x) => (u -= x) < 0); return i < 0 ? 0 : i; },
  best: (d) => M.mainOf(d),
  check: (d) => (has(d, "x") >= 0 ? has(d, "x") : has(d, "f")), // never puts money in
  fold: (d) => (has(d, "f") >= 0 ? has(d, "f") : has(d, "x")),
  call: (d) => (has(d, "c") >= 0 ? has(d, "c") : has(d, "x") >= 0 ? has(d, "x") : d.acts.findIndex((a) => M.isAggro(a))),
  raise: (d) => { const i = d.acts.findIndex((a) => M.isAggro(a) && !a.allin); return i >= 0 ? i : Math.max(has(d, "c"), 0); },
  // Opens and defends as the solver does, then never puts in another chip.
  tight: (d) => (d.street ? PLAY.check(d) : PLAY.best(d)),
  // The same before the flop, and after it always the call, or always the bet or raise.
  stay: (d) => (d.street ? PLAY.call(d) : PLAY.best(d)),
  push: (d) => (d.street ? PLAY.raise(d) : PLAY.best(d)),
  random: (d) => Math.floor(Math.random() * d.acts.length),
};
const n = { ends: {}, seat: {}, streets: {}, per: [0, 0, 0, 0], ok: [0, 0, 0, 0], score: [0, 0, 0, 0], hands: 0, clean: 0, judged: 0, hard: 0, picked: 0, app: [0, 0, 0, 0], twice: 0, went: 0, first: [0, 0] };
const HABITS = ["push", "stay", "tight"];
const all = [], had = [], per = [], pots = [], waits = [];
for (let h = 0; h < N; h++) {
  const x = await W.dealWhole({ flops: had, hard });
  const mine = [];
  let against = 0; // decisions where the solver is sure that one of the three simple players is wrong
  let s = x.state;
  while (s.decision) {
    const d = s.decision;
    const i = PLAY[who](d);
    const g = M.grade(d, i);
    const counts = M.counts(g) && !d.rough && !d.proxy;
    if (d.street && !d.rough && !d.proxy) kept.push({ ...M.attempt(d, i, {}), t: kept.length });
    n.per[d.street]++;
    if (!d.rough && !d.proxy && HABITS.some((q) => ((y) => M.counts(y) && y.score < 100)(M.grade(d, PLAY[q](d))))) against++;
    // The first check of the big blind on the flop, which is nearly always free of any question.
    if (counts && d.street === 1 && d.hero.seat === 1 && !(d.toCall > 0)) n.first[0]++, (n.first[1] += g.score);
    if (d.picked) n.picked++;
    if (d.look?.hard) n.hard++;
    if (counts) n.ok[d.street]++, (n.score[d.street] += g.score), (n.app[d.street] += Z.gradeAnswer(d, i, {}).score), mine.push([g.score, g.loss || 0]), all.push(g.score);
    if (d.board.length === 3 && had.at(-1) !== x.entry.board) had.push(x.entry.board);
    const t = performance.now();
    x.think();
    s = await x.act(i, undefined, { reading: slow });
    if (s.went) n.went++;
    waits.push([d.street, performance.now() - t]);
  }
  if (against > 1) n.twice++;
  const end = s.over === "off" ? `off:${s.why}` : s.over === "pre" ? (s.won ? "pre:won" : "pre:fold") : s.over;
  n.ends[end] = (n.ends[end] || 0) + 1;
  if (s.pot) pots.push(s.pot);
  if (mine.length) { n.judged++; per.push(Math.min(...mine.map((y) => y[0]))); n.clean += mine.every((y) => y[0] === 100); }
  x.stop();
}
const mean = (l) => (l.length ? +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(1) : null);
pots.sort((a, b) => a - b);
const lean = L.leanIn(kept);
console.log(who, lean ? L.leanSay(lean).head : "no lean shown", { ...n, app: n.app.map((x, i) => (n.ok[i] ? Math.round(x / n.ok[i]) : null)), score: n.score.map((x, i) => (n.ok[i] ? Math.round(x / n.ok[i]) : null)), "flop without the first check": n.ok[1] > n.first[0] ? Math.round((n.score[1] - n.first[1]) / (n.ok[1] - n.first[0])) : null, decisions: all.length, mean: mean(all), "right hands %": Math.round((100 * n.clean) / n.judged), "worst answer per hand": mean(per), pots: [0.1, 0.5, 0.9, 1].map((q) => pots[Math.min(pots.length - 1, Math.floor(q * pots.length))]), wait: [0, 1, 2, 3].map((k) => mean(waits.filter((w) => w[0] === k).map((w) => w[1] / 1000))) });
stop();
process.exit();
