// The player's own reason for a choice, held against the solver's data. No page, no Claude.
//
//   offered(d, i)          -> [{id, text}]   the reasons to tap for the choice i. Which ones, and in what order, depends only on what the
//                             player can see, so nothing about the answer can be read from them.
//   judge(d, i, id, how)   -> {id, v, x, say}   once rangeEquity(d) has run. `v` is one of
//        "main"     true, and it is what decides this choice
//        "minor"    true, but something else decides it
//        "wrong"    the data shows that it is not so
//        "unknown"  the data does not settle it, or the answer itself is uncertain
//      `x` names the way in which it is wrong, for tally().
//   matters(d, i, how)     -> what does decide it, as half a sentence, or "" where no single reason stands out
//   sumUp(verdicts)        -> one word for several reasons: the above, "mixed" (a main one and a wrong one) or "none"
//   tally(answers)         -> how right plays and right reasons went together, and reasons that keep being wrong
//
// Every reason is a claim that can be true or false. `test` gives true, false, or null in between: "wrong" needs clear room, never a
// near miss. The limits are those of because.js and plain.js. test/tutor/reason-verdicts.mjs works each verdict out again.
import { sum } from "./util.js";
import { read } from "./cards.js";
import { kindOff, counts, grade, isAggro, kindOf, mainOf, price } from "./model.js";
import { draw } from "./plain.js";
import { betsBehind, meets, table } from "./plain-multi.js";
import { scene, side } from "./multiway-read.js";

const W = (l) => sum(l.map((x) => x[1]));
// bb: what folds and a call are worth together is worked out over all who may go on at once. Player by player it comes out up to about this much different.
const ROUGH = 0.1;
const tri = (yes, no) => (yes ? true : no ? false : null);
/** The same answer for every size there is, or null: a claim about "a bet" that hangs on the size is not settled. */
const every = (l, f) => { const r = l.map(f); return r.length && r.every((x) => x === r[0]) ? r[0] : null; };
const FAR = 0.6; // so far under the price, no sum is needed (as in plain-multi.js)

/* ---------- the facts about one choice ---------- */

const MODE = (d) => (d.multi ? "multi" : d.street ? "post" : "pre");
/** `vs`: the kind of action it is held against. Without one, the next best. */
function factsOf(d, i, vs, fit) {
  const mode = MODE(d);
  const k = kindOf(d.acts[i]);
  const r = d.street ? read(d.hero.cards, d.board) : null;
  const f = { d, i, mode, k, river: d.street === 3, facing: d.toCall > 0, act: k === "raise" ? (d.acts[i].t === "b" ? "bet" : "raise") : k, up: d.toCall > 0 || !d.street ? "raise" : "bet", dr: r && d.street < 3 ? draw(r) : null, bare: !!r && r.group < 2 };
  const by = d.ev || d.freq;
  const best = {};
  d.acts.forEach((a, j) => (best[kindOf(a)] = Math.max(best[kindOf(a)] ?? -1e9, by[j])));
  f.fit = fit;
  f.next = vs || Object.keys(best).filter((x) => x !== k).sort((x, y) => best[y] - best[x])[0]; // what this choice has to be better than
  if (mode === "multi") {
    const { node: v, hand } = d.multi;
    const at = k === "raise" ? i : d.acts.map((_, j) => j).filter((j) => isAggro(d.acts[j])).sort((x, y) => by[y] - by[x])[0];
    const b = at === undefined ? null : meets(d, at);
    const risk = at === undefined ? 0 : d.acts[at].to - v.bets[v.p];
    const x = d.acts.findIndex((a) => a.t === "x");
    return Object.assign(f, { t: table(d), b, foes: v.live.length - 1, folds: risk / (risk + d.pot || 1), eq: hand.eq, need: f.facing ? price(d).need : null, behind: v.behind.length, called: scene(v).called, after: x < 0 ? null : betsBehind(d, x) });
  }
  const m = d.meet;
  if (!m) return Object.assign(f, { m: null });
  if (mode === "pre") {
    const inn = d.seats.map((s, j) => j).filter((j) => j !== d.hero.seat && !d.seats[j].folded);
    // The seats are listed in the order they act after the flop.
    const last = inn.every((j) => j < d.hero.seat) ? true : m.seat !== undefined && m.seat > d.hero.seat ? false : null;
    const c = d.acts.findIndex((a) => a.t === "c");
    return Object.assign(f, { m, r: m.raise?.eq == null ? null : m.raise, foe: m.foe || (m.behind.length === 1 ? d.seats[m.behind[0]].name : "the others"), last, eq: m.equity, need: m.need, behind: m.behind.length, call: d.ev && c >= 0 ? d.ev[c] : null });
  }
  const bets = m.bets.filter((b) => b && b.eq !== null);
  return Object.assign(f, { m, foe: m.foe, bets, b: k === "raise" ? m.bets[i] : d.acts.map((_, j) => m.bets[j]).filter((b) => b && b.eq !== null).sort((x, y) => d.ev[y.i] - d.ev[x.i])[0] || null, eq: m.equity, need: m.need, over: W(m.over(m.theirs)) / W(m.theirs), under: W(m.worse(m.theirs)) / W(m.theirs) });
}
/** Later betting takes more from the hand than the house's share does, or gives it more. */
const costs = (f) => f.m.kept < f.eq * 0.95 - 0.02;
const gains = (f) => f.m.kept > f.eq + 0.01;
/** A bet that worse hands do not call and that better ones do not fold to. */
const idle = (f) => !!f.b && f.b.beats < 0.5 && f.b.better < 0.25 && f.m.beats >= 0.3;
const gone = (f) => { const all = W(f.m.over(f.m.theirs)); return all ? W(f.m.over(f.b.folds)) / all : 0; };
const enough = (f) => f.eq >= f.need;
/** With three and more players side() alone says which side of the price a hand is on; so near that it cannot, nobody can tell. */
const NEAR = { mid: "You win about as often as the price asks for, too near to say which side of it you are on." };
const short = (f) => side(f.d) < 0 && f.eq < FAR * f.need;

/* ---------- the reasons ---------- */

/** {text, post, pre, multi}: what is tapped, and for each kind of hand {test, main, yes, no, x, mid}. */
const has = (test, main, yes, no, more) => ({ test, main, yes, no, ...more });
const never = () => false;
const always = () => true;

const AHEAD = {
  text: "I am ahead more often than not",
  post: has((f) => tri(f.m.beats >= 0.53, f.m.beats <= 0.45), (f) => f.k === "call" && f.eq >= 0.55 && enough(f) && f.next === "fold", (f) => `you beat more of ${f.foe}'s hands than beat you`, (f) => `More of ${f.foe}'s hands beat you than you beat.`, { mid: "It is about even." }),
  pre: has((f) => (f.eq === null || !f.m.foe ? null : tri(f.eq >= 0.53, f.eq <= 0.47)), never, (f) => `you win more than half the time against ${f.foe}'s hands`, (f) => `Against ${f.foe}'s hands you win less than half the time.`, { mid: "It is about even." }),
  multi: has((f) => tri(f.t.ahead >= 0.56, f.t.ahead <= 0.44), never, () => "you have the best hand more often than not", () => "Somebody has a better hand more often than not.", { mid: "It is about even." }),
};
const BEHIND = {
  text: "I am behind more often than not",
  post: has((f) => tri(f.m.beats <= 0.47, f.m.beats >= 0.55), (f) => f.k === "fold" && f.facing && f.eq < FAR * f.need, (f) => `more of ${f.foe}'s hands beat you than you beat`, (f) => `You beat more of ${f.foe}'s hands than beat you.`, { mid: "It is about even." }),
  pre: has((f) => (f.eq === null || !f.m.foe ? null : tri(f.eq <= 0.47, f.eq >= 0.53)), never, (f) => `you win less than half the time against ${f.foe}'s hands`, (f) => `Against ${f.foe}'s hands you win more than half the time.`, { mid: "It is about even." }),
  multi: has((f) => tri(f.t.ahead <= 0.44, f.t.ahead >= 0.56), (f) => f.k === "check" || (f.k === "fold" && short(f)), () => "somebody has a better hand more often than not", () => "You have the best hand more often than not.", { mid: "It is about even." }),
};
const DRAW = {
  text: "My draw can still come in",
  post: has((f) => !!f.dr, (f) => (f.k === "raise" ? f.b?.aim === "bluff" && f.b.eq >= 0.2 : f.k === "call" && f.next === "fold" && f.m.beats < f.need), (f) => `your ${f.dr} can still come in`, (f) => (f.river ? "No card is left to come." : "You have no real draw here.")),
  multi: has((f) => !!f.dr, never, (f) => `your ${f.dr} can still come in`, (f) => (f.river ? "No card is left to come." : "You have no real draw here.")),
};

const REASONS = {
  "worse-call": {
    text: "More worse hands call than better",
    post: has((f) => (!f.b ? null : f.b.eq === null || f.b.fold > 0.97 ? false : tri(f.b.aim === "value", f.b.beats <= 0.45)), (f) => f.b.aim === "value", (f) => `more worse hands than better ones call this ${f.act}`, (f) => (f.b.eq === null || f.b.fold > 0.97 ? `Almost nothing calls this ${f.act}.` : `This ${f.act} is called by more better hands than worse ones.`), { mid: "Worse and better hands call about equally, or the worse ones can still catch up." }),
    multi: has((f) => (!f.b || f.b.called < 0.05 ? null : tri(f.b.worse >= 0.57, f.b.better >= 0.57)), () => true, (f) => `whoever goes on after this ${f.act} mostly has a worse hand`, (f) => `Whoever goes on after this ${f.act} mostly has a better hand.`),
  },
  "better-fold": {
    text: "It makes better hands fold",
    post: has((f) => (!f.b ? null : f.over < 0.05 ? false : tri(gone(f) >= 0.25 && (f.b.aim === "bluff" || f.b.better >= 0.4), f.b.aim !== "bluff" && (gone(f) < 0.15 || f.b.better < 0.15))), (f) => f.b.aim === "bluff", (f) => `better hands do fold to this ${f.act}`, (f) => (f.over < 0.05 ? "Hardly any better hands are out there to fold." : gone(f) < 0.15 ? `Hardly any better hands fold to this ${f.act}.` : "Almost everything that folds was worse than your hand already."), { mid: "Only some better hands fold." }),
    multi: has((f) => (!f.b || f.t.ahead > 0.95 ? null : tri(f.b.gone >= 0.4, f.b.gone > 0 && f.b.gone < 0.15)), (f) => f.t.ahead <= 0.44, (f) => `many of the hands that beat you fold to this ${f.act}`, (f) => `Hardly any of the hands that beat you fold to this ${f.act}.`),
  },
  "folds-pay": {
    text: "Folds alone pay for it",
    post: has((f) => (!f.b ? null : tri(f.b.fold >= f.b.need + 0.01, f.b.fold <= f.b.need - 0.02)), (f) => ["bluff", "folds"].includes(f.b.aim), (f) => `${f.foe} folds often enough that the ${f.act} makes money right there`, (f) => `${f.foe} folds too seldom for that. Folds alone do not pay for this ${f.act}.`),
    pre: has((f) => (!f.r ? null : tri(f.r.fold >= f.r.need + 0.01, f.r.fold <= f.r.need - 0.02)), () => true, () => "everyone folds often enough that the raise makes money right there", () => "They fold too seldom for that. Folds alone do not pay for this raise."),
    multi: has((f) => (!f.b || f.b.all === null ? null : tri(f.b.all > f.folds + 0.03, f.b.all < f.folds - 0.03)), (f) => f.t.ahead <= 0.44, (f) => `everybody folds often enough that the ${f.act} makes money right there`, (f) => `They do not all fold often enough. Folds alone do not pay for this ${f.act}.`),
  },
  protect: {
    text: "It protects my hand from draws",
    post: has((f) => (!f.b ? null : f.river ? false : f.b.aim === "deny" ? f.m.beats > 0.46 || null : f.b.eq === null ? null : tri(f.m.beats >= 0.53 && f.b.foldEq >= 0.2 && f.b.fold >= 0.1, f.b.fold < 0.05 || f.m.beats <= 0.45 || f.b.foldEq < 0.1)), (f) => f.b.aim === "deny",
      (f) => (f.m.beats >= 0.5 ? "you are ahead, and hands that could still catch up have to fold" : "hands that could still have beaten you have to fold"),
      (f) => ({ river: "No card is left to come, so nobody can catch up.", stay: "Almost nothing folds, so the draws stay in.", behind: "You are not ahead, so there is nothing to protect.", dead: "The hands that fold had almost no chance to catch up." })[REASONS.protect.post.x(f)],
      { x: (f) => (f.river ? "river" : f.b.fold < 0.05 ? "stay" : f.m.beats <= 0.45 ? "behind" : "dead") }),
    multi: has((f) => (f.river || f.t.ahead <= 0.44 ? false : null), never, () => "", (f) => (f.river ? "No card is left to come, so nobody can catch up." : "You are usually not ahead, so there is nothing to protect."), { x: (f) => (f.river ? "river" : "behind") }),
  },
  draw: DRAW,
  ahead: AHEAD,
  range: {
    text: "I hold the stronger hands overall",
    post: has((f) => (f.m.range === null ? null : tri(f.m.range >= 0.53, f.m.range <= 0.47)), never, (f) => `all the hands you can hold here, taken together, are stronger than ${f.foe}'s`, (f) => `All the hands ${f.foe} can hold here, taken together, are stronger than yours.`, { mid: "The two sides are about equally strong." }),
  },
  "ahead-called": {
    text: "I still win often when called",
    pre: has((f) => (!f.r ? null : tri(f.r.eq >= 0.5, f.r.eq <= 0.45)), (f) => f.r.fold < f.r.need, () => "you win at least half the time against the hands that go on", () => "Against the hands that go on you win less than half the time.", { mid: "It is just short of half the time." }),
  },
  "two-ways": {
    text: "It can win now, or after a call",
    pre: has((f) => (!f.r ? null : tri(f.r.full > ROUGH && f.fit, f.r.full < -ROUGH)), (f) => f.r.fold < f.r.need && f.r.eq < 0.5, () => "folds and winning after a call together pay for the raise", () => "Folds and winning after a call together still fall short of what the raise costs.", { mid: "On paper the two together come out about even or a little better, but only if nobody bets again." }),
  },
  "few-behind": {
    text: "Few players are left behind me",
    pre: has((f) => tri(f.behind <= 2, f.behind >= 4), (f) => f.r?.fold >= f.r?.need, (f) => (f.behind ? `only ${f.behind === 1 ? "one player is" : "two players are"} left behind you` : "nobody is left behind you"), (f) => `${f.behind} players are still behind you.`),
  },
  position: {
    text: "I act last after the flop",
    pre: has((f) => f.last, never, () => "you act last after the flop", (f) => `${f.foe} acts after you once the flop is out.`, { mid: "That depends on who calls." }),
  },
  playable: {
    text: "My cards play well after the flop",
    pre: has((f) => (f.k !== "call" || f.call === null || f.eq === null ? null : tri(!enough(f) && f.call > 0.06, enough(f) && f.call < -0.06)), () => true, () => "this hand wins more after the flop than its bare chances say", () => "Played out, this hand wins less than its fair share after the flop.", { mid: "The charts do not show how the hand plays after the flop." }),
  },

  "better-call": {
    text: "Mostly better hands would call",
    post: has((f) => every(f.bets, (b) => tri(b.beats <= 0.47, b.beats >= 0.55)), (f) => f.b.aim !== "value", () => "a bet is called by more better hands than worse ones", () => "A bet is called by more worse hands than better ones.", { mid: "It depends on the size of the bet, or is about even." }),
    pre: has((f) => (!f.r ? null : tri(f.r.eq <= 0.45, f.r.eq >= 0.5)), (f) => f.r.fold < f.r.need, () => "you win less than half the time against the hands that call a raise", () => "You win at least half the time against the hands that call a raise.", { mid: "It is about even." }),
    multi: has((f) => (!f.b || f.b.called < 0.05 ? null : tri(f.b.better >= 0.57, f.b.worse >= 0.57)), () => true, () => "whoever goes on after a bet mostly has a better hand", () => "Whoever goes on after a bet mostly has a worse hand."),
  },
  "no-folds": {
    text: "They would not fold often enough",
    post: has((f) => every(f.bets, (b) => tri(b.fold <= b.need - 0.01, b.fold >= b.need + 0.02)), (f) => f.b.aim !== "value" && (f.river || f.b.eq < 0.25), (f) => `${f.foe} folds too seldom to a ${f.up} for a bluff to pay`, (f) => `${f.foe} folds often enough to a ${f.up} for a bluff to pay.`, { mid: "It depends on the size." }),
    pre: has((f) => (!f.r ? null : tri(f.r.fold <= f.r.need - 0.01, f.r.fold >= f.r.need + 0.02)), (f) => f.k === "check" || f.m.first, () => "they fold too seldom for a raise to pay by itself", () => "They fold often enough that a raise pays by itself."),
    multi: has((f) => (!f.b || f.b.all === null ? null : tri(f.b.all < f.folds - 0.03, f.b.all > f.folds + 0.03)), (f) => f.k === "check" && f.t.ahead <= 0.44, (f) => `they do not all fold to a ${f.up} often enough`, (f) => `They all fold to a ${f.up} often enough for a bluff to pay.`),
  },
  showdown: {
    text: "It can win without a bet",
    post: has((f) => tri(f.m.beats >= 0.3, f.m.beats <= 0.15 && f.eq <= 0.2), (f) => idle(f) || (f.river && f.m.last && f.b && f.b.aim !== "value"), () => "your hand often enough wins at showdown without a bet", () => "This hand seldom wins without a bet."),
  },
  trap: {
    text: "They will bet worse hands for me",
    post: has((f) => (f.m.last ? false : !f.m.check || f.m.check.beats === null ? null : tri(f.m.check.bets >= 0.3 && f.m.check.beats > 0.52, f.m.check.bets < 0.15 || f.m.check.beats < 0.4)), (f) => f.b?.aim === "value", (f) => `${f.foe} often bets after your check, and with more worse hands than better ones`, (f) => (f.m.last ? "You act last, so nobody can bet after your check." : f.m.check.bets < 0.15 ? `${f.foe} seldom bets after your check.` : `When ${f.foe} bets after your check, it is with more better hands than worse ones.`)),
    multi: has((f) => (!f.behind ? false : f.after === null ? null : tri(f.after >= 0.45 && f.t.ahead >= 0.56, f.after < 0.2)), () => true, () => "somebody behind you often bets after your check, and you are usually ahead", (f) => (!f.behind ? "Nobody is left behind you to bet." : "They seldom bet after your check.")),
  },
  chase: {
    text: "A bet would fold out worse hands",
    post: has((f) => (f.under < 0.1 ? null : every(f.bets, (b) => tri(b.worseFold >= 0.5, b.worseFold <= 0.35))), (f) => f.b.aim === "value" || idle(f), () => "a bet folds out most of the hands you beat", () => "Most of the hands you beat would stay in after a bet.", { mid: "It depends on the size, or is about half." }),
  },
  raised: {
    text: "A bet could get raised",
    post: has((f) => every(f.bets, (b) => tri(b.raise >= 0.1 && b.eqRaise !== null && b.eqRaise < 0.4, b.raise < 0.05)), (f) => !f.river && f.b.aim !== "value", (f) => `${f.foe} can raise a bet, and against those hands you seldom win`, (f) => `${f.foe} hardly ever raises a bet here.`, { mid: "Raises come now and then, or do not hurt you much." }),
  },
  free: {
    text: "I see the next card for free",
    post: has((f) => !!f.m.last && !f.river, (f) => !!f.dr, () => "you see the next card for free", (f) => (f.river ? "No card is left to come." : `${f.foe} can still bet after your check.`)),
    pre: has(() => true, () => true, () => "you see the flop for free", () => ""),
    multi: has((f) => !f.behind && !f.river, (f) => !!f.dr, () => "you see the next card for free", (f) => (f.river ? "No card is left to come." : "Somebody behind you can still bet.")),
  },

  price: {
    text: "The price alone is good enough",
    post: has((f) => (!f.facing ? null : tri(f.eq >= f.need + 0.005, f.eq <= f.need - 0.01)), (f) => f.next === "fold" || !raiseHurts(f), () => "you win often enough for this price", (f) => (f.m.kept > f.need && f.m.later ? "The price alone is a little too high for how often you win." : "You win too seldom for this price.")),
    pre: has((f) => (f.eq === null || !f.facing ? null : tri(f.eq >= f.need + 0.005, f.eq <= f.need - 0.01)), () => true, () => "you win often enough for this price", () => "The price alone is too high for how often you win."),
    multi: has((f) => (f.eq === null || !f.facing ? null : tri(side(f.d) > 0, side(f.d) < 0)), () => true, () => "you win often enough for this price", () => "You win too seldom for this price.", NEAR),
  },
  "worse-bets": {
    text: "They bet enough worse hands",
    post: has((f) => (!f.facing ? null : tri(f.m.beats >= f.need + 0.02, f.m.beats <= f.need - 0.03)), (f) => f.next === "fold" && enough(f), (f) => `enough of the hands ${f.foe} plays this way are worse than yours`, (f) => `Too few of the hands ${f.foe} plays this way are worse than yours.`),
  },
  "win-later": {
    text: "I can win more on later streets",
    post: has((f) => (!f.facing ? null : !f.m.later ? false : tri(gains(f) || (f.eq < f.need && f.m.kept > f.need), costs(f))), (f) => f.eq < f.need, () => "the betting still to come earns this hand more than the price shows", (f) => (!f.m.later ? "No more betting can follow." : "The betting still to come costs this hand money."), { mid: "The betting still to come changes little." }),
  },
  "raise-better": {
    text: "A raise keeps better hands in",
    post: has((f) => every(f.bets, (b) => tri(b.beats <= 0.47, b.beats >= 0.55)), (f) => f.next === "raise" && f.b.aim !== "value", () => "a raise is called by more better hands than worse ones", () => "A raise is called by more worse hands than better ones.", { mid: "It depends on the size, or is about even." }),
    pre: has((f) => (!f.r ? null : tri(f.r.eq <= 0.45, f.r.eq >= 0.5)), (f) => f.next === "raise" && f.r.fold < f.r.need, () => "you win less than half the time against the hands that call a raise", () => "You win at least half the time against the hands that call a raise.", { mid: "It is about even." }),
  },
  "raise-worse": {
    text: "A raise folds out worse hands",
    post: has((f) => (f.under < 0.1 ? null : every(f.bets, (b) => tri(b.worseFold >= 0.5, b.worseFold <= 0.35))), (f) => f.next === "raise", () => "a raise folds out most of the hands you beat", () => "Most of the hands you beat would stay in after a raise.", { mid: "It depends on the size, or is about half." }),
  },
  closing: {
    text: "Nobody can raise behind me",
    pre: has((f) => !f.behind, never, () => "nobody is left who could raise behind you", (f) => `${f.behind === 1 ? "One player" : `${f.behind} players`} can still raise behind you.`),
    multi: has((f) => !f.behind, never, () => "nobody is left who could raise behind you", (f) => `${f.behind === 1 ? "One player" : `${f.behind} players`} can still raise behind you.`),
  },
  called: {
    text: "Others called, so the pot is bigger",
    multi: has((f) => f.called > 0, never, () => "somebody has called already, so the same price wins more", () => "Nobody has called this bet yet."),
  },

  "price-bad": {
    text: "The price alone is too high",
    post: has((f) => (!f.facing ? null : tri(f.eq <= f.need - 0.005, f.eq >= f.need + 0.03)), () => true, () => "you win too seldom for this price", (f) => (f.m.later && costs(f) ? "The price itself is fine. The bets still to come are the problem." : "You win often enough for this price.")),
    pre: has((f) => (f.eq === null || !f.facing ? null : tri(f.eq <= f.need - 0.005, f.eq >= f.need + 0.02)), () => true, () => "you win too seldom for this price", () => "By the price alone you win often enough."),
    multi: has((f) => (f.eq === null || !f.facing ? null : tri(side(f.d) < 0, side(f.d) > 0)), () => true, () => "you win too seldom for this price", () => "By the price alone you win often enough.", NEAR),
  },
  behind: BEHIND,
  "few-worse": {
    text: "Too few worse hands bet like this",
    post: has((f) => (!f.facing ? null : tri(f.m.beats <= f.need - 0.03, f.m.beats >= f.need + 0.02)), (f) => f.eq < f.need, (f) => `too few of the hands ${f.foe} plays this way are worse than yours`, (f) => `Enough of the hands ${f.foe} plays this way are worse than yours.`),
  },
  "more-bets": {
    text: "More bets are still coming",
    post: has((f) => (!f.facing ? null : !f.m.later ? false : tri(costs(f), gains(f))), (f) => enough(f), () => "more bets are coming, and they cost this hand money", (f) => (!f.m.later ? "No more betting can follow." : "The betting still to come helps this hand."), { mid: "More bets can come, but they change little for this hand." }),
  },
  nothing: {
    text: "I have no pair and no draw",
    post: has((f) => f.bare && !f.dr, (f) => f.eq < FAR * f.need, () => "you have no pair and no draw", (f) => (f.bare ? "You do have a draw." : "You do have a pair or better.")),
    multi: has((f) => f.bare && !f.dr, (f) => short(f), () => "you have no pair and no draw", (f) => (f.bare ? "You do have a draw." : "You do have a pair or better.")),
  },
  "their-range": {
    text: "They hold the stronger hands overall",
    post: has((f) => (f.m.range === null ? null : tri(f.m.range <= 0.47, f.m.range >= 0.53)), never, (f) => `all the hands ${f.foe} can hold here, taken together, are stronger than yours`, () => "All the hands you can hold here, taken together, are the stronger ones.", { mid: "The two sides are about equally strong." }),
  },
  "many-behind": {
    text: "Too many players are behind me",
    pre: has((f) => tri(f.behind >= 3, f.behind <= 1), (f) => f.m.first && f.r?.fold < f.r?.need, (f) => `${f.behind} players are still behind you`, (f) => (f.behind ? "Only one player is left behind you." : "Nobody is left behind you.")),
    multi: has((f) => tri(f.behind >= 2, !f.behind), never, (f) => `${f.behind} players can still raise behind you`, () => "Nobody is left behind you."),
  },
  "act-first": {
    text: "I act first after the flop",
    pre: has((f) => (f.last === null ? null : !f.last), never, () => "you act before the other player after the flop", () => "You act last after the flop.", { mid: "That depends on who calls." }),
  },
  "plays-badly": {
    text: "My cards play badly after the flop",
    pre: has((f) => (f.call === null || f.eq === null ? null : tri(enough(f) && f.call < -0.06, !enough(f) && f.call > 0.06)), (f) => f.k === "fold", () => "played out, this hand wins less than its fair share after the flop", () => "Played out, this hand wins more after the flop than its bare chances say.", { mid: "The charts do not show how the hand plays after the flop." }),
  },
  crowd: {
    text: "Too many players are still in",
    multi: has((f) => tri(f.foes >= 3, f.foes <= 1), never, (f) => `${f.foes} opponents are still in`, () => "Only one opponent is left."),
  },
  // About the players, not the hand. Never offered, for they would hint at a habit instead of a thought, but many type them. See pooled().
  "pool-calls": { text: "Players at my stakes call too much", pool: true, post: has(always, never), pre: has(always, never), multi: has(always, never) },
  "pool-bluffs": { text: "Players at my stakes rarely bluff", pool: true, post: has(always, never), pre: has(always, never), multi: has(always, never) },
  // Never offered: they are what decides it now and then, and nobody would tap them.
  wanted: { text: "I do not mind a call", hidden: true, post: has((f) => (!f.b ? null : f.b.aim === "wanted" ? true : null), () => true, () => "with the later betting counted, a call earns you more than a fold", () => "") },
  worth: { text: "It earns more in a pot they stay in", hidden: true, post: has((f) => (f.d.ev[f.i] > 1.03 * f.d.pot && f.b?.fold >= 0.2 ? true : null), (f) => f.k !== "raise" && f.b?.aim === "value", () => "this hand earns more when they stay in than when they fold", () => "") },
};
/** Would a raise with this hand keep the wrong hands in or drive the right ones out? */
function raiseHurts(f) {
  return ["raise-better", "raise-worse"].some((id) => REASONS[id].post.test(f) && REASONS[id].post.main(f));
}

/** What can be tapped, by what is on the table: the kind of hand, the action, the street, who acts when, and the player's own cards. */
const POOL = {
  post: {
    raise: (f) => ["worse-call", "better-fold", "folds-pay", f.river ? "range" : "protect", f.dr ? "draw" : "ahead"],
    check: (f) => ["better-call", "no-folds", "showdown", "chase", f.lastNow ? (f.river ? "behind" : "free") : "trap", !f.river && "raised"],
    call: (f) => ["price", "worse-bets", f.dr ? "draw" : "ahead", !f.river && "win-later", f.canRaise ? "raise-better" : "range", f.canRaise && "raise-worse"],
    fold: (f) => ["price-bad", "behind", !f.river && "more-bets", f.bare && !f.dr && "nothing", "few-worse", "their-range"],
  },
  pre: {
    raise: (f) => ["folds-pay", "ahead-called", "two-ways", f.first ? "few-behind" : "position", "playable", !f.first && "ahead"],
    check: () => ["free", "better-call", "no-folds", "act-first", "plays-badly"],
    call: (f) => ["price", "playable", "position", "closing", f.canRaise && "raise-better", !f.first && "ahead"],
    fold: (f) => (f.first ? ["no-folds", "better-call", "many-behind", "act-first", "plays-badly"] : ["price-bad", "behind", "many-behind", "act-first", "plays-badly"]),
  },
  multi: {
    raise: (f) => ["worse-call", "better-fold", "folds-pay", "protect", f.dr ? "draw" : "ahead"],
    check: (f) => ["better-call", "no-folds", "behind", "trap", !f.river && "free"],
    call: (f) => ["price", "ahead", "closing", "called", f.dr && "draw"],
    fold: (f) => ["price-bad", "behind", "many-behind", "crowd", f.bare && !f.dr && "nothing"],
  },
};
/** Only what the player can see. */
function seen(d, i) {
  const r = d.street ? read(d.hero.cards, d.board) : null;
  const dr = r && d.street < 3 ? draw(r) : null;
  const in_ = d.seats.map((s, j) => j).filter((j) => !d.seats[j].folded);
  return { k: kindOf(d.acts[i]), river: d.street === 3, dr, bare: !!r && r.group < 2, lastNow: in_.at(-1) === d.hero.seat, canRaise: d.acts.some(isAggro), first: !d.street && !(d.history || []).some((x) => / (raises|calls|goes)/.test(x)) };
}
/** A number from the cards and the spot, so the order changes from hand to hand and is the same when a hand comes back. */
function seedOf(d, i) {
  let a = 2166136261;
  for (const c of `${d.key}|${d.hero.cards}|${kindOf(d.acts[i])}`) a = Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function offered(d, i) {
  const s = seen(d, i);
  const ids = POOL[MODE(d)][s.k](s).filter(Boolean);
  const rnd = seedOf(d, i);
  for (let j = ids.length - 1; j > 0; j--) { const k = Math.floor(rnd() * (j + 1)); [ids[j], ids[k]] = [ids[k], ids[j]]; }
  return ids.map((id) => ({ id, text: REASONS[id].text }));
}
export const textOf = (id) => REASONS[id]?.text || "";
export const known = (id) => typeof id === "string" && Object.hasOwn(REASONS, id);
/** Every reason that says something about this kind of hand: what Claude may sort the player's own words under. */
export const catalogue = (d, i) => {
  const own = offered(d, i).map((x) => x.id);
  const all = { post: ["ahead", "behind", "draw", "range", "their-range"], pre: ["ahead", "behind", "position", "act-first"], multi: ["ahead", "behind", "draw", "crowd"] }[MODE(d)];
  const k = kindOf(d.acts[i]);
  const more = Object.values(POOL[MODE(d)][k]({ ...seen(d, i), dr: d.street > 0 && d.street < 3, canRaise: d.acts.some(isAggro) }) || []).filter(Boolean);
  return [...new Set([...own, ...more, ...all, "pool-calls", "pool-bluffs"])].filter((id) => REASONS[id][MODE(d)]);
};

/* ---------- the verdict ---------- */

/** Why nothing can be said about a reason here, or "". */
export function noVerdict(d, i, how) {
  if (d.proxy) return "The solver has no answer for this exact hand.";
  if (d.marks) return "Only plays are marked on this flop, not reasons.";
  if (grade(d, i, how).under) return "This size is not graded, so neither is the reason for it.";
  if (d.rough || [grade(d, i, how)].some((g) => !counts(g) && !g.tied && !g.anySize)) return kindOff(d) ? "This kind of decision has no grade, so neither has the reason." : "The solver's own answer is uncertain here.";
  if (!d.multi && !d.meet) return "The solver's data for this hand is not detailed enough.";
  return "";
}
/** Was the choice right, or at least the right idea at another size? */
export const fits = (d, i, how) => [grade(d, i, how)].some((g) => g.score === 100 && !g.tied) || kindOf(d.acts[i]) === kindOf(d.acts[mainOf(d)]);

const facts = new WeakMap(); // d -> {i: facts}, thrown away when the numbers under it are replaced
function at(d, i, vs = "", fit = true) {
  const e = facts.get(d);
  const by = e && e.m === d.meet && e.ev === d.ev ? e : { m: d.meet, ev: d.ev, of: {} };
  facts.set(d, by);
  return (by.of[`${i} ${vs} ${fit}`] ??= factsOf(d, i, vs, fit));
}
const ruled = (id, f) => REASONS[id]?.[f.mode];

export function matters(d, i, how) {
  if (noVerdict(d, i, how)) return "";
  const fit = fits(d, i, how);
  const j = fit ? i : mainOf(d);
  const f = at(d, j, fit ? "" : kindOf(d.acts[i])); // against what the player did instead
  const s = seen(d, j);
  const ids = [...POOL[f.mode][s.k](s).filter(Boolean), ...(f.mode === "post" ? [s.k === "raise" ? "wanted" : "worth"] : [])];
  const id = ids.find((x) => ruled(x, f).test(f) === true && ruled(x, f).main(f));
  return id ? ruled(id, f).yes(f) : "";
}
/**
 * A reason about the players at low stakes: fair as far as it goes, but no part of the solution, which knows no such players (LOW-STAKES.md).
 * Now and then it speaks against the very play it was given for.
 */
function pooled(id, f) {
  const bluff = f.k === "raise" && (f.b ? (f.mode === "multi" ? f.t.ahead <= 0.44 : f.b.aim === "bluff") : false);
  const but = id === "pool-calls" ? bluff && "that speaks against this bluff" : f.k === "call" && "that speaks against this call";
  return `That is often true at low stakes, but ${but || "the solver does not count on it"}.`;
}
export function judge(d, i, id, how) {
  const no = noVerdict(d, i, how);
  if (no) return { id, v: "unknown", say: no };
  const fit = fits(d, i, how);
  const f = at(d, i, "", fit);
  if (REASONS[id]?.pool) return { id, v: "minor", say: pooled(id, f) };
  const r = ruled(id, f);
  const t = r ? r.test(f) : null;
  if (t === null) return { id, v: "unknown", say: r?.mid || "The solver's data does not settle that." };
  if (!t) return { id, v: "wrong", ...(r.x && { x: r.x(f) }), say: r.no(f) };
  const yes = r.yes(f);
  if (fit && r.main(f)) return { id, v: "main", say: `${yes[0].toUpperCase()}${yes.slice(1)}.` };
  // True, but the solver does something else: then it is not what decides, whether or not one reason stands out for the other play.
  if (!fit && !matters(d, i, how)) return { id, v: "minor", say: `It is true that ${yes}, but that does not make this ${f.act} right.` };
  // Beside a right play, whether it matters can only be said where the data shows what does.
  return matters(d, i, how) ? { id, v: "minor", say: `${yes[0].toUpperCase()}${yes.slice(1)}.` } : { id, v: "unknown", say: `It is true that ${yes}, but the data shows no single main reason here.` };
}

export const VERDICTS = ["main", "minor", "wrong", "unknown"];
export function sumUp(l) {
  if (!l.length) return "none";
  const any = (v) => l.some((x) => x.v === v);
  return any("wrong") ? (any("main") ? "mixed" : "wrong") : any("main") ? "main" : any("minor") ? "minor" : "unknown";
}

/* ---------- over many answers ---------- */

/** From how many wrong uses on a reason is called a habit. */
export const HABIT = 5;
/** And it has to be more than slips: somebody who goes wrong once in four times would hardly ever get there. Looked at after every answer and for many reasons, so this is far below one in twenty. */
export const LUCK = 0.001;
/** How often `n` or more of `of` go wrong for somebody who goes wrong once in four times. */
export function luck(n, of, p = 0.25) {
  let term = (1 - p) ** of;
  let below = 0;
  for (let k = 0; k < n; k++) below += term, term *= ((of - k) / (k + 1)) * (p / (1 - p));
  return Math.max(0, 1 - below);
}
const HABITS = {
  "protect behind": 'You often bet "to protect" with hands that are not ahead',
  "worse-call": "You often bet for calls from worse hands when more better ones call",
  "better-fold": "You often bet to fold out better hands that do not fold",
  "price-bad": "You often fold because of the price when the price is fine",
  price: "You often call for the price when you win too seldom",
};
/** Stored answers with a reason that was given before the answer was seen. */
const reasoned = (a) => Array.isArray(a?.why?.r) && !a.why.late;
const right = (a) => a.g === "best" || a.g === "good";
/**
 * {given, plays, slips: [answers], beside: [answers], sound: [answers], habit}
 *   plays: right plays whose reason could be judged; slips: those with a wrong reason and no right one; beside: true but not what matters;
 *   sound: wrong plays from a true reason; habit: {text, n, of, sure} for the reason that is wrong most often, or null
 */
export function tally(answers) {
  const l = answers.filter(reasoned);
  const plays = l.filter((a) => right(a) && ["main", "minor", "wrong", "mixed"].includes(a.why.v));
  const wrong = l.filter((a) => !right(a) && a.g !== "unsure");
  const by = new Map();
  const used = new Map();
  for (const a of l) for (const r of a.why.r) {
    if (!known(r.i) || !["main", "minor", "wrong"].includes(r.v)) continue;
    used.set(r.i, (used.get(r.i) || 0) + 1);
    if (r.v !== "wrong") continue;
    const k = HABITS[`${r.i} ${r.x}`] ? `${r.i} ${r.x}` : r.i;
    by.set(k, (by.get(k) || 0) + 1);
  }
  const [k, n] = [...by].sort((a, b) => b[1] - a[1])[0] || [];
  const id = k?.split(" ")[0];
  const often = n >= HABIT && luck(n, used.get(id)) < LUCK;
  return {
    given: l.length, plays: plays.length, slips: plays.filter((a) => a.why.v === "wrong"), beside: plays.filter((a) => a.why.v === "minor"), sound: wrong.filter((a) => ["main", "minor"].includes(a.why.v)),
    habit: n >= 2 ? { id: k, n, of: used.get(id), sure: often, text: often ? HABITS[k] || `"${textOf(id)}" is often not true when you say it` : `"${textOf(id)}" was wrong ${n === 2 ? "twice" : `${n} times`}` } : null,
  };
}
/** The same in lines for Claude. Small numbers are called that. */
export function reasonFacts(answers) {
  const t = tally(answers);
  if (!t.given) return [];
  return [`The player gave a reason before seeing the answer in ${t.given} of these spots, checked by the app against the solver's data. Right plays with a reason that could be judged: ${t.plays}. Of those the reason was wrong in ${t.slips.length}, and true but not what decides the hand in ${t.beside.length}.${t.sound.length ? ` Wrong plays from a true reason: ${t.sound.length}.` : ""} A right play for a wrong reason is no success: say so plainly.`,
    ...(t.habit ? [`${t.habit.text}: ${t.habit.n} of ${t.habit.of} times this reason was given.${t.habit.sure ? "" : " That can be chance, so do not call it a habit."}`] : [])];
}
