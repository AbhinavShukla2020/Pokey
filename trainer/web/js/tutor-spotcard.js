// One decision as a card in a chat, drawn from a small plain record alone, so that a stored chat shows the same
// hand years later without asking the solver again. Used by quizzes and by the look back at a run.
import { firstLines } from "./realise.js";
import { h, bb, pct } from "./util.js";
import { checked, inWords, mixSaid, nearly, openOf, tiedBy, turnedSay } from "./close-opens.js";
import { never } from "./honest.js";
import { agreed, voted, deepOnes, isHint, openKept, STREETS, actColor, actLabel, attempt, betterName, betterThan, counts, doubtful, GRADES, grade, kindOf, labelOf, isAggro, markOf, readAct, readPreKey, toneOf, unsureSay } from "./model.js";
import { CHART_SAY, byChart, onChart } from "./tsolver.js";
import { tsolverPre } from "./trust.js";
import { combo, prettyAll, read } from "./cards.js";
import { cardRow, toldActs } from "./table.js";
import { settings } from "./settings.js";
import { roughness } from "./tutor-facts.js";
import { crowdRough } from "./tutor-crowd.js";
import { MARKED_PLAYS, MARK_SAY, NO_MARK } from "./how-exact.js";
import { OWN_DOUBT, faced, noTurn, openPot, potOf, shutTurn } from "./multiway-lib.js";
import { goneGrade, UNGRADED, hinted, lostRiver, noLonger, shut, riversToday } from "./guessed-answers.js";

/** The icons live with the app's frame, which this file must not start by itself (tests draw cards without a page). */
let app = null;
function icon(name) {
  if (app) return app.icon(name);
  const el = h("i.ico", { "aria-hidden": "true" });
  import("./app.js").then((m) => ((app = m), el.replaceWith(m.icon(name))), () => {});
  return el;
}
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const low = (t) => t[0].toLowerCase() + t.slice(1);
const top = (q) => q.indexOf(Math.max(...q));

/**
 * By which rule marks were given (three-flops.mjs). A card kept with a chat from before rule 2, which also asks what a play costs with the best play on later
 * streets, may have marks that are gone now. It does not say which, so none of its marks counts any more.
 * Later rules took marks away as well. So a card keeps only those of its marks that the stored flop of today still has: marksToday() looks them up when the card is
 * opened, and until then, or without the file, the card has none. A mark that the card did not have is never added.
 */
const MARKS = 2;
const still = new Map(); // by decision and hand: the plays marked in today's file, "r19.67"
const cardOf = (q) => `${q.k}:${q.c}`;
const wrote = ({ t, to }) => (to === undefined ? t : t + Math.round(to * 100));
const marksOf = (q) => q.mk && (q.mv === MARKS ? q.mk.filter((i) => still.get(cardOf(q))?.has(wrote(readAct(q.acts[i])))) : []);
/** To be waited for before a card from a stored chat is drawn or spoken of. Never fails. */
export async function marksToday(q) {
  await riversToday([q]);
  if (!q?.mk || still.has(cardOf(q))) return;
  try {
    const [, id, key] = q.k.split("|");
    const v = (await openPot(id)).place(key);
    still.set(cardOf(q), new Set(v?.marked ? (v.at(combo(...q.c))?.marks || []).map((i) => wrote(v.acts[i])) : []));
  } catch (e) {
    console.warn("marks", e);
  }
}
/** Has the card lost a mark since it was kept? Then the reasons kept with it speak of a mark that is gone. */
export const lostMark = (q) => (!!q.mk && marksOf(q).length < q.mk.length) || lostRivers(q).length > 0;
/** The plays of a river card that have no grade today, and may have had one (guessed-answers.js). */
const lostRivers = (q) => q.acts.map((_, i) => i).filter((i) => lostRiver(q, i) && !q.un?.includes(i));
/**
 * A decision as plain data: an attempt (model.js) without its choice, plus what the card shows.
 *   fr, ev exact shares and values, call to call, st the player's stack, h the story, x how far the solve is from perfect
 */
export function pack(d) {
  const { a, g, l, t, ...rest } = attempt(d, top(d.freq));
  const un = d.acts.map((_, i) => i).filter((i) => doubtful(d, i) || (agreed(d) && !voted(d, i))); // a card does not know the other solutions
  if (d.marks) still.set(cardOf(rest), new Set(d.marks.map((i) => wrote(d.acts[i])))); // dealt from today's file
  return { ...rest, t, ...(d.marks ? { mk: d.marks, mv: MARKS } : un.length && { un }), ...(isHint(d) && { hint: 1 }), ...(deepOnes(d).length && { dp: deepOnes(d) }), fr: d.freq.map(r4), ev: d.ev && d.ev.map(r4), ...(d.worth && { wo: d.worth }), call: d.toCall || 0, st: d.seats[d.hero.seat].stack, h: d.history.filter((x) => !/ folds$/.test(x)).slice(-40), x: d.view?.exploit ?? null, src: d.view?.source || (d.street ? "" : "chart"), ...(d.behind && { bh: 1 }), ...(d.view?.close && d.street === 1 && { cu: d.view.close, ...(d.view.wrong && { wr: d.view.wrong }), ...(d.view.lead && { ld: d.view.lead }) }), ...(d.multi && { np: d.multi.node.many, here: d.multi.node.solvedHere ? 1 : 0 }) };
}
/** Its shares, or the words that stand for them. */
export const told = (q) => inWords(thin(q), q.fr);
/** Enough of a decision for grade() and labels. */
export const thin = (q) => ({ ...(q.av && { av: 1 }), ...(q.sa && { sa: q.sa }), ...(q.s > 1 && q.acts.includes("f") && { faced: true }), un: lostRivers(q).length ? [...(q.un || []), ...lostRivers(q)] : q.un, ...(q.mk && { marks: marksOf(q) }), ...(hinted(q) && { hint: true }), freq: q.fr, ev: q.ev || null, ...(q.dp && { deep: q.dp }), ...(q.wo && { worth: q.wo }), pot: q.pot, street: q.s, exploit: (!crowded(q) && q.x) || 0, view: { source: q.src, ...(q.cu && { close: q.cu, wrong: q.wr, lead: q.ld }) }, key: q.k, hero: { cards: q.c }, ...(q.opened && { opened: q.opened }), acts: q.acts.map(readAct) });
/** A stored answer keeps the grade it was given; its rounded shares could tip a close one over. One from a street that is not graded any more loses it. */
/** What was played and how it was graded stands apart on a card. By another chart before the flop (tsolver.js) that answer is judged, not the spot: the other plays have that chart's grades. A hand dealt on the card has no such answer: nothing there was graded by an earlier chart. */
const gone = (q, i) => (!q.s && tsolverPre() ? q.was?.a === i && noLonger({ ...q, a: q.was.a, g: q.was.g }) : noLonger(q));
export const gradeOf = (q, i) => (q.mk ? grade(thin(q), i) : gone(q, i) ? { ...goneGrade(q), ...(hinted(q) && { hint: true }), ...(shut(q) && { shut: true }) } : q.was && q.was.a === i && GRADES[q.was.g] && !lostRiver(q, i) ? was(q, i) : grade(thin(q), i));
/** One kept without a grade tells again why. */
const was = (q, i) => (!counts(q.was.g) && tiedBy(q, i) ? { ...UNGRADED, tied: tiedBy(q, i) } : { grade: q.was.g, loss: q.was.l, share: q.was.l === null ? null : q.was.l / q.pot, score: GRADES[q.was.g].score });
/** A stored answer (model.js attempt) as a card's record. What it never kept, such as the betting, stays unknown. */
export const unpack = (a) => ({ t: a.t, k: a.k, d: a.d, s: a.s || 0, c: a.c, b: a.b || [], p: a.p, acts: a.acts, f: a.f, e: a.e, fr: (a.f || []).map((x) => x / 100), ev: a.e || null, pot: a.pot, n: a.n || "A hand", was: { a: a.a, g: a.g, l: num(a.l) ? a.l : null }, ...(a.av && { av: 1 }), ...(a.sa && { sa: a.sa }), ...(a.opened && { opened: a.opened }), ...(a.h && { h: a.h }), ...(a.rv && { rv: a.rv }), ...(a.src && { src: a.src, x: a.x ?? null }), ...(a.bh && { bh: 1 }) });
/** The stored form of an answer to it, as every other answer is stored. */
export function answered(q, i, now = Date.now()) {
  const g = gradeOf(q, i);
  return { t: now, k: q.k, d: q.d, s: q.s, c: q.c, b: q.b, p: q.p, a: i, acts: q.acts, f: q.f, e: q.e, g: g.grade, l: g.loss === null ? null : Math.round(g.loss * 1000) / 1000, pot: q.pot, n: q.n, ...(q.ac && { ac: q.ac }), ...(q.off !== undefined && { off: q.off }), ...(q.rv && { rv: q.rv }), ...(q.av && { av: 1 }), ...(q.sa && { sa: q.sa }), ...openKept(thin(q), i, g) };
}
const num = (x) => typeof x === "number" && Number.isFinite(x);
const cards = (l, n) => Array.isArray(l) && l.length <= n && l.every((c) => Number.isInteger(c) && c >= 0 && c < 52);
/** Storage may hold anything; only a whole record is drawn. */
export const sound = (q) => !!q && cards(q.c, 2) && q.c.length === 2 && cards(q.b, 5) && Array.isArray(q.acts) && q.acts.length > 0 && q.acts.every((a) => typeof a === "string" && /^[fxcbr]/.test(a))
  && Array.isArray(q.fr) && q.fr.length === q.acts.length && q.fr.every(num) && (!q.ev || (Array.isArray(q.ev) && q.ev.length === q.acts.length && q.ev.every(num))) && num(q.pot) && num(q.s) && q.s >= 0 && q.s < 4;

export const labels = (q) => q.acts.map((a) => actLabel(readAct(a), { pot: q.s ? q.pot : undefined }));
/** "I bet 75%", "I fold": the answer in the player's mouth. */
export function saying(q, i) {
  const a = readAct(q.acts[i]);
  const t = low(labels(q)[i]);
  return `I ${a.allin && isAggro(a) ? "go all-in" : t}.`;
}
/** Why this answer is rougher than usual, as a line that stands before the reasons, or null. */
export const roughLine = (q) => {
  const t = crowded(q) ? crowdWords(q) : roughness(q);
  return t ? h("p.tm-rough", t) : null;
};
/** Cards from before the kind of pot or the number of players was kept say both by their key. */
const crowdWords = (q) => {
  if (q.mk) return MARKED_PLAYS;
  const { kind, saw } = potOf(q.k);
  return crowdRough({ street: q.s, many: q.np ?? (q.s === 1 ? saw : undefined), here: !!q.here, kind, facing: faced(q.acts), own: q.here || String(q.k).includes("~") ? 0 : OWN_DOUBT[String(q.k).split("|")[1]]?.[q.s] });
};
const crowded = (q) => String(q.k).startsWith("mw") || q.np > 2;
/** The same without what roughLine() has said already. */
export const restWords = (q) => (crowded(q) ? null : h("p.tm-exact", plainExact(q)));
/** How exact the numbers are, for the player. */
export function exactWords(q) {
  const more = crowded(q) ? "" : roughness(q);
  return plainExact(q) + (more ? ` ${more}` : "");
}
function plainExact(q) {
  if (crowded(q)) return crowdWords(q);
  if (onChart(q)) return CHART_SAY;
  if (!q.s) return "From the preflop charts, which come from self-play: read 60% as mostly.";
  if (!q.src) return "Two players, solved for a few bet sizes.";
  if (q.bh) return "Solved behind a flop that this device solved. It is rougher than a stored flop, so only clear answers count.";
  return `${q.src === "library" ? "A stored solution" : "Solved on this device"} for two players${num(q.x) ? `, within ${pct(q.x, 1)} of the pot of perfect play` : ""} for its bet sizes.`;
}
/** "Mistake. Costs 0.42 bb, 4.1% of the pot" */
export function costWords(q, i) {
  const g = gradeOf(q, i);
  if (q.mk) return (counts(g) ? MARK_SAY : NO_MARK).replace(/\.$/, "");
  const near = nearly(g, q, i);
  if (near) return `${near.say}${g.tied && !/does not count\.$/.test(near.say) ? " It does not count" : ""}`;
  if (!counts(g)) return `${unsureSay(g)} does not count`;
  if (g.loss === null && checked(told(q), i)) return turnedSay(openOf(thin(q))).replace(/\.$/, "");
  if (g.loss === null) return `${byChart(q) ? "The chart" : "The solver"} does this ${q.fr[i] < 0.005 ? "almost never" : pct(q.fr[i]) + " of the time"}`;
  if (g.loss < 0.005) return "Nothing lost";
  if (g.score === 100) return g.close || g.share < 0.005 || q.fr[i] < 0.005 ? `Too close to matter: ${g.loss.toFixed(2)} bb` : `The solver plays this too, ${pct(q.fr[i])} of the time. It is worth ${g.loss.toFixed(2)} bb less`;
  return `Costs ${never(q.fr[i]) ? "about " : ""}${g.loss.toFixed(2)} bb, ${pct(g.loss / q.pot, g.loss / q.pot < 0.1 ? 1 : 0)} of the pot`;
}
/** Everything known about it in one line, for Claude. Without `i` the question is still open and nothing is given away. */
export function spotSay(q, i) {
  const l = labels(q);
  const base = `${q.n}, ${STREETS[q.s].toLowerCase()}: the player holds ${prettyAll(q.c)}${q.b.length ? ` on ${prettyAll(q.b)} (${read(q.c, q.b).label})` : ""} in ${q.p}, pot ${bb(q.pot)} bb${q.call > 0 ? `, ${bb(q.call)} to call` : ""}`;
  if (shutTurn(q) && i !== undefined && i !== null) return `${base}. The player chose ${low(l[i])}. ${noTurn()} So say nothing about what the solver does here`;
  if (i === undefined || i === null) return `${base}. Options: ${l.join(", ")}`;
  const g = gradeOf(q, i);
  if (q.mk) return `${base}. The player chose ${low(l[i])}, which is ${counts(g) ? `marked as a big mistake. ${MARK_SAY}` : `not marked. ${NO_MARK}`} Marked here: ${marksOf(q).map((k) => low(l[k])).join(", ") || "none"}. Which play is best is not known`;
  const near = nearly(g, q, i);
  return `${base}. The player chose ${low(l[i])}. Solver: ${told(q).words ? `${mixSaid(l, told(q))}. ${turnedSay(openOf(thin(q)))} There is no share for it, so give none` : l.map((x, k) => `${x} ${pct(q.fr[k])}${q.ev ? ` (EV ${q.ev[k].toFixed(2)} bb)` : ""}`).join(", ")}. ${near ? (g.tied ? `${near.say} The app shows "${labelOf(g)}" and gives no grade` : `${near.say} The label ${GRADES[g.grade].label} is from before that was known`) : g.wrongSize ? `Betting is right, but this size is wrong, which the app grades ${GRADES[g.grade].label}` : `Grade: ${GRADES[g.grade].label}`}${g.loss >= 0.005 ? `, ${never(q.fr[i]) ? "about " : ""}${g.loss.toFixed(2)} bb lost` : ""}`;
}

/** What happened, a line per street, in words. The folds are left out of `h`; with nobody before the player there were none (`first`, or the name of the spot). */
export function story(q) {
  if (!Array.isArray(q.h)) return null;
  const rows = [{ name: "Preflop", xs: [] }];
  for (const t of q.h.map(String)) {
    const m = /^(Flop|Turn|River)\b/.exec(t);
    m ? rows.push({ name: m[1], xs: [] }) : rows.at(-1).xs.push(q.cash ? t : t.replace(/(\d)$/, "$1 bb"));
  }
  const l = rows.filter((x) => x.xs.length);
  return l.length ? h("dl.tm-story", l.map((x) => [h("dt", x.name), h("dd", x.xs.join(", "))])) : h("p.tm-story.soft", q.first || readPreKey(q.k)?.line.length === 0 ? "You act first." : "Everyone folds to you.");
}

/**
 * The card. `chosen` null: the options are buttons and onPick(i) is called; otherwise the solver's shares are shown.
 * `rough` stands above the solver's shares, so that nobody reads those without it. `foot` goes below, `more` between the verdict and the foot.
 */
/** The words under an answer, ready to keep with the chat: the reason and the rule as a coach says them, and the figures apart in `nums`. */
export const reasonOf = ({ lines, tip, plain }, more = "") => (plain
  ? { lines: [plain.text], tip: plain.tip, nums: [more, ...firstLines(lines), plain.tip && tip !== plain.tip && tip].filter(Boolean) }
  : { lines: [more, ...firstLines(lines)].filter(Boolean), tip, nums: [] });
/** Draws them. Chats from before the figures stood apart have no `nums`. */
export const reasonBlock = ({ lines, tip, nums }) => Array.isArray(lines) && lines.length > 0 && h("div.tm-why", lines.map((t) => h("p", String(t))), tip && h("p", h("b", "Remember: "), String(tip)),
  Array.isArray(nums) && nums.length > 0 && h("details.co-nums", h("summary", "The numbers"), h("div", nums.map((t) => h("p", String(t))))));

export function spotCard(q, { title, chosen = null, onPick, rough, more, foot, kind = "quiz" } = {}) {
  const acts = q.acts.map(readAct);
  const l = labels(q);
  const done = chosen !== null && chosen !== undefined && acts[chosen];
  const g = done && gradeOf(q, chosen);
  const tone = g ? toneOf(g) : "";
  const best = top(q.fr);
  return h("figure.tv.tm-card", { class: "is-" + kind },
    h("div.tv-head", h("div.tv-names", h("b.tv-title", title || q.n), h("span.tv-sub", title ? q.n : `${STREETS[q.s]}, you are in ${q.p}`))),
    h("div.tm-hand", h("div", h("small", `You, ${q.p}`), cardRow(q.c, { small: true })), q.b.length > 0 && h("div", h("small", STREETS[q.s]), cardRow(q.b, { small: true })),
      h("dl.tm-figs", h("div", h("dt", "Pot"), h("dd", `${bb(q.pot)} bb`)), q.call > 0 ? h("div", h("dt", "To call"), h("dd", `${bb(q.call)} bb`)) : num(q.st) && h("div", h("dt", "Stack"), h("dd", `${bb(q.st)} bb`)))),
    story(q), rough,
    done && shutTurn(q) ? h("p.tm-line", { role: "status" }, `You chose to ${low(l[chosen])}. ${noTurn()}`) : done
      ? [h("div.tm-verdict", { role: "status", class: tone }, icon(markOf(g)), h("b", labelOf(g)), h("span", costWords(q, chosen))),
        toldActs(acts, told(q), { ev: settings().showEv && q.ev, pot: q.s ? q.pot : undefined, chosen }),
        g.score < 100 && chosen !== best && !q.mk && h("p.tm-line", "Better: ", h("b", [...new Set([best, ...betterThan(thin(q), chosen)])].filter((j) => j === best || kindOf(acts[j]) !== kindOf(acts[best])).map((j) => betterName(thin(q), acts[j], low(l[j]))).join(" or ")), ".")]
      : h("div.acts", { role: "group", "aria-label": "Your answer" }, acts.map((a, i) => h("button.act", { type: "button", style: { "--c": actColor(a, acts) }, onclick: () => onPick?.(i) }, l[i], a.t === "c" ? h("small", `${bb(q.call)} bb`) : a.t === "b" && !a.allin ? h("small", `${bb(a.to)} bb`) : null))),
    more, foot);
}
