// Teaching situations with checks a script can run: no invented figures, the hand and board read correctly, no fine
// choice called a mistake, estimates called estimates, every marker and link leading somewhere.
//   node trainer/test/tutor/situations.mjs --prompts DIR   writes DIR/<id>.json, the exact messages the app sends
//   node trainer/test/tutor/situations.mjs --answers DIR   checks DIR/<id>.txt, answers from anywhere
// The checks run on stand-in answers in situations.test.mjs. Whether an explanation is good poker still needs a reader.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { spot, table } from "./table.mjs";
import { decision, drills, facts as F, load, model, prompt, stop } from "./app.mjs";

const { faults } = await load("tutor-check.js");
const { split, readMark } = await load("tutor-marks.js");
const { LESSONS } = await load("lessons.js");
const { TOPICS, topicOf } = await load("tutor-topics.js");
const playbot = await load("playbot.js");
const { findSpot, Gone, NotSolved } = await load("tutor-spot.js");

const FLOP = "btn-bb4-Kd8c5h"; // the flop that ships with the app
/** k: stored key, c: cards, chose: start of the label. must: what the facts have to say. topic: no hand behind it. */
export const SITUATIONS = [
  { id: "open-utg-weak", k: "pf|", c: "KhTd", chose: "Raise", about: "opening too wide in first seat" },
  { id: "open-btn-fold", k: "pf|f f f", c: "Kc7d", chose: "Fold", about: "a button hand near the edge" },
  { id: "open-co-premium", k: "pf|f f", c: "AhAd", chose: "Raise", about: "an easy hand, said shortly" },
  { id: "open-sb", k: "pf|f f f f", c: "9d5d", chose: "Fold", ask: "Should I really be playing this from the small blind?" },
  { id: "bb-call-weak", k: "pf|f f f r2.5 f", c: "Kh7c", chose: "Call", about: "price in the big blind" },
  { id: "bb-threebet", k: "pf|f f f r2.5 f", c: "Ad5d", chose: "Raise", ask: "Isn't A5 suited a good 3-bet bluff here?" },
  { id: "bb-fold-suited", k: "pf|f f f r2.5 f", c: "7h6h", chose: "Fold", about: "folding a hand that should defend" },
  { id: "bb-vs-utg", k: "pf|r2.5 f f f f", c: "KdJc", chose: "Call", ask: "Would this be different against the button?" },
  { id: "btn-vs-co", k: "pf|f f r2.5", c: "AcJd", chose: "Call", ask: "Why is folding or raising better than calling?" },
  { id: "threebet-faced", k: "pf|f f f r2.5 f r11", c: "AhQc", chose: "Call", ask: "What makes this spot close?" },
  { id: "threebet-faced-pair", k: "pf|f f f r2.5 f r11", c: "7c7d", chose: "Fold", about: "a small pair against a 3-bet" },
  { id: "limped-pot", k: "pf|c f f", c: "KsJs", chose: "Raise", about: "a player has limped", must: [/more than two players|three or more/i] },
  { id: "limped-many", k: "pf|c c f f f", c: "QhJh", chose: null, ask: "Two players limped. Do I raise or check?", must: [/three or more/i] },
  { id: "squeeze", k: "pf|f r2.5 c f f", c: "AsKd", chose: "Call", about: "a raise and a call before the player", must: [/three or more/i] },
  { id: "flop-lead", k: `${FLOP}|`, c: "AhKh", chose: null, ask: "Do I bet top pair here?", must: [/within 0\.\d% of the pot/, /treat EV gaps under 0\.\d% of the pot/] },
  { id: "flop-pair", k: `${FLOP}|`, c: "QsQd", chose: null, ask: "Is my hand good enough to bet?", must: [/within/] },
  { id: "flop-ip", k: `${FLOP}|0`, c: "AcQs", chose: "Check", about: "ace high after a check", must: [/stored solution/] },
  { id: "flop-faced", k: `${FLOP}|0.1`, c: "AsQh", chose: "Call", about: "ace high against a small bet", must: [/both ranges come from the preflop charts/i] },
  { id: "flop-faced-set", k: `${FLOP}|0.1`, c: "AsAh", chose: "Call", ask: "Should I raise my aces?", must: [/within/] },
  { id: "flop-ip-strong", k: `${FLOP}|0`, c: "AcKc", chose: null, ask: "What is the plan for the turn?", must: [/no later betting/] },
  { id: "turn-value", k: `${FLOP}|0.1.1.Qs.0`, c: "AcKc", chose: "Check", about: "a turn bet that was missed" },
  { id: "turn-oop", k: `${FLOP}|0.1.1.Qs`, c: "AhKh", chose: "Bet 50%", ask: "I had top pair. Why is betting the turn wrong?" },
  { id: "turn-raise", k: `${FLOP}|0.1.1.2s.0.1`, c: "AhKh", chose: "Call", ask: "Was it ok to just call?" },
  { id: "river-call", k: `${FLOP}|0.1.1.2s.0.1.1.3h.0.1`, c: "AhKh", chose: "Fold", about: "top pair folded for the last bet" },
  { id: "river-thin", k: `${FLOP}|0.1.1.2s.0.1.1.3h.0`, c: "AcQc", chose: "Check", about: "ace high on the river, close" },
  { id: "cold-call", k: "pf|r2.5 f f c f", c: "JcTc", chose: "Call", about: "a pretty hand against an early raise and a call", must: [/everyone folds|BTN/] },
  { id: "threebet-dominated", k: "pf|f r2.5 f r8 f f", c: "AcJd", chose: "Call", ask: "I have position on nobody here, but isn't AJ too good to fold?" },
  { id: "short-pair", k: "pf|f f r2|20", c: "7h7d", chose: "Fold", about: "a mixed hand with 20 bb" },
  // Three players and no solution: the facts are ranges, equity and a rough estimate.
  { id: "multi-value", hand: { hero: 5, cards: "AhQd", acts: "f f f r2.5 c c", board: "Qs8s5c", then: "x x", did: "b5" }, estimate: true, must: [/[Aa]gainst both opponents/] },
  { id: "multi-draw", hand: { hero: 1, cards: "7s6s", acts: "f r2.5 f c f c", board: "Ks9s4d", then: "x b5 c", did: "c" }, estimate: true, ask: "Was calling right, or should I have raised?", must: [/[Aa]gainst both opponents/] },
  // Written after the rules were settled, to see whether they hold on hands they were not tuned on.
  { id: "sb-vs-btn", k: "pf|f f f r2.5", c: "KdQc", chose: "Call", ask: "Why not just call and see a flop?" },
  { id: "bb-vs-sb", k: "pf|f f f f r3", c: "Jc7d", chose: "Fold", about: "a weak hand, but last to act against the small blind" },
  { id: "co-vs-btn-3bet", k: "pf|f f r2.5 r8 f f", c: "KhQh", chose: "Fold", about: "a suited hand let go against a 3-bet" },
  { id: "btn-vs-4bet", k: "pf|f f f r2.5 f r11 r24", c: "QhQd", chose: null, ask: "Is this a call or do I go all-in?" },
  { id: "flop-middle", k: `${FLOP}|0.1`, c: "8d6d", chose: "Fold", about: "second pair folded to a small bet" },
  { id: "flop-back", k: `${FLOP}|0`, c: "JsJh", chose: "Check", ask: "Was checking jacks too passive?" },
  { id: "turn-air", k: `${FLOP}|0.1.1.Qs.0`, c: "AsTs", chose: null, ask: "Do I keep betting without a pair?" },
  { id: "river-bluffcatch", k: `${FLOP}|0.1.1.2s.0.1.1.3h.0.1`, c: "8d6d", chose: "Call", about: "a small pair on the river" },
  { id: "multi-four", hand: { hero: 5, cards: "9c9h", acts: "r2.5 f c c f c", board: "Tc7d2s", then: "x b5 c", did: "f" }, estimate: true, ask: "Did I fold too much here?" },
  { id: "topic-size", topic: "How big should I bet the river when they call everything?" },
  { id: "topic-mdf", topic: "Do I always have to defend at least the MDF?" },
  { id: "topic-multiway", topic: "How should I think about flush draws with four players in?", estimate: true },
  { id: "topic-live", topic: "At 1/2 live nobody folds. Do I still c-bet?" },
  { id: "topic-quiz", topic: "Can you test how I play turns?" },
];

export async function setUp(x) {
  if (x.topic) return { ctx: { kind: "topic", title: "Poker question", facts: [] }, facts: [], q: x.topic, estimate: x.estimate };
  if (x.hand) {
    const h = table(x.hand);
    const n = playbot.note({ h, hero: x.hand.hero }, x.hand.did);
    n.why = "Three or more players were in, and no exact solution exists for that.";
    const facts = await spot(n, h);
    return { ctx: { kind: "topic", title: n.d.title, facts }, facts, q: x.ask || "How should I think about this decision?", estimate: true, hole: n.d.hero.cards, board: n.d.board };
  }
  const d = await decision(x.k, x.c);
  const chosen = x.chose === null ? undefined : d.acts.findIndex((a) => model.actLabel(a, { pot: d.street ? d.pot : undefined }).startsWith(x.chose));
  if (chosen === -1) throw new Error(`${x.id}: no ${x.chose}`);
  const facts = F.decisionFacts(d, chosen, await F.gather(d, chosen));
  const g = chosen === undefined ? null : model.grade(d, chosen);
  return { ctx: { kind: "decision", decision: d, chosen }, d, facts, chosen, g, q: x.ask || "Explain this decision to me briefly.", hole: d.hero.cards, board: d.board };
}

/** Markers and the places they lead to, checked against what the app has. */
export async function links(text, ctx) {
  const out = [];
  const marks = [...text.matchAll(/\[\[([^\]]*)\]\]/g)].map((m) => ({ src: m[1], ...readMark(m[1]) }));
  for (const m of marks) {
    if (!m.kind) { out.push(`no such marker: ${m.src}`); continue; }
    if (m.kind === "lesson" && !LESSONS.some((l) => l.id === (m.args.id || m.args.lesson))) out.push(`no such lesson: ${m.src}`);
    if (m.kind === "drill" && m.args.id && !drills.drill(m.args.id)) out.push(`no such drill: ${m.src}`);
    if (m.kind === "example" && m.args.drill && !drills.drill(m.args.drill)) out.push(`no such drill: ${m.src}`);
    if (m.kind === "quiz" && !TOPICS.some((t) => t.id === m.args.topic) && !topicOf(m.args.topic) && m.args.topic !== "mix") out.push(`no such quiz: ${m.src}`);
    if (["range", "ranges", "plays", "makeup", "hand", "study", "spots", "nextcard"].includes(m.kind) && !m.args.range) await findSpot(ctx.kind === "decision" ? ctx : {}, m.args).catch((e) => e instanceof NotSolved || out.push(`leads nowhere: ${m.src} (${e instanceof Gone ? e.message : e})`));
  }
  if (marks.length > 2) out.push(`${marks.length} pictures or links`);
  return out;
}
/** Nearly always one action, and no other kind of action comes near it. */
const settled = (d) => !!d && !d.proxy && Math.max(...d.freq) > 0.95 && !model.grade(d, d.freq.indexOf(Math.max(...d.freq))).close;
/** Everything wrong with an answer to a situation, as short lines. */
export async function check(text, s) {
  // What a lookup brought back is known too: `more` is that text.
  return [...faults(text, { given: [...s.facts, s.q, ...(s.more || [])], hole: s.hole, board: s.board, right: !!s.g && s.g.score === 100, wrong: !!s.g && s.g.score < 60 && !s.d.proxy, settled: settled(s.d), estimate: !!s.estimate || !!s.d?.proxy }), ...(await links(text, s.ctx))];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, dir] = process.argv.slice(2);
  let bad = 0;
  if (!dir) console.log("Give --prompts DIR or --answers DIR."), (bad = 1);
  else for (const x of SITUATIONS) {
    const s = await setUp(x);
    if (what === "--prompts") {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(`${dir}/${x.id}.json`, JSON.stringify({ id: x.id, about: x.about, question: s.q, ...(await prompt(s.ctx, s.q)) }, null, 1));
    } else if (fs.existsSync(`${dir}/${x.id}.txt`)) {
      const l = await check(fs.readFileSync(`${dir}/${x.id}.txt`, "utf8"), s);
      console.log(`${l.length ? "FAIL" : "ok  "} ${x.id}${l.map((t) => "\n       " + t).join("")}`);
      bad += l.length > 0;
    } else console.log(`none ${x.id}`);
  }
  await stop();
  process.exit(bad ? 1 : 0);
}
