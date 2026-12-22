// The instant explanation under every answer, worked out on the device from solver data. No Claude, no page.
//
//   why(d, i)   {lines, lead, tip}: at most four short reasons, which of them says most, and one idea for other hands
//   quiz(d)     one question to think about first: {q, options, right, after}, or null
//   hint(d)     something to look at before answering; it never names an action
import { bb, pct, sum } from "./util.js";
import { COMBOS, classSize, rank, read, texture } from "./cards.js";
import { isAggro } from "./model.js";
import { explain, odds, villainOf } from "./drills.js";
import { rangeMakeup } from "./tutor-facts.js";

const node = (d) => (d.view && typeof d.view.at === "function" && d.view.reach ? d.view : null);
const mainOf = (q) => q.indexOf(Math.max(...q));
const last = (d) => node(d)?.player === 1; // acts after the opponent on every later street

/** Shares of both ranges that are strong (two pair or better) or good (top pair, overpair), kept on the decision. */
export function strengths(d) {
  const v = node(d);
  if (!v || !d.board.length) return null;
  return (d.power ??= [v.player, 1 - v.player].map((p) => {
    const m = rangeMakeup(v.reach[p], d.board);
    const of = (f) => sum(m.list.filter(f).map((x) => x.share));
    return { strong: of((x) => x.group >= 5), good: of((x) => x.group === 4), draws: m.draws };
  }));
}
/** How the player's own two cards change what the opponent can hold: {before, after} shares of strong hands. */
export function blocking(d) {
  const v = node(d);
  if (!v || !d.board.length) return null;
  const mine = d.proxy || d.hero.cards;
  const t = { all: 0, strong: 0, all2: 0, strong2: 0 };
  v.reach[1 - v.player].forEach((w, c) => {
    if (w < 0.002 || COMBOS[c].some((x) => d.board.includes(x))) return;
    const s = read(COMBOS[c], d.board).group >= 5;
    t.all += w;
    if (s) t.strong += w;
    if (COMBOS[c].some((x) => mine.includes(x))) return;
    t.all2 += w;
    if (s) t.strong2 += w;
  });
  return t.all && t.all2 && t.strong ? { before: t.strong / t.all, after: t.strong2 / t.all2 } : null;
}

const raisesIn = (d) => (d.view?.log || []).filter((l) => isAggro(l.a)).length;
const seatShare = (r) => sum(Array.from(r, (w, k) => w * classSize(k))) / 1326;

/** Reasons beyond the numbers: whose range is stronger, what the cards block, who acts last, how deep it is. */
function reasons(d) {
  const o = villainOf(d);
  const best = d.acts[mainOf(d.freq)];
  const out = [];
  const cards = d.proxy || d.hero.cards;
  if (!d.street) {
    const aces = cards.filter((c) => rank(c) === 12).length;
    const kings = cards.filter((c) => rank(c) === 11).length;
    if (o) out.push([3, `${o.name} gets here with ${pct(seatShare(o.reach))} of hands.`]);
    if (o?.raised && aces === 1 && !kings && isAggro(best)) out.push([4, "Your ace leaves 3 ways to hold AA instead of 6, and 12 ways to hold AK instead of 16."]);
    const log = d.view?.log || [];
    if (!log.some((l) => l.a.t !== "f")) {
      const left = d.seats.filter((s, i) => !s.folded && i !== d.hero.seat).length;
      out.push([3, `${left} ${left === 1 ? "player" : "players"} still to act. The fewer there are, the more hands can open.`]);
    }
    return out;
  }
  const v = node(d);
  if (!v || !o) return out;
  const [me, he] = strengths(d);
  const gap = me.strong - he.strong;
  const m = v.mix;
  const passive = m ? sum(m.filter((_, i) => !isAggro(v.acts[i]))) : null;
  if (Math.abs(gap) > 0.02 && Math.max(me.strong, he.strong) > 1.25 * Math.min(me.strong, he.strong)) out.push([gap > 0 === isAggro(best) ? 4 : 2, `${gap > 0 ? "You have" : `${o.name} has`} more of the strongest hands: two pair or better is ${pct(gap > 0 ? me.strong : he.strong)} of ${gap > 0 ? "your range" : "that range"}, against ${pct(gap > 0 ? he.strong : me.strong)}.`]);
  if (d.toCall < 0.01 && passive !== null && (passive > 0.8 || passive < 0.35)) out.push([passive > 0.8 === !isAggro(best) ? 3.5 : 1, passive > 0.8 ? `Your whole range checks ${pct(passive)} of the time here.` : `Your whole range bets ${pct(1 - passive)} of the time here.`]);
  const b = blocking(d);
  const mineNow = read(cards, d.board);
  if (b && b.before > 0.04 && mineNow.group < 5 && (d.toCall > 0 || isAggro(best) || d.street === 3)) {
    const r = b.after / b.before;
    if (r < 0.87) out.push([4.5, `Your cards block some of the best hands: ${o.name} holds two pair or better ${pct(b.after)} of the time instead of ${pct(b.before)}.`]);
    else if (r > 1.13 && d.toCall > 0) out.push([2.5, `Your cards block weaker hands more than strong ones: ${o.name} holds two pair or better ${pct(b.after)} of the time, up from ${pct(b.before)}.`]);
  }
  const behind = Math.min(...d.seats.filter((s) => !s.folded).map((s) => s.stack));
  if (behind > 0.01 && behind / d.pot < 1.2) out.push([3, `Stacks are short: ${bb(behind)} bb behind with ${bb(d.pot)} bb in the pot, so good pairs can play for everything more easily.`]);
  else if (d.street < 3) out.push([1.5, last(d) ? "You act last on every later street, which makes calling and taking a free card worth more." : "You act first on every later street, so your hand wins a little less than its equity says."]);
  return out;
}

/** One idea to carry over. Conditional on purpose: solvers contradict most flat rules. */
export function tip(d) {
  const best = d.acts[mainOf(d.freq)];
  const mixed = Math.max(...d.freq) < 0.7;
  if (!d.street) {
    const n = raisesIn(d);
    const big = d.hero.seat === 1;
    if (!n && (d.view?.log || []).some((l) => l.a.t === "c")) return "Against limpers, raise hands that play well against one caller, and count how many players can still wake up behind you.";
    if (!n) return "When everyone folds to you, position decides most of it: start tight in the early seats and widen towards the button.";
    if (n === 1 && big) return "In the big blind you already have a chip in and nobody left behind you. Work out the price first, then ask how well the hand plays after the flop.";
    if (n === 1) return "Facing a raise, look at the raiser's seat before your cards. The same hand can be a reraise against the button and a fold against the first seat.";
    if (n === 2) return "Against a 3-bet, hands that keep good equity when called (pairs, suited broadways) hold up better than offsuit hands with one big card.";
    return "In big preflop pots, ask which hands put in this much money. Blockers to aces and kings matter more than how pretty the hand is.";
  }
  const made = read(d.proxy || d.hero.cards, d.board);
  const draw = made.group < 5 && made.draws.some((x) => x.k !== "backdoor");
  if (d.toCall > 0) {
    if (d.street === 3) return "On the river there are no more cards to come: compare the price with how often you are shown a bluff, and prefer to call with hands that do not block the bluffs.";
    if (draw) return isAggro(best) ? "A draw can raise when folds are likely and it still has outs when called. Without both, take the price or let it go." : "With a draw, add up the price, the cards that help, and what you can win when they come.";
    if (made.group >= 5) return "With a strong hand, raise when worse hands can pay. When the board gives few worse hands a reason to continue, calling keeps the bluffs in.";
    if (made.group >= 2) return "With a middling pair the size of the bet does the talking: the bigger it is, the fewer of these hands can carry on.";
    return "Before folding a hand that missed, check for overcards and backdoor draws. They are what separates a close call from an easy fold.";
  }
  if (isAggro(best)) {
    if (made.group >= 4) return "When you bet for value, name the worse hands that call. If you can name plenty, bet, and size it by how strong they are.";
    if (draw) return "Good bluffs have a way to improve. Draws and overcards bet more happily than hands that need a fold every time.";
    return "Small bets work with a wide range on boards that favour you. Larger ones need a sharper split between strong hands and bluffs.";
  }
  if (mixed) return "When the solver mixes, both choices are fine for the money. What matters is not doing one of them every time.";
  if (made.group >= 4) return "Checking a good hand is not giving up. It keeps weaker hands in the pot and protects the rest of your checks.";
  return last(d) ? "Checking back takes a free card. Do it with hands that have something to gain from seeing one." : "Out of position, checking is the usual start. It is not weakness, it lets the player with more information speak first.";
}

export function why(d, i) {
  if (d.multi) return d.multi.why(i);
  const base = explain(d, i);
  const more = reasons(d).sort((a, b) => b[0] - a[0]).filter((x) => x[0] >= 2).slice(0, 2);
  // The first line repeats what the action tiles show already, so it leads only when there is nothing else.
  const lead = more[0]?.[0] >= 4 ? base.length : Math.min(1, base.length - 1);
  return { lines: [...base, ...more.map((x) => x[1])], lead, tip: tip(d) };
}

/* ---------- a question first ---------- */

const hash = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const near = (x, list) => list.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));

export function quiz(d) {
  const o = villainOf(d);
  const pool = [];
  const price = odds(d);
  if (price && price.need > 0.05) {
    const x = Math.round(price.need * 100);
    // The right one is not always in the middle.
    const sets = [[14, 28], [-14, 14], [-28, -14]].filter((l) => x + l[0] > 4);
    const options = [x, ...sets[hash(d.key + x) % sets.length].map((y) => x + y)].sort((a, b) => a - b);
    pool.push({ q: `It costs ${bb(d.toCall)} bb to win ${bb(price.win)}. How often must a call win to break even?`, options: options.map((y) => y + "%"), right: options.indexOf(x), after: `${bb(d.toCall)} out of a final pot of ${bb(price.win + d.toCall)} is ${x}%, before any later betting.` });
  }
  const s = strengths(d);
  if (s && o) {
    const [a, b] = [s[0].strong, s[1].strong];
    const even = Math.max(a, b) < 1.25 * Math.min(a, b) || Math.abs(a - b) < 0.02;
    pool.push({ q: "Who has more strong hands here, two pair or better?", options: ["You", o.name, "About even"], right: even ? 2 : a > b ? 0 : 1, after: `Two pair or better is ${pct(a)} of your range and ${pct(b)} of ${o.name}'s.` });
    if (d.eq?.range) {
      const e = d.eq.range;
      pool.push({ q: "Whose whole range is ahead on average?", options: ["Yours", `${o.name}'s`, "About even"], right: Math.abs(e - 0.5) < 0.02 ? 2 : e > 0.5 ? 0 : 1, after: `Your range has ${pct(e)} equity and ${o.name}'s has ${pct(1 - e)}.` });
    }
  }
  if (!d.street && o) {
    const x = seatShare(o.reach);
    const options = [0.05, 0.15, 0.25, 0.4, 0.6, 0.8];
    const r = near(x, options);
    const k = Math.min(Math.max(0, options.indexOf(r) - 1), options.length - 3);
    pool.push({ q: `Roughly how many hands does ${o.name} play this way?`, options: options.slice(k, k + 3).map((y) => pct(y)), right: options.indexOf(r) - k, after: `${o.name} gets here with ${pct(x)} of hands.` });
  }
  return pool.length ? pool[hash(d.key + d.hero.cards) % pool.length] : null;
}

/* ---------- before answering ---------- */

export function hint(d) {
  if (d.multi) return d.multi.hint();
  const o = villainOf(d);
  const p = odds(d);
  if (!d.street) {
    const n = raisesIn(d);
    if (!n) return "Count the players still to act, then ask how often one of them holds something better.";
    return `${o ? `${o.name} gets here with ${pct(seatShare(o.reach))} of hands. ` : ""}${p ? `A call would need ${pct(p.need)} equity. ` : ""}Does your hand play well against that range, and will you act first or last after the flop?`;
  }
  const s = strengths(d);
  const t = texture(d.board).join(", ");
  const made = read(d.hero.cards, d.board);
  const lead = `The board is ${t}, and you have ${made.label}.`;
  if (p) return `${lead} A call needs ${pct(p.need)} equity. Which worse hands and draws would ${o.name} bet like this, and which better ones?`;
  return `${lead} ${s && Math.abs(s[0].strong - s[1].strong) > 0.02 ? `Think about who can hold two pair or better on this board.` : "Neither range has many more strong hands than the other."} If you bet, which worse hands call and which better ones fold?`;
}
