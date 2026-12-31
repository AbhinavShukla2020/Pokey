// "Street by street" in Study: one hand along the line and the cards chosen. What the solver does with it at each of its decisions, and one
// sentence on why that changes: what the new card did to the hand, whom it beats now, and who folds or pays.
//
//   storyOf({tree, steps, names, title, p, c}) -> {rows, open, over}   no page elements; p: the seat of the hand, c: the two cards (combo)
//     rows  [{j: place in the line, street, card, play, text, acts, freq, pot, facts}] or {j, street, card, end: text}
//     open  how many steps of the line are known; less than steps.length where the next street is not solved yet; over: the line ends the hand
//   onward(tree, steps, p, c)  -> {steps} up to the next card, {end: text} where the hand is over, by the most usual plays
//   storyPanel({...})          the panel
//
// Nothing is graded and no costs are named. A reason is given only where the other player's answers show it. Unless the play is ahead of every other
// kind of play by more than one play can be off (margin() in model.js), it is called a small gain at most. That a play is close, or within what the solution can be off, is never said.
// Every sentence is counted again from the solution in test/study/hand-river.test.mjs.
import { h, fill } from "./util.js";
import { COMBOS, parse, pretty, prettyAll, rank, read } from "./cards.js";
import { STREETS, kindOf, mainOf, margin, offLine, price } from "./model.js";
import { SAY, draw, own, verb } from "./plain.js";
import { meet } from "./because.js";
import { moved } from "./why-parts.js";
import { NOT_GRADED, STRAYS, kinds, limitOf, postDecision } from "./study-say.js";
import { mixLine } from "./study-kit.js";
import { cardRow } from "./table.js";

const isCard = (x) => typeof x === "string";
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const NONE = "no single reason stands out";
const LITTLE = ", for a small gain at most"; // under margin()
const MIXED = "the solver plays it in more than one way";
const SHARED = /on the board|the board's|counterfeited/;

/* ---------- facts ---------- */

/** How much of the other player's hands is beaten, in words. */
export const partSay = (x) => (x >= SAY.nearlyAll ? "almost all" : x >= SAY.most ? "most" : x >= SAY.half ? "about half" : x >= SAY.few ? "less than half" : "almost none");

/** What a card did to the hand: "gives", "draw", "missed", "shared", "over", "weaker" or "same". `a`, `b`: read() before and after. */
export function cardDid(a, b, hole, board) {
  const card = rank(board.at(-1));
  if (b.cat !== a.cat && SHARED.test(b.text) && !SHARED.test(a.text)) return "shared";
  if (b.group > a.group && b.cat !== a.cat && b.group >= 2) return "gives";
  const pairs = ["overpair", "top pair", "second pair", "low pair", "underpair"];
  if (pairs.includes(a.cat) && pairs.includes(b.cat) && a.cat !== b.cat) {
    const mine = hole.map(rank).find((r, i, l) => l[0] === l[1] || board.slice(0, -1).some((c) => rank(c) === r));
    if (card > mine) return "over";
  }
  if (b.group < a.group && b.group < 5 && a.group >= 2) return "weaker";
  if (draw(b) && draw(b) !== draw(a) && (b.draws.find((x) => x.k !== "backdoor").outs > (a.draws.find((x) => x.k !== "backdoor")?.outs || 0))) return "draw";
  if (draw(a) && !draw(b) && b.group < 5) return "missed";
  return "same";
}
const DRAWS = { "flush draw": "a flush draw", "straight draw": "a straight draw", gutshot: "a gutshot" };
function cardSay(did, card, a, b) {
  const it = `The ${pretty(card)}`;
  if (did === "gives") return `${it} gives you ${b.text}`;
  if (did === "shared") return `${it} helps the board, for both of you`;
  if (did === "over") return `${it} is higher than your pair`;
  if (did === "weaker") return `${it} makes your hand worth less`;
  if (did === "draw") return `${it} gives you ${DRAWS[draw(b)]}`;
  if (did === "missed") return `${it} misses your ${draw(a)}`;
  return `${it} does not improve your hand`;
}

/** Why the play `i` is made, from what the other player does against it: a clause, or "" where nothing shows it. */
export function reason(d, i) {
  const m = d.meet;
  const k = kindOf(d.acts[i]);
  if (!m) return "";
  if (k === "raise") {
    const b = m.bets[i];
    if (!b || b.eq === null) return "";
    if (b.aim === "value") return `worse hands than yours still pay a ${d.toCall > 0 ? "raise" : "bet"}`;
    if (b.aim === "bluff" && b.better >= SAY.better) return `a ${d.toCall > 0 ? "raise" : "bet"} makes better hands fold`;
    if (b.aim === "deny") return "hands that could still overtake yours fold";
    if (b.aim === "wanted") return "even a call is good for you, with cards still to come";
    return "";
  }
  if (k === "check") {
    const b = m.bets.filter(Boolean).sort((x, y) => d.ev[y.i] - d.ev[x.i])[0]; // the bet that would do best
    if (!b || b.eq === null) return "";
    if (b.beats <= 0.45 && b.better < SAY.already) return "a bet would mostly be called by better hands, and hardly any better one would fold";
    if (m.beats >= SAY.half && b.worseFold >= SAY.most) return "most of the hands you beat would fold to a bet";
    if (m.check && m.check.bets >= SAY.half && m.check.beats >= 0.55) return `${m.foe} often bets worse hands after your check`;
    if (m.beats < SAY.half && b.fold < b.need - 0.02) return "too few hands would fold to a bluff";
    return "";
  }
  if (typeof m.need !== "number") return "";
  const then = m.later ? " if nobody bets again" : "";
  if (k === "call" && m.equity >= m.need + 0.02) return `you win often enough for the price${then}`;
  if (k === "fold" && m.equity <= m.need - 0.02) return `you win too seldom for the price${then}`;
  return "";
}

const SIDE = { 1: "worse hands", 0: "hands as good as yours", "-1": "better hands" };
const ANSWER = new Set(["fold", "call", "raise"]);
/**
 * A river bet or raise against the best play of another kind, hand by hand (why-parts.js): against which of the other player's hands most of what decides it is won or lost.
 * Exact, so it speaks where reason() finds nothing. "" where the split is not known, points the other way, or its largest part is no more than the solution can be off.
 */
export function exactly(d, i) {
  const m = d.meet;
  if (!m?.parts) return "";
  const stake = Math.max(1, d.toCall > 0 ? price(d).win : d.pot);
  const top = (l) => l.reduce((a, j) => (a < 0 || d.ev[j] > d.ev[a] ? j : a), -1);
  const all = d.acts.map((_, j) => j);
  const won = kindOf(d.acts[i]) === "raise";
  const bet = won ? i : top(all.filter((j) => kindOf(d.acts[j]) === "raise"));
  const rest = won ? top(all.filter((j) => kindOf(d.acts[j]) !== "raise")) : i;
  if (bet < 0 || rest < 0) return "";
  const s = moved(m.parts, bet, rest);
  const lead = s && (s.gap > 0) === won && (won ? s.gain : s.cost);
  if (!lead || !ANSWER.has(lead.reply) || Math.abs(lead.sum) <= Math.max(margin(d), 0.01) * stake) return "";
  const it = `a ${d.toCall > 0 ? "raise" : "bet"}`;
  return won ? `${it} gains most against ${SIDE[lead.side]} that ${lead.reply}` : `${it} would give up most against ${SIDE[lead.side]} that ${lead.reply}`;
}

/** Is the usual play ahead of every other kind of play by more than the solution can be off? */
export function clearly(d) {
  const i = mainOf(d);
  const base = Math.max(1, d.toCall > 0 ? price(d).win : d.pot);
  return d.acts.every((a, j) => kindOf(a) === kindOf(d.acts[i]) || (d.ev[i] - d.ev[j]) / base >= margin(d));
}

/* ---------- words ---------- */

const verbOf = (a) => ({ f: "folds", x: "checks", c: "calls", b: "bets", r: "raises" })[a.t];
/** "Mostly bets", or "Often checks, often bets"; after a first decision of the same kind also what became of it. */
export function playSay(d, before) {
  const by = kinds(d.acts, d.freq);
  const word = (k) => verbOf(d.acts.find((a) => kindOf(a) === k));
  const main = kindOf(d.acts[mainOf(d)]);
  if (by[main] < SAY.most) return cap(Object.entries(by).filter(([k, f]) => f >= 0.25 || k === main).sort((a, b) => b[1] - a[1]).map(([k]) => `often ${word(k)}`).join(", "));
  const was = before && !(before.d.toCall > 0) && !(d.toCall > 0) && before.main;
  const now = main === "raise";
  if (was === "raise" && now) return "Mostly bets again";
  if (was === "raise") return "Slows down: mostly checks";
  if (was && now) return "Now mostly bets";
  if (was) return "Still mostly checks";
  return `Mostly ${word(main)}`;
}

/** The sentence. `before`: facts of the decision before, or null at the first one. */
function sentence(f, before) {
  const { d, r } = f;
  const m = d.meet;
  if (!m) return "What the other player holds here is not known well enough to say why.";
  const me = own(d);
  const foe = m.foe;
  const faced = d.toCall > 0;
  const did = d.seats[d.hero.seat].bet > 0.01 ? "raises" : "bets";
  const now = partSay(m.beats);
  const beat = verb(me, "beats", "beat");
  const drawing = d.street < 3 && draw(r) && m.beats < SAY.half;
  // Hands that bet are fewer than hands that are held, so the two are never compared.
  const then = before?.d.meet && !faced && !(before.d.toCall > 0) && partSay(before.d.meet.beats) !== now ? `, not ${partSay(before.d.meet.beats)} as on the ${STREETS[before.d.street].toLowerCase()}` : "";
  const hold = faced ? `the hands ${foe} ${did} here` : `${foe}'s hands`;
  const stand = drawing ? `${me[0]} ${verb(me, "is", "are")} behind most of ${hold} for now` : `${me[0]} ${beat} ${now} of ${hold}`;
  const lead = before && before.d.street < d.street ? cardSay(f.did, d.board.at(-1), before.r, r) : "";
  const base = lead ? `${lead}, and ${stand}` : cap(stand);
  const why = f.rough ? "" : kinds(d.acts, d.freq)[f.main] < SAY.most ? MIXED : ((r) => (clearly(d) ? r || NONE : r ? r + LITTLE : `${NONE}, and the gain is small at most`))(reason(d, mainOf(d)) || exactly(d, mainOf(d)));
  return `${base}${then}${f.rough ? "" : `: ${why}`}.`;
}

/* ---------- the way ---------- */

/** Everything the panel shows. Only what is solved already is read. */
export async function storyOf({ tree, steps, names, title, p, c }) {
  const rows = [];
  let before = null;
  let open = 0;
  let over = false;
  for (let j = 0; j <= steps.length; j++) {
    const st = steps.slice(0, j);
    const last = st.at(-1);
    if (isCard(last) && COMBOS[c].includes(parse(last)[0])) {
      rows.push({ j, card: parse(last)[0], street: before ? before.d.street + 1 : 2, end: `The ${pretty(parse(last)[0])} is one of your own cards, so this hand cannot be here.` });
      return { rows, open: steps.length };
    }
    if (!tree.has(st)) {
      // The end of the hand has no decision of its own. A street to come has none yet.
      const up = typeof last === "number" && tree.has(st.slice(0, -1)) ? await tree.node(st.slice(0, -1)) : null;
      if (up && up.next(last) !== "node") { open = j; over = up.next(last) !== "card"; continue; }
      return { rows, open: j - 1 };
    }
    open = j;
    const v = await tree.node(st);
    if (v.player !== p) continue;
    const at = { j, street: v.street, card: v.board.length > 3 && (!before || before.d.street < v.street) ? v.board.at(-1) : null };
    if (!(v.reach[p][c] > 0) || !v.at(c)) {
      rows.push({ ...at, end: "The solver never gets here with this hand: it plays it another way before." });
      return { rows, open: steps.length };
    }
    const limit = limitOf(v, tree);
    const d = postDecision({ v, names, tree, steps: st, title }, c);
    const row = { ...at, acts: v.acts, freq: d.freq, pot: v.pot };
    if (limit === "set") { rows.push({ ...row, play: "Set by you", text: "You set how this is played, so there is no reason of the solver's to give." }); before = null; continue; }
    if (limit === "none") { rows.push({ ...at, end: "This flop was not solved well enough to say anything about one hand." }); return { rows, open: steps.length }; }
    const f = { d, r: read(COMBOS[c], v.board), main: kindOf(d.acts[mainOf(d)]), rough: limit === "rough" };
    if (v.hint || offLine(d)) {
      rows.push({ ...row, play: playSay(d, null), text: "The solver seldom takes the line that leads here, so take this as uncertain.", facts: f });
      before = null;
      continue;
    }
    await meet(d);
    if (before && before.d.street < v.street) f.did = cardDid(before.r, f.r, COMBOS[c], v.board);
    rows.push({ ...row, play: playSay(d, before), text: sentence(f, before), facts: f });
    before = f;
  }
  return { rows, open, over };
}

/** The usual way on from the end of the line to the next card: the hand's own main play, and the other player's most usual one that stays in. */
export async function onward(tree, steps, p, c, live = () => true) {
  const out = [...steps];
  if (typeof out.at(-1) === "number") {
    const v = await tree.node(out.slice(0, -1));
    const next = v.next(out.at(-1));
    if (next !== "node") return { steps: out, ...(next !== "card" && { over: true }) };
  }
  for (let n = 0; n < 12 && live(); n++) {
    const v = await tree.node(out);
    const own = v.player === p ? v.at(c) : null;
    if (v.player === p && !own) return { end: "The solver never gets here with this hand." };
    const freq = own ? own.freq : v.mix;
    const i = own ? mainOf({ acts: v.acts, freq }) : v.acts.reduce((a, x, j) => (x.t !== "f" && (a < 0 || freq[j] > freq[a]) ? j : a), -1);
    if (v.acts[i].t === "f") return { end: "The solver mostly folds this hand here, so its way ends." };
    out.push(i);
    const next = v.next(i);
    if (next === "card") return { steps: out };
    if (next !== "node") return { steps: out, over: true };
  }
  return { steps: out };
}

/* ---------- the panel ---------- */

/**
 * `tree`, `steps`, `names`, `title`, `p`, `c` as in storyOf(); at: where the page is, note: a line under the heading, goTo(j): to a step of the line,
 * on(c): deal the hand on to its next decision, known(): called when it is drawn.
 */
export function storyPanel(o) {
  const list = h("div.hr-list", h("p.soft", "Working it out"));
  const foot = h("div.hr-foot");
  const el = h("section.hr", { "aria-label": "Street by street" }, h("h3", `${prettyAll([...COMBOS[o.c]].reverse())}, street by street`), list, foot);
  storyOf(o).then(({ rows, open, over }) => {
    fill(list, rows.map((r) => h("button.hr-row", { type: "button", "aria-current": r.j === o.at ? "step" : null, onclick: () => r.j !== o.at && o.goTo(r.j) },
      h("span.hr-top", h("b", STREETS[r.street]), r.card !== null && r.card !== undefined && cardRow([r.card], { small: true }), r.play && h("span.hr-play", r.play)),
      r.freq && mixLine(r.freq, r.acts, r.pot), h("span.hr-text", r.end || r.text))));
    const last = rows.at(-1);
    const more = last && !last.end && !over && o.on && (last.street < 3 || open < o.steps.length);
    const next = last && STREETS[Math.min(3, last.street + 1)].toLowerCase();
    fill(foot, more && h("button.btn", { type: "button", onclick: (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = `Solving the ${next}`; o.on(o.c, open); } }, open < o.steps.length ? "Solve the next street" : `Deal a ${next} card`),
      more && open === o.steps.length && h("p.soft.small", "Both players make their most usual play up to that card. Tap the card in the line above to choose another."),
      rows.some((r) => r.facts?.rough) && h("p.soft.small", NOT_GRADED), (o.tree.lean || o.tree.lock) && h("p.soft.small", STRAYS));
  }, () => fill(list, h("p.soft", "This could not be worked out here.")));
  return el;
}
