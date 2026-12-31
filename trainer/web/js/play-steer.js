// Which hands a table deals. "Hands that can be judged" keeps the bots, before the flop, to pots the solver covers: one raise and one caller, from
// seats whose ranges the charts know, and a flop out of the solved ones. A special table goes further and brings up one situation in every hand.
// Only cards nobody has seen are ever changed, and never by what the player holds, so nothing about a hand can be read from it. What is
// graded, and how, does not change: a hand that leaves those pots by the player's own doing is told to be not judged, as at any table.
//
//   TABLES              the special tables: {id: {name, text}}
//   buttonFor(id, n)    where the button stands so that the player gets the seat of that table, or null for going round
//   planOf(cfg, random) what is settled when the hand is dealt (kept with the hand)
//   steered(g, seat, ask)     a bot's action before the flop as a word, or null for "as it likes". `ask`: {bot(kind), chart(line), guess(line)}
//   dealHero(g, ask)          the 3-bet table deals the player a hand to raise with
//   pickFlop(h, index)        puts a solved flop on the table; call it when the flop has just come
//   flopSizes(h, lib)         the bets the stored flop holds at this point, for the player's buttons: [chips]
//   flopWord(h, lib, t)       a bot's action kept to what the stored flop has an answer for
import { classOf, parse } from "./cards.js";
import { RARE, SEATS, isAggro } from "./model.js";
import { alive, inBB, publicLog } from "./dealer.js";
import { closest, matchFlop, walkFlop } from "./playbot.js";
import { bigNow } from "./seats.js";

export const TABLES = {
  bb: { name: "Big blind against late raises", text: "You are always in the big blind, and the cutoff, the button or the small blind raises.", least: 3 },
  button: { name: "On the button", text: "You are always on the button.", least: 3 },
  threebet: { name: "3-bet pots", text: "Somebody raises again before the flop whenever it can be brought about. You are dealt hands to raise with, so that first raise is not graded.", least: 3 },
};
export const JUDGED = "Before the flop the others keep to one raise and one caller, and flops come from the ones we have solved. So you see fewer limps and big pots of many players than at a real table.";

export const buttonFor = (id, n) => (id === "bb" ? n - 2 : id === "button" ? 0 : null);
export const planOf = (cfg, random = Math.random) => (cfg.judged || cfg.only ? { ...(cfg.only && { only: cfg.only }), a: random(), b: random() } : null);

const pre = (h) => h.log.filter((e) => e.street === 0);
const of = (list, x) => list[Math.min(list.length - 1, Math.floor(x * list.length))];
/** Seats in the order they act before the flop. */
const turns = (n) => (n === 2 ? [1, 0] : Array.from({ length: n }, (_, i) => (i + 2) % n));

/** Cards nobody holds and that are not to come. */
const free = (h) => {
  const used = new Set([...h.holes.flat(), ...h.deck]);
  return Array.from({ length: 52 }, (_, c) => c).filter((c) => !used.has(c));
};
/** Two other cards for a seat, out of the unseen ones. */
function redraw(h, seat, random) {
  const l = [...free(h), ...h.holes[seat]];
  const take = () => l.splice(Math.floor(random() * l.length), 1)[0];
  h.holes[seat] = [take(), take()];
}

/** Who raises first at the special tables: a late seat against the big blind, and half the time somebody before the player where 3-bet pots are wanted. */
export function opener(g) {
  const { plan, h, hero } = g;
  if (plan.only === "bb") return of(turns(h.n).filter((p) => p === 0 || p >= h.n - 2).filter((p) => p !== hero), plan.a);
  if (plan.only !== "threebet") return null;
  const order = turns(h.n);
  const before = order.slice(Math.max(0, h.n - 6), order.indexOf(hero));
  return before.length && (plan.a < 0.5 || hero === 1) ? of(before, plan.b) : null;
}

/** Asks until the seat holds a hand that does what is wanted. Its cards are unseen, so this deals from the hands that do it. */
async function until(g, seat, want, ask, random, most = 150) {
  for (let k = 0; k < most; k++) {
    if (k) redraw(g.h, seat, random);
    const t = await ask();
    if (want(t)) return t;
  }
  return null;
}

export async function steered(g, seat, ask, random = Math.random) {
  const { h, hero, plan, kinds } = g;
  if (!plan || h.street || h.folded[hero]) return null;
  const line = publicLog(h);
  const log = pre(h);
  const only = plan.only;
  const calm = (t) => (h.cur > h.bet[seat] ? "f" : t === "f" ? "x" : t); // out of the way; nobody folds for free
  if (h.n > 6 && !bigNow() && turns(h.n).indexOf(seat) < h.n - 6) return calm("x");
  const ups = log.filter((e) => e.t === "r");
  const last = ups.at(-1);
  const inside = alive(h).filter((p) => p !== seat && log.some((e) => e.p === p && (e.t === "r" || e.t === "c")));
  /** The raise the charts have at this point: another size would lead out of the solved pots. */
  const raise = async () => {
    const a = (await ask.chart(line)).acts?.find((x) => x.t === "r" && !x.allin);
    return a ? `r${a.to}` : "f";
  };
  const solid = () => ask.bot("balanced");

  if (!last) {
    if (h.cur <= h.bet[seat]) return null; // the big blind behind a limp
    if (only === "bb" || (only === "threebet" && opener(g) !== null)) return seat === opener(g) && (await until(g, seat, (t) => t[0] === "r", solid, random)) ? raise() : calm("x");
    if (only === "threebet" && !log.some((e) => e.p === hero)) return calm("x"); // folded to the player
    const t = await solid();
    return t[0] === "r" ? raise() : calm("x"); // no limps: hardly a flop of theirs is solved
  }
  const waits = last.p !== hero && !h.log.slice(h.log.lastIndexOf(last) + 1).some((e) => e.p === hero);
  if (only === "threebet" && ups.length === 1 && last.p === hero && inside.length === 1) {
    const list = turns(h.n);
    const behind = list.slice(list.indexOf(hero) + 1);
    return seat === of(behind, plan.b) && (await until(g, seat, (t) => t[0] === "r", solid, random)) ? raise() : calm("x");
  }
  if (only === "threebet" && ups.length === 2 && last.p === hero && ups[0].p === seat) return (await until(g, seat, (t) => t === "c", solid, random)) || null;
  if (inside.length !== 1 || (only && waits && ups.length === 1)) return calm("x");
  const t = await ask.bot(kinds[seat]);
  if (t[0] === "r") return raise();
  if (t !== "c") return t;
  // One caller, and it may be the player. A call from a seat where the charts have none would leave its range a guess.
  return (waits && !inside.includes(hero)) || (await ask.guess([...line, "c"])) ? calm("x") : "c";
}

/** At the table for 3-bet pots: a hand the solver raises at least now and then, where the player will be first in or face the one raise. */
export async function dealHero(g, ask, random = Math.random) {
  const { h, hero, plan } = g;
  if (plan?.only !== "threebet") return;
  const up = opener(g);
  const order = turns(h.n);
  if (up === null && hero === 1) return;
  const line = [];
  for (const p of order.slice(0, order.indexOf(hero))) {
    if (p !== up) line.push("f");
    else line.push(`r${(await ask.chart(line)).acts?.find((x) => x.t === "r" && !x.allin)?.to ?? 2.5}`);
  }
  const pf = await ask.chart(line);
  const at = pf.acts?.map((a, i) => (a.t === "r" ? i : -1)).filter((i) => i >= 0) || [];
  const share = () => at.reduce((s, i) => s + (pf.grid?.[classOf(...h.holes[hero])]?.[i] || 0), 0);
  for (let k = 0; k < 400 && share() < 0.25; k++) redraw(h, hero, random);
}
/** The first raise at that table is no question: the hand was dealt to raise with. */
export const given = (g, x) => g.plan?.only === "threebet" && !x.street && !g.h.log.slice(0, x.at).some((e) => e.p === g.hero);
export const GIVEN = "Not graded: at this table you are dealt a hand to raise with, so this is no real question.";

/** The solved flops of this very pot, each as likely as it is to come. False where there is none, and the flop that came stays. */
export function pickFlop(h, index, random = Math.random) {
  if (h.street !== 1 || h.done || h.board.length !== 3 || h.log.some((e) => e.street > 0)) return false;
  const live = alive(h);
  if (live.length !== 2) return false;
  const fit = index.filter((e) => { const m = matchFlop({ ...h, board: parse(e.board) }, [e]); return m && !m.near; });
  if (!fit.length) return false;
  const held = new Set(live.flatMap((p) => h.holes[p]));
  const all = fit.reduce((s, e) => s + (e.w || 1), 0);
  for (let k = 0; k < 60; k++) {
    let t = random() * all;
    const e = fit.find((x) => (t -= x.w || 1) < 0) || fit.at(-1);
    const suits = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [suits[i], suits[j]] = [suits[j], suits[i]]; }
    const flop = parse(e.board).map((c) => (c & ~3) | suits[c & 3]);
    // The two hands in the pot are what they are, so a flop with one of their cards cannot come.
    if (flop.some((c) => held.has(c))) continue;
    // Cards of those who folded, and the ones to come, give way.
    const gone = new Set(flop);
    const rest = free(h).filter((c) => !gone.has(c));
    const other = () => rest.splice(Math.floor(random() * rest.length), 1)[0];
    h.holes.forEach((two, p) => { if (!live.includes(p)) h.holes[p] = two.map((c) => (gone.has(c) ? other() : c)); });
    h.deck = [...flop, ...h.deck.slice(3).map((c) => (gone.has(c) ? other() : c))];
    h.board = h.deck.slice(0, 3);
    return true;
  }
  return false;
}
/* ---------- betting on a solved flop ---------- */

/** Every flop is stored with bets of 33%, 75% and 130% of the pot. Half the pot lies too far from all of them to be graded, so these are what is offered. */
export async function flopSizes(h, lib) {
  if (!lib || h.street !== 1) return [];
  const w = await walkFlop(h, lib.m, lib.tree).catch(() => null);
  return w?.v ? w.v.acts.filter((a) => isAggro(a) && !a.allin).map((a) => Math.round(a.to * w.scale * 100)) : [];
}
/**
 * The bot does what it would do, in the nearest size that is stored. Where hardly any hand of the solver does that, nothing after it could be graded:
 * then it checks or calls. A fold stays a fold. `t` and the answer are words ("x", "b4.5").
 */
export async function flopWord(h, lib, t) {
  if (!lib || h.street !== 1 || t === "f") return t;
  const w = await walkFlop(h, lib.m, lib.tree).catch(() => null);
  if (!w?.v) return t;
  const { acts } = w.v;
  const last = w.seen.at(-1);
  const steps = last ? [...last.steps, last.i] : [];
  const i = closest(acts, t.length > 1 ? t[0] + parseFloat(t.slice(1)) / w.scale : t, Infinity);
  const known = async (k) => k >= 0 && (w.v.next(k) !== "node" || !((await lib.tree.node([...steps, k])).rare < RARE));
  if (await known(i).catch(() => false)) return acts[i].allin ? "r9999" : acts[i].to === undefined ? acts[i].t : acts[i].t + Math.round(acts[i].to * w.scale * 100) / 100;
  return acts.some((a) => a.t === "x") ? "x" : "c";
}

/** "BB" for the seat a table gives, or "". */
export const seatName = (id, n) => { const b = buttonFor(id, n); return b === null ? "" : SEATS[n][(2 * n - b - 1) % n]; };
export const stacksOf = (h) => ({ stacks: h.start.map(inBB) });
