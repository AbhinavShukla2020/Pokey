// Hands at the table with several players in, for prompts about spots nobody has solved.
import { cards as C, load, model } from "./app.mjs";

const { deal, act, fromToken, publicLog } = await load("dealer.js");
const { bb } = await load("util.js");
const why = await load("tutor-why.js").catch(() => null);

/** A hand at the table, dealt from a plan, up to the player's decision. */
export function table(h) {
  const n = 6;
  const hero = C.parse(h.cards);
  const board = C.parse(h.board);
  const rest = Array.from({ length: 52 }, (_, i) => i).filter((c) => !hero.includes(c) && !board.includes(c));
  const deck = Array(17).fill(null);
  deck[2 * h.hero] = hero[0];
  deck[2 * h.hero + 1] = hero[1];
  board.forEach((c, i) => (deck[12 + i] = c));
  for (let i = 0; i < deck.length; i++) deck[i] ??= rest.shift();
  const s = deal(Array(n).fill(10000), { deck });
  for (const t of `${h.acts} ${h.then}`.trim().split(/\s+/)) act(s, fromToken(s, t));
  if (s.toAct !== h.hero) throw new Error("the plan does not end at the player: " + s.toAct);
  return s;
}

/** The same facts play.js hands over for a decision that could not be graded. */
export async function spot(x, h) {
  const a = x.did.length > 1 ? { t: x.did[0], to: parseFloat(x.did.slice(1)) } : { t: x.did };
  const says = model.actLabel(a);
  const plain = [
    `Spot: ${x.d.title}. All amounts in big blinds.`, `The player holds ${C.prettyAll(x.d.hero.cards)} in ${x.d.seats[x.d.hero.seat].name}.`,
    `Action so far: ${x.d.history.join("; ")}.`, `Pot ${bb(x.d.pot)}, ${bb(x.d.toCall)} to call.`, `The player chose: ${says}.`,
    `No solver answer exists for this decision (${x.why}) so any advice here is judgement, not a solution.`];
  return why?.openFacts ? [...plain, ...(await why.openFacts(x.d, { stacks: h.start.map((s) => s / 100), log: publicLog(h, x.at) }))] : plain;
}
