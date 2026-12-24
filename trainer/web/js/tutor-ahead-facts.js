// The rest of the hand, one thing changed and one opponent against more, in lines for Claude. Every figure comes from
// tutor-ahead.js, tutor-whatif.js and tutor-versus.js, so what the chat says is what the cards show. No page elements.
//
//   aheadFacts(d)       lines for the first message: only what is there at once, never a long solve
//   restOfHand(d, card) and oneChange(d, change)   the lookups, which solve what is missing
import { pct } from "./util.js";
import { parse, pretty } from "./cards.js";
import { actLabel, mainOf } from "./model.js";
import { MOVES, aheadExact, aheadOf } from "./tutor-ahead.js";
import { cardSay, sayChange } from "./tutor-ahead-card.js";
import { change, offers } from "./tutor-whatif.js";
import { versus, versusFacts } from "./tutor-versus.js";
import { roughness } from "./tutor-facts.js";

const PATIENCE = 90000;
/** Wait for a job, but no longer than PATIENCE. */
const patient = (job) => {
  let t;
  return Promise.race([job, new Promise((r) => (t = setTimeout(r, PATIENCE)))]).finally(() => clearTimeout(t));
};
const moves = `helps or hurts means at least ${Math.round(MOVES * 100)} points of its chance to win`;

export async function aheadFacts(d) {
  const out = [];
  const a = aheadOf(d);
  if (a && (await a.chances().catch(() => false))) {
    const s = await a.start();
    out.push(`The cards to come, ${s.said.toLowerCase()} (the solver's main play here is ${actLabel(d.acts[mainOf(d)], { pot: d.pot })}): the hand wins ${a.many > 2 ? "about " : ""}${pct(a.now)} now. ${a.lines().map((x) => x.text).join(" ")} (${moves}.)${a.solved ? ` ${aheadExact(a)}` : a.many > 2 ? ` How the ${a.street} is played there is not solved card by card, so give no number of streets.` : ` How many more bets the hand is worth has not been worked out yet: ask rest_of_hand first, or do not say it.`}`);
  }
  const l = await offers(d).catch(() => []);
  for (const id of ["kicker", "size", "suit"]) if (l.some((x) => x.id === id)) {
    const x = await change(d, id).catch(() => null);
    // Other suits that change nothing explain nothing, unless there is no other question to ask.
    if (x && !(id === "suit" && /^The answer stays/.test(x.verdict) && out.some((l) => l.startsWith("What if, ")))) out.push(`What if, ${x.title.toLowerCase()}: ${x.words} ${x.verdict}${x.moved ? ` ${x.moved.text}` : ""}`);
  }
  if (d.multi && (await versus(d).catch(() => null))?.own) out.push(...(await versusFacts(d))); // another pot is for the lookup, where it is asked about
  return out;
}

export async function restOfHand(d, card) {
  const a = aheadOf(d);
  if (!a || !(await a.chances())) return { result: "The app has no plan for the later cards of this hand: the solver mostly folds, all the money goes in, its answer is in doubt or the line is not solved further. Give no figures for those cards." };
  const c = card ? parse(String(card).trim())?.[0] : null;
  if (card && (c === undefined || c === null || !a.deck.includes(c))) throw new Error("That is no card that can still come. Write one like Th.");
  await patient(a.solve({ waited: true }));
  const s = await a.start();
  if (c !== null) return { card: pretty(c), after: s.said, says: cardSay(a, c) };
  return { after: s.said, wins_now: pct(a.now), plan: a.lines().map((x) => x.text), note: `${moves[0].toUpperCase()}${moves.slice(1)}. ${aheadExact(a)} ${d.multi ? "" : roughness(d)}`.trim(), ...(!a.solved && a.many === 2 && { unfinished: "Not every card was solved in time, so no number of streets is known. Say so." }) };
}

export async function oneChange(d, id) {
  if (id === "player") {
    const v = await versus(d);
    if (!v) return { result: "No flop is stored both with one opponent and with more." };
    return { ...(v.note && { careful: v.note }), measured: v.lines.map((x) => x.text), how_sure: v.exact };
  }
  if (!(await offers(d)).some((x) => x.id === id)) return { result: "That cannot be changed fairly here: the solver has no such other hand, size or spot. Say so and do not guess the answer." };
  return { result: sayChange(await change(d, id)) };
}
