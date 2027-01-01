// After a flop answer: which cards on the turn help the player's hand and which hurt it. Counted from the cards and the hands the other player still has; no turn is solved for it, and it says nothing about what to do then. No page.
//
//   turnCards(d)  -> {foe, groups: [{key, name, n, by}], good: [group], bad: [group]} or null; `by`: how much more often the hand wins after such a card than now, against the hands that are still in
//   turnLine(x)   -> the same in a sentence or two, or ""
//
// "Still in" means: after the solver's own play here. After a call, every hand that bets; after a check, every hand; after a bet or raise, the hands that call it. Nothing is said after a fold or where the line is rough.
import { COMBOS, name, rank, read, suit } from "./cards.js";
import { doubtful, isAggro, mainOf } from "./model.js";
import { equity } from "./engine.js";
import { RANK } from "./plain.js";
import { meet } from "./because.js";
import { sum } from "./util.js";

/** A kind of card is named when the hand wins so much more, or so much less, often after it, and when nearly all its cards say the same. `most`: where half the deck is bad there is no card to watch for. */
export const SAYS = { good: 0.12, bad: 0.08, alike: 0.8, worse: 0.04, flushes: 0.15, most: 24 };
const SUITS = ["club", "diamond", "heart", "spade"];
const an = (w) => `${/^(ace|eight)/.test(w) ? "an" : "a"} ${w}`;
const one = (r) => an(RANK[r]);

/** What a card does for the eye: {key, name}. The first that fits counts. */
function kindOfCard(d, c, now) {
  const mine = d.hero.cards;
  const r = read(mine, [...d.board, c]);
  if (r.cat === "flush" && now.cat !== "flush" && mine.some((x) => suit(x) === suit(c))) return { key: `f${suit(c)}`, makes: "flush", name: an(SUITS[suit(c)]) };
  if (r.cat === "straight" && now.cat !== "straight") return { key: `t${rank(c)}`, makes: "straight", name: one(rank(c)) };
  if (mine.some((x) => rank(x) === rank(c))) return { key: `r${rank(c)}`, name: one(rank(c)) };
  if (d.board.filter((x) => suit(x) === suit(c)).length === 2 && !mine.some((x) => suit(x) === suit(c))) return { key: `s${suit(c)}`, third: suit(c), name: `a third ${SUITS[suit(c)]}` };
  if (d.board.some((x) => rank(x) === rank(c))) return { key: `b${rank(c)}`, name: `another ${RANK[rank(c)]}` };
  const pair = mine[0] >> 2 === mine[1] >> 2 ? rank(mine[0]) : Math.max(-1, ...mine.map(rank).filter((x) => d.board.some((y) => rank(y) === x)));
  if (pair >= 0 && rank(c) > pair) return { key: "over", name: pair === 11 ? "an ace" : `a card higher than your ${RANK[pair]}${pair === 4 ? "es" : "s"}` };
  return { key: "rest", name: "" };
}

export async function turnCards(d) {
  const top = d.freq ? mainOf(d) : -1;
  const a = d.acts?.[top];
  if (d.street !== 1 || d.multi || d.proxy || d.rough || d.marks || !a || a.t === "f" || a.allin || doubtful(d, top)) return null;
  const m = await meet(d);
  if (!m) return null;
  const them = (isAggro(a) ? m.bets[top]?.calls : m.theirs)?.filter(([, w]) => w > 0.002);
  if (!them?.length) return null;
  const mine = d.hero.cards;
  const hand = COMBOS.findIndex((h) => h.every((x) => mine.includes(x)));
  const wins = async (board, l) => 1 - (await equity({ a: l, b: [[hand, 1]], board: board.map(name).join("") })).equity;
  const now = await wins(d.board, them);
  const was = read(mine, d.board);
  const by = new Map();
  for (let c = 0; c < 52; c++) {
    if (d.board.includes(c) || mine.includes(c)) continue;
    const l = them.filter(([x]) => !COMBOS[x].includes(c));
    if (!l.length) continue;
    const k = kindOfCard(d, c, was);
    if (!by.has(k.key)) by.set(k.key, { ...k, l: [] });
    // A card the other player often holds comes less often.
    by.get(k.key).l.push([(await wins([...d.board, c], l)) - now, sum(l.map(([, w]) => w))]);
  }
  const groups = [...by.values()].map(({ l, ...g }) => ({ ...g, n: l.length, by: sum(l.map(([x, w]) => x * w)) / sum(l.map(([, w]) => w)), up: l.filter(([x]) => x > 0).length / l.length }));
  const named = groups.filter((g) => g.name);
  const rest = groups.find((g) => !g.name)?.by ?? 0;
  const pocket = rank(mine[0]) === rank(mine[1]); // two cards of 47 make a set: everybody knows, and they seldom come
  const good = named.filter((g) => g.by >= SAYS.good && g.up >= SAYS.alike && !(pocket && g.key === `r${rank(mine[0])}`)).sort((p, q) => q.n - p.n || q.by - p.by);
  // Where every card that misses is bad, one of them is no card to watch for.
  const bad = named.filter((g) => g.n <= SAYS.most && g.by <= -SAYS.bad && g.by <= rest - SAYS.worse && 1 - g.up >= SAYS.alike).sort((p, q) => q.n - p.n || p.by - q.by);
  const all = sum(them.map(([, w]) => w));
  const flushes = (s) => sum(them.filter(([x]) => COMBOS[x].every((c) => suit(c) === s)).map(([, w]) => w)) / all;
  return { foe: m.foe, now, groups, good, bad: bad.map((g) => ({ ...g, ...(g.third !== undefined && { flushes: flushes(g.third) }) })) };
}

const or = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} or ${l.at(-1)}`);
/** `said`: the reason on the page. What it has told of the next card already is not told again. */
export function turnLine(x, said = "") {
  if (!x) return "";
  const names = (l) => or(l.map((g) => g.name));
  const [flush, straight, other] = [x.good.filter((g) => g.makes === "flush"), x.good.filter((g) => g.makes === "straight"), x.good.filter((g) => !g.makes)];
  const want = [flush.length && `${names(flush)} for the flush`, straight.length && `${names(straight)} for the straight`, other.length && names(other)].filter(Boolean);
  const bad = /Watch the next card/.test(said) ? [] : x.bad.slice(0, 2);
  const draws = bad.length === 1 && bad[0].flushes >= SAYS.flushes;
  return [want.length && `You want ${want.length > 2 ? `${want.slice(0, -1).join(", ")}, or ${want.at(-1)}` : want.join(", or ")}.`, bad.length && `${((t) => t[0].toUpperCase() + t.slice(1))(names(bad))} ${draws ? `is bad for you: some of ${x.foe}'s hands are flush draws` : "is bad for you"}.`].filter(Boolean).join(" ");
}
