// A look back at a run of practice or at imported hands: the three decisions that cost the most, the pattern behind
// them and a drill for it. The app finds and shows them; Claude, asked by the player's tap, talks them through.
//
//   costliest(list)            pure: answers (as stored, model.js attempt) ranked by what they cost
//   openReview(list, {title})  a chat with the hands in it
//   reviewImported({say, stop}) judges the imported hands first, then opens the same chat
import { dealsAgain } from "./guessed-answers.js";
import { h, sum } from "./util.js";
import * as store from "./store.js";
import { GRADES, attempt, counts, readAct } from "./model.js";
import { flatten } from "./leaks.js";
import { sizeKept } from "./size-mark.js";
import { reasonFacts } from "./reasons.js";
import { againstChart, closeOpens, tooClose } from "./close-opens.js";
import { review as patternOf, FEW, nearWords } from "./coach-notes.js";
import { topicOfDrill, topicOfSpot } from "./tutor-topics.js";
import { lesson } from "./lessons.js";
import { Gone } from "./tutor-spot.js";
import { riversToday } from "./guessed-answers.js";
import { exactWords, sound, spotCard, spotSay, unpack } from "./tutor-spotcard.js";

const MOST = 3;
const wrong = (a) => GRADES[a.g] && GRADES[a.g].score < 100;

/* ---------- pure ---------- */

/**
 * The answers that cost the most, at most three. Known costs in bb come first, largest first; preflop answers whose
 * cost nobody knows only fill up, the rarest choices first. The same hand is listed once, and one that was too close to call wrong never.
 */
export function costliest(list, most = MOST) {
  const cost = (a) => (typeof a.l === "number" ? a.l : null);
  const seen = new Set();
  return list.filter((a) => wrong(a) && !tooClose(a, a.a) && !(cost(a) !== null && cost(a) < 0.005))
    .sort((a, b) => (cost(b) !== null) - (cost(a) !== null) || (cost(a) !== null ? cost(b) - cost(a) : GRADES[a.g].score - GRADES[b.g].score || (a.f[a.a] || 0) - (b.f[b.a] || 0)) || b.t - a.t)
    .filter((a) => !seen.has(a.k + a.c) && seen.add(a.k + a.c)).slice(0, most);
}
/** The habit behind the wrong answers, counted by the same rules as under a run: {text, fix, n, of, once} or null. */
export function habit(list) {
  const r = patternOf(list.map((a) => ({ i: a.a, g: { score: GRADES[a.g].score, loss: a.l }, d: { key: a.k, hero: { cards: a.c }, street: a.s, acts: a.acts.map(readAct), freq: a.f.map((x) => x / 100), toCall: a.acts.some((x) => x[0] === "f") ? 1 : 0, drill: a.d } })));
  return r.pattern && { ...r.pattern, once: r.once };
}
/** Everything the chat needs. `drills`: ids that can be played. */
export function lookBack(list, { drills = null } = {}) {
  const ok = list.filter((a) => GRADES[a.g] && counts(a.g));
  const worst = costliest(ok);
  const p = habit(ok);
  const known = ok.filter((a) => typeof a.l === "number");
  const can = (id) => id && (!drills || drills.has(id));
  const t = (p && topicOfDrill(p.drill)) || (worst[0] && topicOfSpot(worst[0]));
  return { n: ok.length, right: ok.filter((a) => !wrong(a)).length, near: ok.filter((a) => wrong(a) && tooClose(a, a.a)).length, why: reasonFacts(ok), lost: known.length ? sum(known.map((a) => a.l)) : null, worst, pattern: p, drill: can(p?.drill) ? p.drill : t?.drills.find(can) || null, lesson: t?.lesson || null, topic: t };
}

/** The app's own words, which stand without Claude. Up to four markers fit in one answer: three hands and the drill. */
export function reviewText(r, what = "run") {
  const near = r.near || 0;
  const bad = r.n - r.right - near;
  const open = againstChart(near);
  if (!r.n) return "Nothing here was graded, so there is nothing to judge.";
  if (!r.worst.length) return `No mistakes in ${r.n === 1 ? "the one decision" : `the ${r.n} decisions`} of this ${what}.${open}${r.n < FEW ? " That is too few to prove that you play this well." : ""}`;
  const s = [`${bad} of ${r.n} decisions in this ${what} ${bad === 1 ? "was" : "were"} wrong.${r.lost >= 0.005 ? ` All in all you gave up about ${r.lost.toFixed(2)} bb where the cost is known.` : ""}${open}`];
  const p = r.pattern;
  if (p && p.near !== p.n) s.push(p.once ? `${p.lost > 0.005 ? "The costliest" : "The worst"} kind of mistake was ${p.text}, but only once, which may be chance. ${p.fix}` : `${p.n > 3 ? "**The biggest problem:**" : "**What went wrong most, though a few hands prove no habit:**"} ${p.text}, in ${p.n} of ${p.of} such spots.${nearWords(p)} ${p.fix}`);
  const n = r.worst.length;
  s.push(n === 1 ? "This is the one that cost the most:" : `These ${n === 2 ? "two" : "three"} cost the most${r.worst.some((a) => typeof a.l !== "number") ? " (for preflop hands only how often the solver does it is known, not the price)" : ""}:`);
  r.worst.forEach((_, i) => s.push(`[[moment n="${i + 1}"]]`));
  if (r.drill) s.push(`[[drill id="${r.drill}"]]`);
  return s.join("\n\n");
}
export function reviewFacts(r, what = "run") {
  return [
    `The player looks back at ${what === "run" ? "a practice run" : "hands they played and imported"}: ${r.n} graded decisions, ${r.right} like the solver${r.near ? `, ${r.near} against the chart but too close to call wrong` : ""}${r.lost >= 0.005 ? `, ${r.lost.toFixed(2)} bb given up in total where the cost is known` : ""}.`,
    ...r.worst.map((a, i) => `Decision ${i + 1}: ${spotSay(unpack(a), a.a)}.${typeof a.l === "number" ? "" : " Its cost in bb is not known, only how often the solver does it."}`),
    r.pattern ? `The habit the app counted: ${r.pattern.text}, ${r.pattern.n} of ${r.pattern.of} spots.${nearWords(r.pattern)}${r.pattern.once ? " That is one hand, so it may be chance." : ""} General advice for it: ${r.pattern.fix}` : "The app found no repeated habit.",
    ...(r.why || []),
    "Solver answers after the flop hold for two players and a few bet sizes. Preflop frequencies come from a chart and not from values: they say how often a play is made, not what it earns.",
  ];
}

/* ---------- the last run ---------- */

export function lastRun() {
  const s = store.all("sessions").filter((x) => Array.isArray(x.hands) && x.hands.length >= 5 && !["quiz", "play"].includes(x.mode)).sort((a, b) => (b.start || 0) - (a.start || 0))[0];
  if (!s) return null;
  const list = flatten([s]);
  const n = costliest(list).length;
  return n ? { list, title: "Your last practice run", words: `${list.length} hands, ${list.filter((a) => !wrong(a)).length} right. Talk through ${n === 1 ? "the one that mattered" : `the ${n} that mattered most`}` } : null;
}

/* ---------- the chat ---------- */

export async function openReview(list, { title = "A look back", what = "run", talk = true } = {}) {
  const [{ Chat, open, remember }, dr] = await Promise.all([import("./tutor.js"), import("./drills.js").catch(() => null), closeOpens(), riversToday(list)]);
  const r = lookBack(list, { drills: dr?.DRILLS && new Set(dr.DRILLS.filter((d) => d.available !== false).map((d) => d.id)) });
  const c = new Chat({ kind: "topic", title, facts: reviewFacts(r, what) });
  const shown = Object.fromEntries(r.worst.map((a, i) => [`moment n="${i + 1}"`, { q: JSON.parse(JSON.stringify(unpack(a))), a: a.a, say: `Decision ${i + 1} of the look back, as listed in the facts.` }]));
  c.turns.push({ role: "assistant", text: reviewText(r, what === "run" ? "run" : "set of hands"), shown });
  c.chips = () => [r.worst.length && "Which one should I fix first?", "Is there one idea behind these?", r.topic && `Quiz me on ${r.topic.name}`].filter(Boolean);
  remember(c);
  c.save();
  open(c);
  if (!talk || !r.worst.length) return c;
  const { aiReady } = await import("./ai.js");
  if ((await aiReady()).ok && !c.live && c.turns.length === 1) c.send("Talk me through these.", {
    effort: "high", lookups: false,
    note: "[From the app: the player sees the decisions with the solver's answers and costs, the habit and a drill link above. In 100 to 140 words: start with the biggest problem: what the decisions have in common, or that they have nothing in common; then take the costliest one, call it the mistake it is and give the reason the solver's action is better, using only the facts, with \"probably\" for a reason the facts do not show; end with one question the player can ask themselves at the table. No praise and no cushion. Decisions under 20 prove no habit: say so in one clause. No list of all the hands again, no headings, no markers.]",
  });
  return c;
}

/** One decision of a look back. What it shows is kept with the chat. */
export async function momentCard(a, ctx, env) {
  const m = env.memo();
  if (!sound(m?.q) || !m.q.acts[m.a]) throw new Gone("This hand is no longer stored.");
  const { q } = m;
  const { studyOf } = await import("./tutor-plan.js");
  const { libraryIndex } = await import("./tree.js");
  const flops = await libraryIndex().catch(() => []);
  const there = String(q.k).startsWith("pf|") || flops.some((x) => x.id === String(q.k).split("|")[0]);
  const go = there && studyOf(q, flops);
  const again = there && dealsAgain({ ...q, f: q.fr }) && { k: q.k, d: q.d, s: q.s, c: q.c, b: q.b, p: q.p, a: q.fr.indexOf(Math.max(...q.fr)), acts: q.acts, n: q.n };
  return {
    say: m.say || `${spotSay(q, m.a)}.`,
    el: spotCard(q, {
      kind: "moment", chosen: m.a, more: h("p.tm-exact", exactWords(q)),
      foot: (go || again) && h("div.tm-foot", go && h("button.btn.small", { type: "button", onclick: () => env.go("study", go) }, "Open in Study"), again && h("button.btn.small", { type: "button", onclick: () => env.go("practice", { spot: again }) }, "Play it again")),
    }),
  };
}

/* ---------- imported hands ---------- */

const PLAYS = 3; // pots solved after the flop; each takes a while
/**
 * Every imported hand before the flop, and the biggest two-player pots after it. say(words) reports progress, stopped()
 * ends the work. Gives {list, played, skipped}. Estimates for three or more players are never graded, so they stay out.
 */
export async function judgeImported(hands, { say = () => {}, stopped = () => false, solve } = {}) {
  const [{ judgeFairly, headsUp }, { preflop, sizeDoubt }] = await Promise.all([import("./hhparse.js"), import("./engine.js")]);
  const list = [];
  let skipped = 0;
  const take = (d, i, x, extra) => list.push({ ...attempt(d, i, extra), t: (x.when || 0) + list.length });
  for (const [n, x] of hands.entries()) {
    if (stopped()) return { list, skipped };
    if (n % 10 === 0) say(`Checking hand ${n + 1} of ${hands.length} before the flop`);
    for (const [i, a] of x.acts.entries()) {
      if (a.p !== x.hero || a.s !== 0) continue;
      const v = await judgeFairly(x, i, preflop, sizeDoubt).catch(() => null);
      if (v?.grade) take(v.decision, v.chosen, x, { src: "chart" });
      else skipped++;
    }
  }
  const pot = (x) => Math.max(0, ...x.acts.map((a) => a.to || 0)) + Math.abs(x.net || 0); // a stand-in for size: the largest bet and what changed hands
  const big = hands.filter((x) => x.board?.length >= 3 && x.acts.some((a) => a.p === x.hero && a.s > 0) && safe(() => headsUp(x))).sort((a, b) => pot(b) - pot(a)).slice(0, PLAYS);
  const { fromHistory } = await import("./hand.js");
  const { HandSolve, unsure } = await import("./hand-solve.js");
  const Solve = solve || HandSolve;
  for (const [n, x] of big.entries()) {
    if (stopped()) break;
    const f = fromHistory(x);
    if (f.error) { skipped++; continue; }
    const s = new Solve(f.hand, () => (stopped() ? s.stop() : say(`Solving big pot ${n + 1} of ${big.length} after the flop`)));
    say(`Solving big pot ${n + 1} of ${big.length} after the flop`);
    await s.run();
    for (const y of s.spots) if (y.street && y.state === "done" && y.g && !unsure(y)) take(y.d, y.chosen, x, { src: y.from === "library" ? "library" : "live", x: y.exploit ?? null, ...(y.from === "own" && { bh: 1 }) });
    else if (y.street) skipped++;
  }
  return { list, skipped };
}
const safe = (f) => { try { return f(); } catch { return null; } };

/** The button on the page of imported hands. */
export function importedButton(hands) {
  const line = h("p.soft", { role: "status" });
  let run = null;
  const b = h("button.btn", {
    type: "button",
    async onclick() {
      if (run) return void (run.off = true);
      const me = (run = { off: false });
      b.textContent = "Stop";
      const gone = () => me.off || !b.isConnected;
      try {
        const { list, skipped } = await judgeImported(hands, { say: (t) => (line.textContent = t), stopped: gone });
        if (!gone() && list.length) {
          line.textContent = skipped ? `${skipped} ${skipped === 1 ? "decision" : "decisions"} could not be graded and ${skipped === 1 ? "is" : "are"} left out.` : "";
          await openReview(list, { title: "Your imported hands", what: "import" });
        } else line.textContent = gone() ? "Stopped." : "None of these decisions could be graded.";
      } catch (e) {
        console.warn("review", e);
        line.textContent = "The hands could not be judged.";
      }
      run = null;
      b.textContent = "Talk through the costliest";
    },
  }, "Talk through the costliest");
  return h("div.stackv.tm-import", h("div.wrap", b), line);
}
/** The decisions of a run as practice.js holds them, [{d, i, g}], as stored answers. Stand-ins and rough ones stay out. */
export const fromRun = (all) => flatten([{ hands: all.filter((e) => !e.d.rough && !e.d.proxy).map((e) => ({ ...attempt(e.d, e.i, e.g ? sizeKept(e.d, e.i, e.g) : {}), ...(e.a?.why && { why: e.a.why }), h: e.d.history?.filter((x) => !/ folds$/.test(x)).slice(-14), src: e.d.view?.source || (e.d.street ? "" : "chart"), x: e.d.view?.exploit ?? null })) }]);
