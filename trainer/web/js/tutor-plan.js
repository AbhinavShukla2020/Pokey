// "This week": the one answer to "what should I work on", from the player's own answers. Home, Practice, Progress and Tutor all show this plan.
// Everything here is worked out by code; Claude may only put it in other words (tutor-plan-view.js). Pure: no page, no storage.
// One idea a week, the one that has cost most (costFirst in leaks.js), and three to five pieces of work on it, each ten to fifteen minutes.
// Lessons are no part of it. At the end stands whether it got better, or that there are too few hands to say (verdict).
//
//   plan: {topic, title, leak, leakTitle, why, cost: {per100, n, hard, open, before} (table-cost.js) | absent, made, base: {score, n} | null, ticked: {stepId: time}, note, words,
//          steps: [{id, kind: "study" | "drill" | "range" | "quiz" | "review", text, sub, goal, min: minutes, go: [screen, opts], ...}],
//          past: [{title, made, done, of, say, end}]}   `say` and `end`: how that week ended, from verdict()
import { sum } from "./util.js";
import { averaged, costsOf, flatten, rated } from "./leaks.js";
import { leanSay } from "./lean.js";
import { compareSets, finding, gainOf } from "./patterns.js";
import { dueFor, overcome, resultsOf } from "./retest.js";
import { topic, topicOfDrill, topicOfSpot } from "./tutor-topics.js";
import { combo, classOf, className, prettyAll } from "./cards.js";
import { STREETS, readPreKey } from "./model.js";
import { lateOwn } from "./trust.js";

export const WEEK = 7 * 864e5;
const HANDS = 20;
const ASKS = 10;
const LOOKS = 3;
const RANGES = 5;
/** Minutes a spot takes, as said everywhere else in Practice. */
const PACE = 0.6;
/** Common spots, for whoever has too few answers to choose by. */
const COMMON = ["opening", "bb-defence", "cbet", "facing-cbet"];
/** Ideas that "Play the whole range" trains, and the street it is played on. */
const WHOLE = { cbet: 1, "facing-cbet": 1, advantage: 1, sizing: 1, "turn-barrel": 2, "turn-defence": 2, "turn-cards": 2, "second-bet": 2 };
/**
 * Drills about one decision of an idea, for the second round. `act`: only when the finding is about doing that too much. Those that do not exist
 * or are held back are passed over, so a drill may stand here before it is built.
 */
const CLOSER = {
  "turn-barrel": [{ id: "turn-again" }], "turn-cards": [{ id: "turn-again" }], "river-call": [{ id: "river-catch" }], "river-price": [{ id: "river-catch" }],
  "river-bet": [{ id: "river-bluff", act: "raise" }, { id: "river-thin" }], "thin-river": [{ id: "river-thin" }], "river-bluffs": [{ id: "river-bluff" }],
  sizing: [{ id: "how-much" }], "late-sizes": [{ id: "how-much" }],
};

/** Their ids: such drills stand outside the list of drills, so whoever makes a plan has to say which can be played (`closers`). */
export const CLOSERS = [...new Set(Object.values(CLOSER).flat().map((x) => x.id))];

const cap = (t) => t[0].toUpperCase() + t.slice(1);
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const bbSay = (n) => `about ${n < 10 ? n.toFixed(1) : Math.round(n)} bb`;

/** Where Study opens a stored answer, or null when its flop is not stored. */
export function studyOf(a, flops = []) {
  const [id, ...rest] = String(a?.k || "").split("|");
  if (id === "pf" && readPreKey(a.k)?.stacks) return null; // Study knows only equal stacks
  if (id === "pf") return { mode: "preflop", ...readPreKey(a.k), ...(a.c?.length === 2 && { k: classOf(...a.c) }) };
  if (id === "mw") {
    const [pot, at = ""] = rest;
    return pot ? { mode: "multi", id: pot, at } : null;
  }
  if (!flops.some((x) => x.id === id)) return null;
  return { mode: "flops", id, steps: (rest[0] || "").split(".").filter(Boolean).map((s) => (/^\d+$/.test(s) ? +s : s)), ...(a.c?.length === 2 && { combo: combo(...a.c) }) };
}
/** Why a finding is the focus: what happens, how sure that is, and one thing to do about it. */
const saysOf = (l) => (l.sure === "early" ? `Worth watching, but not proven: ${l.title[0].toLowerCase()}${l.title.slice(1)}. ${l.detail.replace(/ That is an early sign.*$/, "")} Early signs often turn out to be chance, and this week's spots will show which it is.` : `${l.title}. ${l.detail}${l.fix ? ` ${l.fix}` : ""}`).replace(/\s+/g, " ");
/** Does an answer belong to an idea? The narrower ideas share their drills with a wide one, which topicOfSpot() names: theirs are the answers from those drills. */
const belongs = (id) => {
  const drills = topic(id)?.drills || [];
  const own = !drills.length || drills.some((d) => topicOfDrill(d)?.id === id);
  return (h) => topicOfSpot(h)?.id === id || (!own && drills.includes(h.d));
};
/** Does `a` cost more than `times` as much as `b`? In bb at the table where both have a price. */
const dearer = (a, b, times = 1) => (a.gave?.per100 && b.gave?.per100 ? a.gave.per100 > times * b.gave.per100 : a.weight > times * b.weight);
/** Where nothing is proven: the idea whose mistakes cost most at the table, {t, n, per100}, or null. Hard hands stay out, as in every average. */
function costliest(all, ok) {
  const by = new Map();
  for (const h of averaged(all.slice(-900))) {
    const t = topicOfSpot(h);
    if (!t || !ok(t)) continue;
    const x = by.get(t.id) || { t, n: 0, falls: [], lost: 0 };
    by.set(t.id, { ...x, n: x.n + 1, falls: h.lost ? [...x.falls, h] : x.falls, lost: x.lost + h.lost });
  }
  const costs = costsOf(all);
  return [...by.values()].filter((x) => x.n >= 15 && x.lost > 0).map((x) => ({ ...x, per100: costs.of(x.falls).per100 || 0 })).sort((a, b) => b.per100 - a.per100 || b.lost - a.lost)[0] || null;
}
/** A spot worth looking at when the player has no mistake of their own on the idea. */
const LOOK = {
  opening: ["", "UTG first in, then step through the seats"], ranges: ["f f f", "BTN first in"], "bb-defence": ["f f f r2.5 f", "BB against a BTN open"], threebet: ["f f r2.5", "BTN against a CO open"],
  "facing-threebet": ["f f f r2.5 f r11", "BTN against a BB 3-bet"], "threebet-pots": ["f f f r2.5 f r11", "BTN against a BB 3-bet"], "blind-battle": ["f f f f", "SB when everyone has folded"], limpers: ["c f f", "BTN against a limp"],
  short: ["f f f", "BTN first in with 40 bb", 40], "four-bet": ["f f f r2.5 f r11", "BTN against a BB 3-bet"],
};

/** The same spot at a bigger table: the seats in front have folded. The first seat stays the first. */
const atTable = (line, n) => (line.length && !/^c/.test(line[0]) ? [...Array(Math.max(0, n - 6)).fill("f"), ...line] : line.length ? [line[0], ...Array(Math.max(0, n - 6)).fill("f"), ...line.slice(1)] : line);

/**
 * A plan. x: {analysis, sessions, flops: [index entries], due, drills: Set of drill ids that can be
 * played, byName: those that open only when the player asks for them, now, avoid: topic id finished last, wish: {topic, at, name} a goal the player set in Progress, check: the starting check
 * (check.js), which stands in while there are few answers, seats: at the player's table, closers: Map of those of CLOSERS that can be played to their names, whole: can whole ranges be played,
 * ranges: those played (range-progress.js), shut: Set of drill ids that are closed since their grades did not pass a check}
 */
export function makePlan({ analysis: a, sessions, whole = false, closers = null, flops = [], due = 0, drills = null, byName = null, now = Date.now(), avoid = null, wish = null, check = null, seats = 6, shut = null }) {
  const all = flatten(sessions);
  const can = (id) => !drills || drills.has(id);
  const open = (id) => can(id) || !!byName?.has(id); // a goal of the player's own may lead to drills that are not suggested
  const about = (l) => topic(l.topic) || topicOfDrill(l.drill) || topicOfSpot(l.focus && { s: l.focus.street, k: l.focus.key, p: l.focus.pos });
  // A clear weakness first. Without one, an early sign: playing more such spots is how it is proven or cleared.
  const list = [...a.leaks, ...(a.signs || [])].map((l) => ({ l, t: about(l) })).filter((x) => x.t && x.t.drills.some(can));
  const pick = list.find((x) => x.t.id !== avoid) || list[0];
  let t = pick?.t;
  let why;
  const wished = wish && wish.topic !== avoid && topic(wish.topic)?.drills.some(open) ? topic(wish.topic) : null;
  // Eight answers are a hint at most: enough to choose between lessons, not enough to skip the first ones for a beginner.
  const hint = !pick && all.length < 30 && check?.level > 1 ? (check.missed || []).map(topicOfDrill).find((x) => x && x.id !== avoid && x.drills.some(can)) : null;
  const same = wished && list.find((x) => x.t.id === wished.id);
  if (wished) {
    t = wished;
    why = `You chose this as your goal in Progress${wish.name ? `: ${wish.name[0].toLowerCase()}${wish.name.slice(1)}` : ""}.${same ? ` ${saysOf(same.l)}` : ""}`.replace(/\s+/g, " ");
  } else if (hint) {
    t = hint;
    why = `You missed a spot of this kind in the starting check. That is a hint, not proof, so the plan changes once your results say more.`;
  } else if (pick) why = saysOf(pick.l);
  else {
    const few = all.length < 30;
    const dear = !few && costliest(all, (x) => x.id !== avoid && x.drills.some(can));
    t = dear ? dear.t : COMMON.filter((id) => id !== avoid).map(topic).find((x) => x.drills.some(can)) || topic("opening");
    const on = dear ? `this week is on ${t.name}, where your mistakes cost most${dear.per100 >= 0.05 ? `: ${bbSay(dear.per100)} in every 100 hands at a table` : ""}. Some of that can be luck.` : "this week is on spots that come up all the time.";
    // What practice holds back for now cannot be the week's work, but it is there, and saying that nothing is would be wrong.
    const held = a.leaks.find((l) => about(l) && !about(l).drills.some(can));
    why = held && about(held).drills.every((id) => shut?.has(id)) ? `Your results point to ${held.title[0].toLowerCase()}${held.title.slice(1)}. Practice deals none of those spots for now, because our grades there did not pass our check, so ${on}`
      : held ? `Your results point to ${held.title[0].toLowerCase()}${held.title.slice(1)}. Practice leaves those spots out for now, because the answers there are rougher, so ${on} To work on it anyway, turn on Every kind of spot in Settings.`
      : a.lean ? `${leanSay(a.lean).count} Single answers hardly show that, so watch it all week. Apart from that, ${on}`
      : few ? `You have ${many(all.length, "answer")} so far, too few to show a habit. Until your hands say more, ${on}`
      : `No habit stands out in ${many(all.length, "answer")}${all.length < 250 ? " so far" : ": your mistakes are spread out"}. Until one does, ${on}`;
  }
  const lead = wished ? same : pick;
  const drill = lead && t.drills.includes(lead.l.drill) && can(lead.l.drill) ? lead.l.drill : t.drills.find(can) || (wished ? t.drills.find(open) : undefined);
  const steps = [];
  const mine = all.filter(belongs(t.id));
  const minutes = (n) => Math.round((n * PACE) / 5) * 5 || 5;
  const play = (id, d, more) => ({ id, kind: "drill", drill: d, goal: HANDS, min: minutes(HANDS), go: ["practice", { drill: d }], ...more });

  // 1. See what goes wrong: the player's own misses, and a chart or a flop where there are too few of them.
  const seen = new Set();
  const misses = [...mine].reverse().filter((h) => h.score < 60 && h.g !== "slip").sort((x, y) => (y.l || 0) - (x.l || 0) || y.t - x.t)
    .filter((h) => studyOf(h, flops) && !seen.has(h.k) && seen.add(h.k)).slice(0, LOOKS)
    .map((h) => ({ sub: `${h.c?.length === 2 ? className(classOf(...h.c)) : "A hand"} in ${h.p}${h.b?.length ? ` on ${prettyAll(h.b)}` : ""}, ${STREETS[h.s].toLowerCase()}`, go: ["study", studyOf(h, flops)] }));
  const p = LOOK[t.id];
  const f = !p && flops[0];
  const other = t.id === "multiway" ? { text: "Look through one pot with several players", sub: "Pick a solved pot and see which hands still bet", go: ["study", { mode: "multi" }] }
    : p || !f ? { text: "Study one chart", sub: `${(p || LOOK.opening)[1]}. Guess before you look`, go: ["study", { mode: "preflop", line: atTable((p || LOOK.opening)[0].split(" ").filter(Boolean), seats), players: Math.max(6, seats), stack: p?.[2] || 100 }] }
    : { text: "Study one solved flop", sub: `${f.who}, ${f.pot_type}, ${boardWords(f.board)}. Guess before you look`, go: ["study", { mode: "flops", id: f.id, steps: [] }] };
  const looks = misses.length ? [...misses, other].slice(0, LOOKS) : [other];
  steps.push({ id: "study", kind: "study", goal: looks.length, min: 10, go: looks[0].go, looks: looks.map(({ sub, go }) => ({ sub, go })),
    ...(misses.length ? { text: misses.length > 1 ? `Look at ${misses.length} hands you missed in Study` : "Look at a hand you missed in Study", sub: "What does your hand do there, and which hands do the other thing?" } : { text: other.text, sub: other.sub }) });

  // 2. Spots made for it. 3. A closer look at one decision, the whole range, or the same again another day.
  if (drill) {
    steps.push(play("drill", drill, { text: `Play ${HANDS} spots of ${t.name}`, sub: "In one go or in parts. Those in today's session count too" }));
    const act = lead?.l.focus?.act;
    const close = [...(CLOSER[t.id] || []).filter((x) => !x.act || x.act === act).map((x) => x.id), ...t.drills].find((id) => id !== drill && (drills?.has(id) || closers?.has(id)));
    const street = whole && !(WHOLE[t.id] === 2 && !lateOwn("turn")) && WHOLE[t.id];
    if (close) steps.push(play("closer", close, { text: closers?.get?.(close) ? `Play ${HANDS} spots of "${closers.get(close)}"` : `Play ${HANDS} spots on one part of it`, sub: "One kind of decision, again and again" }));
    if (street) steps.push({ id: "range", kind: "range", street, text: `Play the whole range on ${RANGES} ${street === 2 ? "turns" : "flops"}`, sub: "Not one hand but all of them: which bet, which wait?", goal: RANGES, min: 10, go: ["range", { street }] });
    if (!close && !street) steps.push(play("again", drill, { from: HANDS, text: `${HANDS} more on another day`, sub: "What still works after a night's sleep is what you know" }));
  }
  // 4. What was missed before, and questions with the reasons said out loud.
  if (due >= 8) steps.push({ id: "review", kind: "review", text: `Replay ${Math.min(due, 15)} missed hands`, sub: `${many(due, "hand")} you got wrong are due again`, goal: Math.min(due, 15), min: 10, go: ["practice", { mode: "review" }] });
  steps.push({ id: "quiz", kind: "quiz", topic: t.id, text: `Answer ${ASKS} quiz questions on ${t.name}`, sub: "In the chat with the tutor, graded by the solver", goal: ASKS, min: 10, go: null });
  steps.splice(5);
  const recent = mine.slice(-40);
  return {
    topic: t.id, leak: lead?.l.id || null, ...(lead && { leakTitle: lead.l.title }), ...(lead?.l.gave && { cost: { ...lead.l.gave, ...(lead.l.focus?.street === 0 && a.before && { before: a.before }) } }), ...(lead && list.length > 1 && lead.l.gave?.per100 > 0 && list.every((x) => x.l.gave?.per100 <= lead.l.gave.per100) && { top: true }), weight: lead?.l.weight || 0, ...(lead?.l.sure === "early" && { early: true }), ...(wished && { wish: true }), title: cap(t.name), why, made: now, answers: all.length,
    base: recent.length >= 5 ? { score: Math.round(sum(recent.map((h) => h.score)) / recent.length), n: recent.length } : null, steps, ticked: {}, note: "", past: [], words: null,
  };
}
const boardWords = (b) => String(b).match(/../g).map((c) => (c[0] === "T" ? "10" : c[0]) + { c: "\u2663", d: "\u2666", h: "\u2665", s: "\u2660" }[c[1]]).join(" ");
const hands = (sessions, since, ok) => (sessions || []).reduce((n, s) => n + (s.hands || []).filter((a) => (a.t || s.start || 0) > since && ok(a, s)).length, 0);
/** {steps: [{...step, n, done}], done, of, now: {score, n} | null} counted from what is stored. */
export function progress(plan, x) {
  const { sessions, ranges = [] } = x;
  const since = plan.made;
  const count = {
    drill: (s) => Math.max(0, hands(sessions, since, (a, x) => (a.d || x.drill) === s.drill && x.mode !== "quiz" && x.mode !== "review") - (s.from || 0)),
    range: (s) => ranges.filter((y) => y.t > since && (y.s || 1) === s.street).length,
    quiz: (s) => hands(sessions, since, (a, x) => x.mode === "quiz" && x.topic === s.topic),
    // Today's session replays missed hands too, so one that comes back there counts as well.
    review: () => ((old) => hands(sessions, since, (a, x) => x.mode === "review" || (x.mode === "daily" && old.has(a.k))))(new Set(flatten(sessions).filter((h) => h.t <= since && h.lost > 0).map((h) => h.k))),
    study: (s) => Object.keys(plan.ticked || {}).filter((k) => k.startsWith(`${s.id}.`)).length,
  };
  const steps = plan.steps.map((s) => {
    const n = Math.min(s.goal, count[s.kind]?.(s) || 0);
    return { ...s, n, done: n >= s.goal || !!plan.ticked?.[s.id] };
  });
  const fresh = flatten(sessions).filter((h) => h.t > since).filter(belongs(plan.topic));
  return { steps, done: steps.filter((s) => s.done).length, of: steps.length, now: fresh.length >= 5 ? { score: Math.round(sum(fresh.map((h) => h.score)) / fresh.length), n: fresh.length } : null, compared: compared(plan, { sessions }), verdict: verdict(plan, x), left: Math.max(0, Math.ceil((plan.made + WEEK - (x.now ?? Date.now())) / 864e5)) };
}

/**
 * How the week went: {say: "up" | "down" | "same" | "few", text}. A re-test that proves a gain speaks first, then the comparison of like spots.
 * With too few hands nothing is claimed.
 */
export function verdict(plan, { sessions }) {
  const all = flatten(sessions);
  const won = plan.leak && !plan.early && resultsOf(focusOf(plan), all, sessions).find((r) => r.better);
  if (won) return { say: "up", text: `It got better, and a re-test shows it: wrong ${won.now.o} times in ${won.now.n} chances, before that ${won.before.o} in ${won.before.n}.` };
  const c = compared(plan, { sessions });
  if (c.say === "few") return { say: "few", text: !c.n && flatten(sessions, { all: true }).some((h) => h.guess && h.t > plan.made && belongs(plan.topic)(h)) ? "What you answered here since then no longer counts, because our grades there did not pass our check. So there is nothing to say about it." : !c.n ? "You have not played any of it yet, so there is nothing to say about it." : c.n < c.need ? `Too few hands to say whether it got better: ${c.n} so far, and it takes at least ${c.need}.` : "There are too few hands like these from before to say whether it got better." };
  const hard = all.filter((h) => h.t > plan.made && !rated(h)).filter(belongs(plan.topic)).length;
  const nums = `On spots just as hard you scored ${c.before} of 100 before and ${c.now} over ${c.n} since.${hard >= 5 ? ` ${hard} of those were hard hands, held only against other hard ones.` : ""}`;
  return { say: c.say, text: { up: `It got better. ${nums} That is more than luck.`, down: `It got worse. ${nums} That is more than bad luck, so take these spots slowly.`, same: `No clear change. ${nums} A gap like that can be chance.` }[c.say] };
}

const REMADE = "Your week is now three to five pieces of ten to fifteen minutes, all on one thing.";
const RECOUNTED = "Part of the answers behind this plan no longer count, because their grades did not pass our check. So it was worked out again from the rest; what you have done of it stays done.";
const PROVEN = "What was only a sign has now shown often enough to call it a weakness.";
const RECOUNT = " was a false alarm: it came from hands picked because they are exceptions. They no longer count for this, so the plan has changed.";
/** Plans made before this may rest on such hands (odd-hands.js): the turns and rivers solved ahead came on 31 December 2026, and were left out of what is found about a player soon after. */
const LEFT_OUT = Date.UTC(2027, 0, 3);
const restsOnOdd = (plan, x) => plan.made < LEFT_OUT && !!plan.leak && ![...x.analysis.leaks, ...(x.analysis.signs || [])].some((l) => l.id === plan.leak)
  && flatten(x.sessions).some((h) => h.od && h.lost > 0 && h.t <= plan.made && finding(plan.leak)?.has(h));
/** How many answers up to the day of a plan count by the rules of today. */
const countedBy = (plan, x) => flatten(x.sessions).filter((h) => h.t <= plan.made).length;
/** Was the weakness found in answers that have no grade any more, most of them, and is it gone with them? Then it was neither chance nor cured. */
const restsOnGone = (plan, x, then) => !!plan.leak && plan.answers > then && ![...x.analysis.leaks, ...(x.analysis.signs || [])].some((l) => l.id === plan.leak)
  && ((l) => 2 * l.filter((h) => h.guess).length > l.length)(flatten(x.sessions, { all: true }).filter((h) => h.lost > 0 && h.t <= plan.made && finding(plan.leak)?.has(h)));
/** Why the plan should change now, as a sentence for the player, or null. A finished one waits for the player. */
export function outdated(plan, x) {
  const { analysis: a, now = Date.now() } = x;
  if (plan.steps.some((s) => s.kind === "lesson" || !s.min)) return REMADE; // made before the pieces were
  const p = progress(plan, x);
  if (p.done === p.of) return null;
  if (now - plan.made > WEEK) return `A new week: ${p.done} of ${p.of} pieces done in the last one.`;
  if (p.steps.some((s) => s.kind === "drill" && x.shut?.has(s.drill))) return `“${plan.title}” waits: practice deals none of these spots for now, because our grades there did not pass our check. So the plan has changed.`;
  if (x.wish?.at > plan.made && x.wish.topic !== plan.topic) return "You set a goal in Progress, so the plan follows it.";
  if (x.check?.at > plan.made && x.check.level > 1 && !plan.leak && (a.hands || 0) < 30) return "Your starting check is in, so the plan follows it.";
  if (!plan.wish && restsOnOdd(plan, x)) return `“${plan.leakTitle || plan.title}”${RECOUNT}`;
  const then = countedBy(plan, x); // fewer than the plan was made from, once grades were taken back
  if (!plan.wish && restsOnGone(plan, x, then)) return `“${plan.leakTitle || plan.title}” came from answers that no longer count, because our grades there did not pass our check. So the plan has changed.`;
  if (then < 0.9 * plan.answers) return RECOUNTED;
  if (plan.wish) return null; // the player's own choice stands until the week is over
  if (plan.leak && overcome(flatten(x.sessions), x.sessions).get(plan.leak) > plan.made && !a.leaks.some((l) => l.id === plan.leak)) return `A re-test shows that this has got better, so the plan has moved on: ${(plan.leakTitle || plan.title).toLowerCase()}.`;
  const drill = plan.steps.find((s) => s.kind === "drill")?.drill;
  if (drill && x.byName?.has(drill)) return "Practice now keeps to spots the solver is sure of, so the plan has changed.";
  const since = (a.hands || 0) - Math.min(plan.answers || 0, then);
  if (since < 30) return null;
  const clear = a.leaks.filter((l) => l.topic !== plan.topic && topicOfDrill(l.drill)?.id !== plan.topic);
  if (!plan.leak) return clear.length ? "Your results now show something to work on, so the plan has changed." : null;
  const same = (l) => l.id === plan.leak || l.topic === plan.topic;
  // A sign that has proven real: the plan says so, and the way to its re-test starts (nextPlan).
  if (plan.early && a.leaks.some((l) => l.id === plan.leak)) return PROVEN;
  const mine = a.leaks.find(same);
  if (mine) return clear[0] && dearer(clear[0], mine, 1.8) ? "Newer results show something that costs you more, so the plan has changed." : null;
  // An early sign that did not hold gives way to something clear, or goes once enough spots have spoken against it.
  if (plan.early && clear.length) return "Your results now show something clearer to work on, so the plan has changed.";
  if (plan.early && since >= 80 && !(a.signs || []).some(same)) return `More spots have cleared ${plan.title[0].toLowerCase()}${plan.title.slice(1)}: it was chance, or you have fixed it, so the plan has moved on.`;
  if (!plan.early && since >= 80 && !(a.signs || []).some(same)) return `${plan.title} no longer stands out in your latest spots, so the plan has moved on.`;
  return null; // a weakness that has only become less clear is worth finishing the week for
}
/** `asked`: the player wants another one, so the same idea does not come straight back when there is a choice. */
export const nextPlan = (old, x, note = "", asked = false) => {
  const p = old && progress(old, x);
  const plan = makePlan({ ...x, avoid: p && (asked || p.done === p.of) ? old.topic : null });
  // Proven weaknesses that were a focus, each from the first time on, for gains() below. At most ten, for four months.
  // One that comes back after a re-test had shown it gone starts anew.
  const gone = overcome(flatten(x.sessions), x.sessions);
  const kept = focusesOf(old).filter((f) => plan.made - f.at < 120 * 864e5 && !(!plan.early && f.id === plan.leak && gone.get(f.id) > f.at) && !(note.endsWith(RECOUNT) && f.id === old.leak)).slice(-9);
  const lead = !plan.early && plan.leak && !kept.some((f) => f.id === plan.leak) ? [focusOf(plan)] : [];
  if (note === REMADE && plan.topic === old.topic) return { ...plan, made: old.made, answers: old.answers, base: old.base, note, focuses: [...kept, ...lead], past: old.past || [] };
  if (note === RECOUNTED && plan.topic === old.topic) return { ...plan, made: old.made, answers: countedBy(old, x), steps: old.steps, ticked: old.ticked, note, focuses: [...kept, ...lead], past: old.past || [] };
  const end = old && verdict(old, x);
  // The same work goes on: what is done of the week stays done.
  if (old?.early && note === PROVEN && plan.leak === old.leak && !plan.early) return { ...plan, made: old.made, answers: old.answers, base: old.base, steps: old.steps, ticked: old.ticked, note, focuses: [...kept, ...lead], past: old.past || [] };
  return { ...plan, note, focuses: [...kept, ...lead], past: old ? [{ title: old.title, made: old.made, done: p.done, of: p.of, say: end.say, end: end.text }, ...(old.past || [])].slice(0, 12) : [] };
};
const focusOf = (p) => ({ id: p.leak, title: p.leakTitle || p.title, at: p.made });
export const focusesOf = (p) => (Array.isArray(p?.focuses) ? p.focuses.filter((f) => f && typeof f.id === "string" && typeof f.title === "string" && num(f.at)) : p?.leak && !p.early && num(p.made) ? [focusOf(p)] : []);
/**
 * Weaknesses that were a focus and have clearly become rarer since: [{id, title, now: {n, o}, before: {n, o}, still, text}], best proven first.
 * The latest 60 chances to go wrong that way against those before it was a focus. Asked every day, so GAIN is high. With the re-test (retest.js), which
 * sees most of the gains, 3 of 400 fresh simulated players who changed nothing were told of one within six weeks with the spots practice deals from the start, and 3 of 300 with all spots.
 * Of 150 who always fold too much on rivers it was 6.
 */
export const GAIN = 3.6;
/** Chances to go wrong that way that both sides need, and how much of it has to be spots that both have. */
export const FAIR = { n: 25, share: 0.6 };
export function gains(plan, { sessions, analysis: a }) {
  const all = flatten(sessions);
  return focusesOf(plan).map((f) => ({ ...f, ...gainOf(f.id, all, f.at), still: [...(a?.leaks || []), ...(a?.signs || [])].some((l) => l.id === f.id) }))
    .filter((g) => g.now && g.now.n >= FAIR.n && g.before.n >= FAIR.n && g.share >= FAIR.share && g.z >= GAIN).sort((x, y) => y.z - x.z)
    .map((g) => ({ ...g, text: `Before it was your focus this went wrong ${g.before.o} times in ${g.before.n} chances, lately ${g.now.o} in ${g.now.n}.${g.still ? " It still costs you." : ""}` }));
}
/** Is a weakness still named, if under a wider or narrower name: a leak or a sign of the same wrong action, in at least a third of the same decisions? */
function named(id, all, list) {
  const x = finding(id);
  const mine = x ? all.filter(x.has).slice(-150) : [];
  return list.some((l) => l.id === id || ((y) => !!y && y.kinds.some((k) => x?.kinds.includes(k)) && 3 * mine.filter(y.has).length >= mine.length)(finding(l.id)));
}
/**
 * How every weakness that was a focus is doing, for Progress and the plan, the newest first:
 * [{id, title, at, state: "better" | "ready" | "again" | "training", last: what its latest re-test said (retest.js) or null, due, rarer: the entry of gains() or null, still, named: the same under another name}]
 */
export function works(plan, { sessions, analysis: a, now = Date.now() }) {
  const all = flatten(sessions);
  const rarer = gains(plan, { sessions, analysis: a });
  return focusesOf(plan).map((f) => {
    const tests = resultsOf(f, all, sessions);
    const won = tests.find((r) => r.better) || null;
    const due = dueFor(f, all, sessions, now);
    return { ...f, state: won ? "better" : due.ready ? "ready" : tests.length ? "again" : "training", last: won || tests.at(-1) || null, due, rarer: rarer.find((g) => g.id === f.id) || null, still: [...(a?.leaks || []), ...(a?.signs || [])].some((l) => l.id === f.id), named: named(f.id, all, [...(a?.leaks || []), ...(a?.signs || [])]) };
  }).sort((x, y) => y.at - x.at);
}
/**
 * Is the idea of a plan going better since it was made? {say: "up" | "down" | "same" | "few", now, before, n}. An idea becomes the
 * plan when it looks its worst, so some of the rise after that is chance: like spots are compared, over more than the worst days.
 */
export function compared(plan, { sessions }) {
  const mine = flatten(sessions).filter(belongs(plan.topic));
  const [old, now] = [mine.filter((h) => h.t <= plan.made).slice(-200), mine.filter((h) => h.t > plan.made)];
  if (now.length < 20 || old.length < 20) return { say: "few", n: now.length, need: 20 };
  const c = compareSets(now, old);
  if (c.share < 0.6 || c.now === null) return { say: "few", n: now.length, need: 20 };
  return { say: Math.abs(c.z) >= 2.5 && c.z * (c.now - c.before) > 0 ? (c.z > 0 ? "up" : "down") : "same", now: Math.round(c.now), before: Math.round(c.before), n: now.length };
}
const num = (v) => typeof v === "number" && Number.isFinite(v);
/** Storage may hold anything. */
export const soundPlan = (p) => !!p && !!topic(p.topic) && num(p.made) && typeof p.title === "string" && typeof p.why === "string" && Array.isArray(p.steps) && p.steps.length > 0 && p.steps.every((s) => s && typeof s.id === "string" && typeof s.text === "string" && num(s.goal));

/** The plan in lines, for Claude. */
export function planFacts(plan, p) {
  return [
    `This week's focus, chosen by the app from the player's results: ${plan.title}. Reason: ${plan.why}`,
    ...(plan.early ? ["That is an early sign, not a proven weakness. Say so if you mention it."] : []),
    ...(p.compared && p.compared.say !== "few" ? [`On spots just as hard the player scored ${p.compared.before} out of 100 on this before the plan and ${p.compared.now} over ${many(p.compared.n, "answer")} since. ${p.compared.say === "same" ? "That gap can be chance, so do not call it progress." : p.compared.say === "up" ? "That is more than chance explains." : "That drop is more than chance explains."}`] : []),
    ...(p.works || []).filter((w) => w.last).slice(0, 3).map((w) => `Re-test of an earlier focus, ${w.title}: wrong ${w.last.now.o} times in ${w.last.now.n} chances, before that ${w.last.before.o} in ${w.last.before.n}. ${w.state === "better" ? "That is a proven gain." : "That is not proven to be a gain, so do not call it one."}`),
    ...(plan.cost?.per100 >= 0.05 ? [`It costs ${bbSay(plan.cost.per100)} in every 100 hands dealt, estimated from ${many(plan.cost.n, "graded mistake")} and how often such spots come up when everybody plays the charts.`] : []),
    ...(p.verdict ? [`Has it got better since the plan was made: ${p.verdict.text}`] : []),
    `Steps: ${p.steps.map((s, i) => `${i + 1}. ${s.text}${s.done ? " (done)" : s.n ? ` (${s.n} of ${s.goal})` : ""}`).join("; ")}.`,
  ];
}
