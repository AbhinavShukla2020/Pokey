// What the third player changes about a call on the flop or turn: the hand's chances against the one who bet alone, beside those against everybody
// (`hand.eq` of the stored pot). No page. Worked out once a decision, kept as d.multi.alone.
//
//   await alone(d)   {name, eq} or null: against the hands the player who bet or raised last can hold here, with the cards still to come
//   crowded(d)       "price": that alone would be enough for the price, and against all of them it is not. "less": enough either way, but clearly less often. "" else
import { COMBOS, combo, name } from "./cards.js";
import { equity } from "./engine.js";
import { isAggro, price } from "./model.js";

/** Room on both sides of the price: the figures against several players are dealt, and off by two points at times. */
const ROOM = 0.03;
const CLEAR = 0.12;

export async function alone(d) {
  if (!d.multi || d.multi.alone !== undefined) return d.multi?.alone ?? null;
  const v = d.multi.node;
  const at = v.path.map((_, j) => v.from.node(v.k, v.path.slice(0, j)));
  const j = at.findLastIndex((x, y) => isAggro(x.acts[v.path[y]]));
  if (!(d.toCall > 0) || d.street > 2 || j < 0 || v.live.length < 3 || d.multi.hand.eq === null) return (d.multi.alone = null);
  const out = [...d.hero.cards, ...d.board];
  const list = [...v.reach[at[j].p]].map((w, c) => [c, w]).filter(([c, w]) => w > 5e-4 && !COMBOS[c].some((x) => out.includes(x)));
  try {
    const r = list.length && (await equity({ a: [[combo(...d.hero.cards), 1]], b: list, board: d.board.map(name).join("") }));
    return (d.multi.alone = r ? { name: v.from.names[at[j].p], eq: r.equity } : null);
  } catch {
    return (d.multi.alone = null);
  }
}
export function crowded(d) {
  const x = d.multi?.alone;
  if (!x) return "";
  const { need } = price(d);
  const { eq } = d.multi.hand;
  return x.eq >= need + ROOM && eq <= need - ROOM ? "price" : eq >= need + ROOM && x.eq - eq >= CLEAR ? "less" : "";
}
