// "Practise this" from the turn and river reports of Study: the pot, the way through the flop (and the turn) and the kind of card one is looking at, dealt in Practice. No page.
//   lineSpec(o)                          the drill description; o: {match, line, way, kind, street, side, who, foe, flop, card}. side: "bet" the raiser after a check, "answer" the big blind against a bet
//   lineOf(x, street, facing)            `study` of such a description, checked, or null
//   lineFits(study, entry)               may this stored flop be used for it
//   walkLine(o)                          plays to such a decision: {steps, n}, or null where this flop does not go that way. node(steps) opens a place, solving what is needed;
//                                        enough(n, p, more): has player p hands enough left there for Practice to ask, or `more` times as many
//   bothSides()                          chooses among the hands of a place so that neither giving up every time nor going on every time does well
//   stillSolving(study, street), quickOnes(study, street, facing)   what is being solved when a hand takes long, and drills whose hands are here already, the nearest first
//   keepInMind(o)                        what to think of first there, in words, from general reasoning; `lesson` comes from the report
// Practice deals and grades it by its own rules: only pots it is sure of (trust.js), nothing where an answer is doubtful. No figure of a report is a grade.
import { deckWithout, name, parse, prettyAll } from "./cards.js";
import { RARE, isAggro } from "./model.js";
import { CARDS, cardKind } from "./turns.js";

const SIZES = { "0.0": 0, "0.1.1": 0.33, "0.2.1": 0.75, "0.3.1": 1.3 };
const KINDS = CARDS.map(([id]) => id);
const inside = (id) => CARDS.find(([k]) => k === id)[2];
const draw = (w, random) => { let t = random() * w.reduce((a, b) => a + b, 0); const i = w.findIndex((x) => (t -= x) < 0); return i < 0 ? w.findLastIndex((x) => x > 0) : i; };

/** What was done before, told to the player: "You bet 75% on the flop and BB called. Both of you checked the turn." */
function before({ line, way, street, side, who, foe }) {
  const size = Math.round(SIZES[line] * 100), me = side === "bet";
  const flop = !size ? "Both of you checked the flop" : me ? `You bet ${size}% of the pot on the flop and ${foe} called` : `${who} bet ${size}% of the pot on the flop and you called`;
  return street < 3 ? `${flop}.` : `${flop}. ${way === "x" ? "Both of you checked the turn" : me ? `You bet the turn${size ? " again" : ""} and ${foe} called` : `${who} bet the turn${size ? " again" : ""} and you called`}.`;
}
export function lineSpec(o) {
  const { match, line, way, kind, street, side, who, foe, flop, card } = o;
  const me = side === "bet", at = street < 3 ? "turn" : "river";
  const comes = card ? `the ${at} is ${prettyAll(parse(card))}` : kind ? `the ${at} is ${inside(kind)}` : `any ${at} card comes`;
  const long = kind ? CARDS.find(([k]) => k === kind)[1].toLowerCase() : `any ${at}`;
  return {
    name: `${me ? who : foe} vs ${me ? foe : who}, ${flop ? prettyAll(parse(flop)) : SIZES[line] ? `flop ${Math.round(SIZES[line] * 100)}%` : "flop checked"}${street > 2 ? (way === "x" ? ", turn checked" : ", turn bet") : ""}: ${card ? prettyAll(parse(card)) : long}`.slice(0, 60),
    blurb: `${before(o)} Now ${comes}. ${me ? `${foe} checks: bet, or check?` : `${who} bets: fold, call or raise?`}`,
    street: at, pot: ["raised"], hero: [me ? who : foe], villain: [me ? foe : who], facing: me ? "check" : "bet",
    study: { match, line, ...(street > 2 && { way }), ...(card ? { card } : kind && { kind }), ...(flop && { flop }) },
  };
}
/** `street`, `facing` as in the description. */
export function stillSolving(study, street) {
  const size = Math.round(SIZES[study.line] * 100), flop = size ? `a ${size}% bet and a call on the flop` : "a checked flop", card = study.card ? "that very card" : study.kind ? inside(study.kind) : "any card";
  return street === "river" ? `Still solving on this device: a turn after ${flop}, then rivers behind it (${card}). Not many hands get this far, so it can take more than one flop.`
    : `Still solving on this device: a turn after ${flop} (${card}).`;
}
export const quickOnes = (study, street, facing) => [street === "river" ? (facing === "bet" ? "river-call" : "river-bet") : facing === "bet" ? "turn-defence" : study.line === "0.0" ? "turn-probe" : "turn-barrel", facing === "bet" ? "vs-cbet" : "cbet-ip"];
const cardsOk = (t, n) => { if (typeof t !== "string") return false; try { const l = parse(t); return l.length === n && new Set(l).size === n && l.every((c) => c >= 0 && c < 52); } catch { return false; } };
export function lineOf(x, street, facing) {
  if (!x || !(street === "turn" || street === "river") || !(facing === "check" || facing === "bet")) return null;
  if (typeof x.match !== "string" || !/^[a-z0-9-]+$/.test(x.match) || !Object.hasOwn(SIZES, x.line)) return null;
  if (street === "river" ? !["x", "b"].includes(x.way) : x.way !== undefined) return null;
  if ((x.kind !== undefined && !KINDS.includes(x.kind)) || (x.flop !== undefined && !cardsOk(x.flop, 3)) || (x.card !== undefined && !(x.flop && street === "turn" && cardsOk(x.card, 1) && !parse(x.flop).includes(parse(x.card)[0])))) return null;
  return { match: x.match, line: x.line, ...(x.way && { way: x.way }), ...(x.kind && { kind: x.kind }), ...(x.flop && { flop: x.flop }), ...(x.card && { card: x.card }) };
}
/** Suits are one another's equals before the turn, so a kind of card is on a flop in any suits or not at all. A river can come after any turn. */
export function lineFits(study, entry) {
  if (entry.match !== study.match) return false;
  if (study.flop && [...parse(entry.board)].sort().join() !== [...parse(study.flop)].sort().join()) return false;
  const b = parse(entry.board), steps = study.line.split(".").map(Number);
  if (entry.reply && steps[1] >= 0 && !((entry.reply.mix[steps[1]] ?? 0) >= RARE)) return false;
  return study.way || study.card || !study.kind || deckWithout(b).some((c) => cardKind(c, b) === study.kind);
}
const RIVERS = 8; // river cards tried behind one solved turn before another flop is taken: a river is solved in a moment, a turn takes seconds
export async function walkLine({ study, street, facing, node, enough, random = Math.random }) {
  const line = study.line.split(".").map(Number), size = SIZES[study.line];
  let steps = [], n = await node(steps);
  const to = async (i) => { if (!(n.mix[i] >= RARE)) return false; steps = [...steps, i]; const next = n.next(i); if (next === "node") n = await node(steps); return next; };
  /** The bet of the one who acts second, a size as often as it is made; not all the money, after which nobody decides any more. */
  const bet = async (last) => {
    const w = n.acts.map((a, i) => (isAggro(a) && !a.allin && n.mix[i] >= RARE ? n.mix[i] : 0));
    // At the question itself only sizes that leave enough hands; on the way there a common size, or little is left of the range later.
    if (last) for (let i = 0; i < w.length; i++) if (w[i] && !(n.next(i) === "node" && enough(await node([...steps, i]), 1))) w[i] = 0;
    return w.some(Boolean) ? to(draw(last ? w : w.map((x) => x * x), random)) : false;
  };
  const call = () => to(n.acts.findIndex((a) => a.t === "c"));
  const check = () => (n.acts[0]?.t === "x" ? to(0) : false);
  for (const i of line) {
    // The number of a bet says its size only on flops that were solved with the same sizes.
    if (i === line[1] && size && steps.length === 1 && !(n.acts[i]?.t === "b" && Math.abs(n.acts[i].to / n.pot - size) < 0.06)) return null;
    if (!(await to(i))) return null;
  }
  // Every bet leaves the raiser about four tenths of its hands. Where too few would be left at the question, nothing is solved for it.
  const bets = (street > 2 && study.way === "b") + (facing === "bet");
  if (!enough(n, 1, 2.5 ** bets)) return null;
  /** `later`: only a turn after which such a river can still come: a turn takes seconds to solve. */
  const deal = async (kind, card, later) => {
    const all = deckWithout(n.board).filter((c) => !later || deckWithout([...n.board, c]).some((r) => cardKind(r, [...n.board, c]) === later)), l = card ? all.filter((c) => c === parse(card)[0]) : kind ? all.filter((c) => cardKind(c, n.board) === kind) : all;
    if (!l.length) return false;
    steps = [...steps, name(l[Math.floor(random() * l.length)])];
    n = await node(steps);
    return true;
  };
  const ask = async () => !!(await check()) && (facing !== "bet" || !!(await bet(true)));
  if (!(await deal(street > 2 ? null : study.kind, study.card, street > 2 ? study.kind : null))) return null;
  if (street > 2) {
    if (!(await check()) || !(study.way === "x" ? await check() : (await bet()) && (await call()))) return null;
    if (facing === "bet" && !enough(n, 1, 2)) return null;
    const [before, at] = [steps, n];
    for (let go = 0; go < RIVERS; go++) {
      [steps, n] = [before, at];
      if (!(await deal(study.kind))) return null;
      if (await ask()) return { steps, n };
    }
    return null;
  }
  return (await ask()) ? { steps, n } : null;
}
const GIVES = new Set(["fold", "check"]);
/** Is every other kind of play wrong for this hand ("off": it gives up, "on": it goes on)? null where both are fine or something is not graded. `look`: lookOf() of habits.js. */
const sideOf = (look) => {
  const up = GIVES.has(look.best), others = Object.entries(look.marks).filter(([k]) => GIVES.has(k) !== up);
  return look.clear && others.length && others.every(([, m]) => m === false) ? (up ? "off" : "on") : null;
};
/** pick(looks): which of these hands may be dealt, [true or false], or null for any of them. Hands with one answer, that side first which came less often; now and then a hand as it comes. saw(look) counts what was dealt. */
export function bothSides(random = Math.random) {
  let lean = 0;
  return {
    pick(looks) {
      if (random() < 0.15) return null;
      const sides = looks.map(sideOf), first = lean > 0 || (!lean && random() < 0.5) ? "off" : "on";
      const s = [first, first === "on" ? "off" : "on"].find((x) => sides.includes(x));
      return s ? sides.map((x) => x === s) : null;
    },
    saw: (look) => void (lean += { on: 1, off: -1 }[sideOf(look)] || 0),
  };
}
/** `lesson`: {head, text} of the report where it has one for this kind of card. */
export function keepInMind({ street, way, line, side, who, foe, lesson }) {
  const me = side === "bet";
  const first = street > 2 ? (way === "x" ? (me ? `You checked the turn, so ${foe} does not expect many strong hands from you. Ask whether worse hands call before you bet.` : `${who} checked the turn and bets now. Some of those bets are bluffs that gave up on the turn, some are good hands that waited.`) : me ? `${foe} called the turn, so the weak hands are gone, and a middling hand is seldom called by worse.` : `${who} bet the turn and bets again. Compare your hand with the ones that bet for value, not with the whole range.`)
    : !SIZES[line] ? (me ? `Nobody bet the flop. ${foe} checks a second time, so think of the hands that would have bet by now.` : `Nobody bet the flop, so the bet can come from many hands.`)
    : me ? `${foe} called the flop, so many of its weakest hands are gone. Ask what your bet makes better hands fold or worse hands call.` : `${who} bets a second time. Hands that only just called the flop are the first to go.`;
  return `${first}${lesson ? ` And remember: ${lesson.head.replace(/^./, (c) => c.toLowerCase())}.` : ""}`;
}
