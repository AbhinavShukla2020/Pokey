// Prints what a player reads under an answer after the flop, next to the facts, to be read by a coach:
//   nice -n 15 node trainer/test/tutor/audit-look.mjs [how many] [seed]
// Spots come from the drills Practice offers by default (js/trust.js decides); every fifth is of a 3-bet pot, which only a player who asked for
// every kind of spot is dealt. About half of the answers are wrong ones. FACTS=0 leaves the figures out, JSONL=file keeps everything.
// Every sentence for every answer is also held against the solution (claims.mjs), and what is false or unknown is printed as FALSE.
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { cards: C, drills: D, load, model: M, stop } = await import("./app.mjs");
const { nested } = await import("../core/shim.mjs");
nested.cores = 2;
const { why } = await load("why.js");
const { headingOf } = await load("honest.js");
const low = await load("low-stakes.js");
const { seeded } = await import("./reasons.mjs");
const { truth, verdicts } = await import("./claims.mjs");
let wrong = 0;
const [n = "150", seed = "1"] = process.argv.slice(2);
await D.flopsIn;
const list = D.DRILLS.filter((d) => d.street).map((d) => d.id);
const three = ["flop", "turn", "river"].map((street) => D.customDrill({ name: "3bet-" + street, pot: ["3bet"], street }, undefined, { everything: true }));
const p = (x) => (x === null || x === undefined ? "-" : Math.round(x * 100));
/** What a list of hands is made of, the commonest kinds first. */
function kinds(l, board, most = 5) {
  const by = new Map();
  let all = 0;
  for (const [c, w] of l) {
    const r = C.read(C.COMBOS[c], board);
    const dr = r.draws.find((x) => x.k !== "backdoor")?.k;
    const k = r.cat + (dr ? "+" + dr : "");
    by.set(k, (by.get(k) || 0) + w);
    all += w;
  }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, most).map(([k, w]) => `${k} ${p(w / all)}`).join(", ");
}
const out = process.env.JSONL && fs.createWriteStream(process.env.JSONL);
for (let k = 0; k < +n; k++) {
  seeded(+seed * 1000003 + k * 7919);
  const drill = k % 5 === 4 ? three[Math.floor(k / 5) % 3] : D.drill(list[(k - Math.floor(k / 5)) % list.length]);
  let d;
  try { d = await drill.make({}); } catch (e) { console.log(`#${k} ${drill.id} not dealt: ${e.message}`); continue; }
  await D.rangeEquity(d);
  await low.meetLow(d);
  const top = M.mainOf(d);
  const bad = d.acts.map((_, i) => i).filter((i) => ((g) => M.counts(g) && g.score < 100)(M.grade(d, i)));
  const i = Math.random() < 0.5 && bad.length ? bad[Math.floor(Math.random() * bad.length)] : top;
  const g = M.grade(d, i);
  const w = why(d, i);
  const x = low.lowStakes(d, i);
  const m = d.meet;
  const name = (j) => M.actLabel(d.acts[j], { pot: d.pot });
  const facts = [
    d.acts.map((a, j) => `${name(j)} ${p(d.freq[j])}% ev ${d.ev[j].toFixed(2)} (range ${p(d.view.mix[j])}%)`).join(" | "),
    m && `beats ${p(m.beats)} eq ${p(m.equity)}${m.need ? ` need ${p(m.need)} kept ${p(m.kept)}` : ""}${m.check ? ` | after check foe bets ${p(m.check.bets)} beats ${p(m.check.beats)}` : ""} | last ${m.last} | foe: ${kinds(m.theirs, d.board, 7)}`,
    ...(m?.bets || []).filter(Boolean).map((b) => `  ${name(b.i)}: folds ${p(b.fold)} need ${p(b.need)} raise ${p(b.raise)} | stay beaten ${p(b.beats)} eq ${p(b.eq)} eqR ${p(b.eqRaise)} | folds better ${p(b.better)} foldEq ${p(b.foldEq)} worseFold ${p(b.worseFold)} aim ${b.aim} | stay: ${kinds(b.stay, d.board, 4)}`),
  ].filter(Boolean);
  const row = { k, id: drill.id || drill.name, key: d.key, seat: d.hero.seat, hole: C.names(d.hero.cards), title: d.title, cards: C.prettyAll(d.hero.cards), board: C.prettyAll(d.board), made: C.read(d.hero.cards, d.board).label, pot: d.pot, call: d.toCall, history: d.history.filter((h) => !/ folds$/.test(h)).join("; "),
    answer: name(i), best: name(top), head: headingOf(d, i, g), code: w.plain?.code, text: w.plain?.text, tip: w.plain?.tip, low: x?.text, lowRule: x?.rule, num: w.lines[w.lead ?? 0], facts,
    // For counting: the figures, and the words after every other answer.
    n: m && { street: d.street, group: C.read(d.hero.cards, d.board).group, beats: m.beats, equity: m.equity, need: m.need, last: m.last, callEv: m.callEv, stake: d.toCall > 0 ? M.price(d).win : d.pot, ev: d.ev, mix: [...d.view.mix], bets: m.bets.map((b) => b && { fold: b.fold, need: b.need, raise: b.raise, beats: b.beats, eq: b.eq, better: b.better, foldEq: b.foldEq, worseFold: b.worseFold, aim: b.aim }) },
    every: d.acts.map((_, j) => { const [v, l] = [why(d, j).plain, low.lowStakes(d, j)]; return { act: name(j), score: M.grade(d, j).score, text: v?.text, tip: v?.tip, code: v?.code, low: l?.text, rule: l?.rule }; }) };
  out?.write(JSON.stringify(row) + "\n");
  console.log(`\n#${k} ${row.id} | ${row.cards} on ${row.board} (${row.made}) pot ${d.pot.toFixed(1)} call ${d.toCall.toFixed(1)}\n ${row.history}${process.env.FACTS === "0" ? "" : "\n F " + facts.join("\n F ")}\n YOU ${row.answer} [${row.head}] (solver ${row.best}) {${row.code}}\n >> ${row.text ?? "NONE: " + row.num}\n RULE ${row.tip}\n LOW ${row.low ?? "-"}`);
  const t = m && (await truth(d));
  for (const y of t ? (await verdicts(d, t, false)).r.filter((z) => z.ok === false) : []) wrong++, console.log(` FALSE ${y.kind}: ${y.text}`);
}
console.log(`\n${wrong} sentences false or unknown`);
out?.end();
await stop();
process.exit(0);
