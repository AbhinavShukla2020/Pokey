// What a player of the default Practice reads, in the ways he gets his hands: Endless, Today's session, Hard, 3-bet pots and hands played out.
//   nice -n 15 node trainer/test/tutor/read-look.mjs [how many] [seed]
// Each spot is answered twice: with the solver's play, and with the wrong one most hands like to make here. Printed for reading: the verdict, the reason, the rule
// and the low-stakes note, each once if both answers have the same. JSONL=file keeps everything (weak-words.mjs counts in it), WAYS=hard,hand deals only those.
// Two more ways are dealt only when asked for: 4bet (the drill on 4-bet pots) and whole3 (a hand played out whose way leads through a 3-bet, from before the flop).
// Rules are chosen as in one long run (told.js). The false sentences are another matter: words-look.mjs.
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { cards: C, drills: D, load, model: M, stop } = await import("./app.mjs");
const { nested } = await import("../core/shim.mjs");
nested.cores = 1;
const { why } = await load("why.js");
const { headingOf } = await load("honest.js");
const { SURE } = await load("trust.js");
const { plan: planDay } = await load("daily.js");
const { canHard } = await load("mix.js");
const low = await load("low-stakes.js");
const { gradeAnswer, playOnly } = await load("size-mark.js");
const { dealWhole } = await load("whole-hand.js");
const { nextSay } = await load("plain.js");
const { seeded } = await import("./reasons.mjs");
const [n = "100", seed = "1"] = process.argv.slice(2);
const ways = process.env.WAYS?.split(",") || ["endless", "today", "hard", "3bet", "hand"];
await D.flopsIn;
await (await load("bb-exact.js")).loadBB();
await (await load("agree.js")).agreeIn();
const out = process.env.JSONL && fs.createWriteStream(process.env.JSONL);
const list = D.DRILLS.filter((d) => SURE.has(d.id));
const pr = D.profile([], { leaks: [] });
const recent = [];
const avoid = [];
const flops = [];
let plan = [];
let k = 0;
const p = (x) => Math.round(x * 100);

async function told(way, d) {
  await D.rangeEquity(d);
  await low.meetLow(d);
  avoid.push(d.sig);
  const top = M.mainOf(d);
  const bad = d.acts.map((_, i) => i).filter((i) => ((g) => M.counts(g) && g.score < 100)(M.grade(d, i)));
  const lure = bad.sort((a, b) => (d.view?.mix?.[b] ?? 0) - (d.view?.mix?.[a] ?? 0))[0];
  const name = (j) => M.actLabel(d.acts[j], { pot: d.street ? d.pot : undefined });
  const row = { k, way, id: d.drill || way, street: d.street, cards: C.prettyAll(d.hero.cards), board: C.prettyAll(d.board), made: d.street ? C.read(d.hero.cards, d.board).label : "", title: d.title, pot: d.pot, call: d.toCall,
    history: d.history.filter((h) => !/ folds$/.test(h)).join("; "), acts: d.acts.map((_, j) => `${name(j)} ${p(d.freq[j])}%${d.ev ? ` ${d.ev[j].toFixed(2)}` : ""}${d.view?.mix ? ` (all ${p(d.view.mix[j])})` : ""}`).join(" | "), said: [], beats: d.meet?.beats, next: d.street && !d.multi ? nextSay(d) : "", fact: d.street && !d.multi ? (({ equity, equity2, draw, need } = {}) => ({ equity, equity2, draw, need }))(low.factsOf(d) ?? undefined) : {} };
  for (const i of [top, lure]) {
    if (i === undefined) continue;
    const g = gradeAnswer(d, i); // as feedback() in practice.js asks
    const sized = g.size?.mark || (d.street > 0 && M.isAggro(d.acts[i]) && M.counts(g) && g.score === 100 ? "unsure" : "");
    const w = why(d, i, { simple: playOnly(d, i, g), ...(sized && { sized }) });
    const x = low.lowStakes(d, i, { simple: playOnly(d, i, g) });
    row.said.push({ answer: name(i), right: i === top, counts: M.counts(g), score: g.score, head: headingOf(d, i, g), code: w.plain?.code, text: w.plain?.text, tip: w.plain?.tip ?? w.tip, low: x?.text, lowRule: x?.rule, lines: w.plain ? undefined : w.lines });
  }
  out?.write(JSON.stringify(row) + "\n");
  const [a, b] = row.said;
  const say = (s, o) => `${s.right ? " RIGHT" : " WRONG"} ${s.answer} [${s.head}] {${s.code}}\n   ${s.text ?? "NONE: " + s.lines.join(" / ")}${s.tip === o?.tip ? "" : `\n   RULE ${s.tip}`}${s.low === o?.low ? "" : `\n   LOW ${s.low ?? "-"}`}`;
  console.log(`\n#${k} ${way}/${row.id} | ${row.cards}${d.street ? ` on ${row.board} (${row.made})` : ` ${row.title}`} pot ${d.pot.toFixed(1)}${d.toCall ? ` call ${d.toCall.toFixed(1)}` : ""} | ${row.history}\n   ${row.acts}\n${say(a)}${b ? "\n" + say(b, a) : ""}`);
  k++;
}

for (let j = 0; k < +n && j < 4 * n; j++) {
  const way = ways[j % ways.length];
  seeded(+seed * 1000003 + j * 7919 + (seeded.again || 0) * 104729);
  const opt = { avoid: new Set(avoid.slice(-200)), flops: flops.slice(-40) };
  try {
    if (way === "hand") {
      const hand = await D.fullHand({ flops: opt.flops });
      for (let s = hand.state; !s.over && k < +n;) {
        await told(way, s.decision);
        s = await hand.act(M.mainOf(s.decision));
      }
      hand.stop();
      continue;
    }
    if (way === "whole3") {
      // Played as the solver plays it; only hands that meet a 3-bet are told.
      const hand = await dealWhole({ flops: flops.slice(-40), avoid: new Set(avoid.slice(-200)) });
      const way3 = [];
      for (let s = hand.state; s.decision && (!s.decision.street || s.decision.view.agree);) { way3.push(s.decision); s = await hand.act(M.mainOf(s.decision)); }
      hand.stop();
      avoid.push(way3[0].sig);
      if (!way3.some((d) => d.view?.agree || (!d.street && (d.line || []).filter((t) => /^r/.test(t)).length > 1))) { j--; seeded.again = (seeded.again || 0) + 1; if (seeded.again < 4000) continue; break; }
      for (const d of way3) if (k < +n) await told(way, d);
      continue;
    }
    if (way === "today" && !plan.length) plan = planDay(pr, [], list, D.ALIKE, {}).todo.filter((x) => x.id);
    const x = way === "4bet" ? D.drill("4bet-pots") : way === "3bet" ? D.drill("3bet-pots") : way === "today" ? D.drill(plan.shift().id) : D.choose(pr, recent, way === "hard" ? list.filter(canHard) : list);
    if (!x || (x.street && way === "3bet" && !SURE.has(x.id))) continue;
    recent.push(x.id);
    const d = await x.make({ ...opt, ...D.tuned(pr, x), wide: false, ...(way === "hard" && { hard: true }) });
    d.drill = x.id;
    if (d.board.length) flops.push(C.names(d.board.slice(0, 3)));
    if (!d.acts || !d.freq) continue;
    await told(way, d);
  } catch (e) { console.log(`\n-- ${way} not dealt: ${e.message}`); }
}
out?.end();
await stop();
process.exit(0);
