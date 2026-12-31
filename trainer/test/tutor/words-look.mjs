// What a player reads under an answer in the default Practice, next to the facts, before and after the flop:
//   nice -n 15 node trainer/test/tutor/words-look.mjs [how many] [seed]
// The drills are dealt in turn, a third of them before the flop. Two answers in three are wrong ones, and among those the play that many other hands
// make here comes up most, for that is the mistake people make. Each spot is explained for that one answer only, so that the choice of words among several
// (told.js) is what a player would get in a run. JSONL=file keeps everything. Every sentence for every answer is held against the solution or the
// charts too (claims.mjs, pre-claims.mjs); CHECK=0 leaves that out. AGAIN=1 solves turns that came ready once more, so that what is said of their gain can be checked. ONLY=19,177 deals just those of a run.
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { cards: C, drills: D, load, model: M, stop } = await import("./app.mjs");
const { nested } = await import("../core/shim.mjs");
nested.cores = 2;
const { why } = await load("why.js");
const { headingOf } = await load("honest.js");
const { atOnce } = await load("drills.js");
const { SURE } = await load("trust.js");
const low = await load("low-stakes.js");
const { seeded } = await import("./reasons.mjs");
const post = process.env.CHECK !== "0" && (await import("./claims.mjs"));
const pre = process.env.CHECK !== "0" && (await import("./pre-claims.mjs"));
const [n = "150", seed = "1"] = process.argv.slice(2);
await D.flopsIn;
const all = D.DRILLS.filter((d) => SURE.has(d.id));
// DRILLS=river-catch,turn-again deals only those, the ones that are not in Endless too, in turn.
const asked = process.env.DRILLS?.split(",").map((id) => [...D.DRILLS, ...D.lateDrills()].find((x) => x.id === id) || (console.log(`no drill ${id}`), process.exit(1)));
const [before, after] = [all.filter((d) => !d.street), all.filter((d) => d.street)];
const p = (x) => (x === null || x === undefined ? "-" : Math.round(x * 100));
export function kinds(l, board, most = 5) {
  const by = new Map();
  let t = 0;
  for (const [c, w] of l) {
    const r = C.read(C.COMBOS[c], board);
    const dr = r.draws.find((x) => x.k !== "backdoor")?.k;
    const k = r.cat + (dr ? "+" + dr : "");
    by.set(k, (by.get(k) || 0) + w);
    t += w;
  }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, most).map(([k, w]) => `${k} ${p(w / t)}`).join(", ");
}
const out = process.env.JSONL && fs.createWriteStream(process.env.JSONL);
let [wrong, said] = [0, 0];
const parts = [0, 0, 0];
const only = process.env.ONLY?.split(",").map(Number);
for (let k = 0; k < +n; k++) {
  if (only && !only.includes(k)) continue;
  seeded(+seed * 1000003 + k * 7919);
  const drill = asked ? asked[k % asked.length] : k % 3 === 2 ? before[Math.floor(k / 3) % before.length] : after[(k - Math.floor(k / 3)) % after.length];
  let d;
  try { d = await drill.make({ wide: false }); } catch (e) { console.log(`#${k} ${drill.id} not dealt: ${e.message}`); continue; }
  await D.rangeEquity(d);
  await low.meetLow(d);
  const m = d.meet;
  const top = M.mainOf(d);
  const bad = d.acts.map((_, i) => i).filter((i) => ((g) => M.counts(g) && g.score < 100)(M.grade(d, i)));
  const w8 = (i) => (d.view?.mix?.[i] ?? 0.3) + 0.08;
  let i = top;
  if (Math.random() < 0.67 && bad.length) { let r = Math.random() * bad.reduce((s, j) => s + w8(j), 0); i = bad.find((j) => (r -= w8(j)) <= 0) ?? bad.at(-1); }
  const g = M.grade(d, i);
  const w = why(d, i);
  const x = low.lowStakes(d, i);
  const name = (j) => M.actLabel(d.acts[j], { pot: d.street ? d.pot : undefined });
  const facts = [
    d.acts.map((a, j) => `${name(j)} ${p(d.freq[j])}%${d.ev ? ` ev ${d.ev[j].toFixed(2)}` : ""}${d.view?.mix ? ` (range ${p(d.view.mix[j])}%)` : ""}`).join(" | "),
    m && d.street && `beats ${p(m.beats)} eq ${p(m.equity)}${m.need ? ` need ${p(m.need)} kept ${p(m.kept)}` : ""}${m.check ? ` | after check foe bets ${p(m.check.bets)} beats ${p(m.check.beats)}` : ""} | last ${m.last} | foe: ${kinds(m.theirs, d.board, 7)}`,
    ...(d.street ? m?.bets || [] : []).filter(Boolean).map((b) => `  ${name(b.i)}: folds ${p(b.fold)} need ${p(b.need)} raise ${p(b.raise)} | stay beaten ${p(b.beats)} eq ${p(b.eq)} eqR ${p(b.eqRaise)} | folds better ${p(b.better)} foldEq ${p(b.foldEq)} worseFold ${p(b.worseFold)} aim ${b.aim} | stay: ${kinds(b.stay, d.board, 4)}`),
    m?.pre && `eq ${p(m.equity)} need ${p(m.need)}${m.raise ? ` | raise folds ${p(m.raise.fold)} need ${p(m.raise.need)} eq called ${p(m.raise.eq)}` : ""}`,
  ].filter(Boolean);
  const row = { k, id: drill.id, street: d.street, cards: C.prettyAll(d.hero.cards), board: C.prettyAll(d.board), made: d.street ? C.read(d.hero.cards, d.board).label : "", pot: d.pot, call: d.toCall, title: d.title, history: d.history.filter((h) => !/ folds$/.test(h)).join("; "),
    answer: name(i), best: name(top), score: g.score, head: headingOf(d, i, g), code: w.plain?.code, text: w.plain?.text, tip: w.plain?.tip, low: x?.text, lowRule: x?.rule, num: w.lines, facts };
  out?.write(JSON.stringify(row) + "\n");
  console.log(`\n#${k} ${row.id} | ${row.cards}${d.street ? ` on ${row.board} (${row.made})` : ` ${row.title}`} pot ${d.pot.toFixed(1)} call ${d.toCall.toFixed(1)}\n ${row.history}${process.env.FACTS === "0" ? "" : "\n F " + facts.join("\n F ")}\n YOU ${row.answer} [${row.head}] (solver ${row.best}) {${row.code}}\n >> ${row.text ?? "NONE: " + row.num.join(" / ")}\n RULE ${row.tip}\n LOW ${row.low ?? "-"}`);
  if (!post) continue;
  if (process.env.AGAIN) d.again = true;
  const t = d.street ? m && (await post.truth(d)) : null;
  const l = t ? (await post.verdicts(d, t, false)).r : !d.street ? await pre.preTruth(d).then((y) => (y ? pre.preVerdicts(d, y) : [])).then((y) => y.r || y) : [];
  said += l.length;
  const untrue = l.filter((z) => z.ok === false);
  for (const z of l) if (/^parts: /.test(z.kind)) parts[z.ok === null ? 2 : z.ok === false ? 1 : 0]++;
  for (const y of untrue) wrong++, console.log(` FALSE ${y.kind}: ${y.text}`);
  if (untrue.length && d.street) console.log(` FACTS gap ${t.gap?.toFixed(4)} low ${t.low.toFixed(4)} noise ${t.noise.toFixed(4)} close ${d.view.close} exploit ${d.exploit} pot ${t.pot} limits ${d.limits} | ${d.acts.map((a, j) => { const q = M.grade(d, j); return `${name(j)} f${d.freq[j].toFixed(3)} ev${d.ev[j].toFixed(3)} ${q.grade}/${q.score}${q.tied ? " tied" : ""}${q.close ? " close" : ""}${q.ranges ? " ranges" : ""}: ${why(d, j).plain?.text.slice(0, 90)}`; }).join("\n   ")}`);
}
if (post) console.log(`\n${said} sentences, ${wrong} false or unknown; where the gain comes from: ${parts[0]} true, ${parts[1]} false, ${parts[2]} not checkable`);
out?.end();
await stop();
process.exit(0);
