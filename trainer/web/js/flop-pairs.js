// "Same hand, other flop": the same two cards in the same pot against the same bet, on two stored flops. Mostly the right play turns around from one
// to the other, and there is one reason for it. No page.
//
//   pairOf(opt)          -> [first, second]: two decisions as Practice deals them. first.begins: the second follows at once. second.pair = {first, same, code, text, rule}
//   partsOf(d)           -> what a call keeps of the pot, taken apart: how often the hand is ahead, holds, catches up, and what later bets change
//   reasonFor(on, off)   -> the one reason why a hand goes on here and is folded there, or null: then the pair is not dealt
//   sameFor(a, b)        -> why it plays alike on two flops, or null
//
// The hand has to read the same on both flops (same pair, same kicker, same draws): what changes is the flop and what the other player bets on it, not
// what anybody can see in their own cards. Both decisions are graded and stored like any other. In some of the pairs nothing turns around, or
// "the opposite of last time" would always be right.
import { COMBOS, CLASS, className, face, parse, rank, read } from "./cards.js";
import { counts, doubtful, grade, mainOf, seatsOf } from "./model.js";
import { meet } from "./because.js";
import { own, verb } from "./plain.js";
import { flops, hardnessOf, makeup, replay, sureEntry, tableNow, unseen } from "./drills.js";
import { byShare, recolour, tellAt } from "./flop-pool.js";
import { openFlop } from "./tree.js";
import { jobsOf, load } from "./hands.js";
import { kindOn } from "./range-score.js";
import { lookOf } from "./habits.js";
import { onlySure } from "./trust.js";
import { sum } from "./util.js";

/** How many of the pairs turn around. */
export const FLIPS = 0.6;
/** A kind of hand is looked for on a flop where so much of it is wrong to fold, or wrong to go on with. */
const ENOUGH = 0.2;
/** How often each pot is dealt, about as often as it comes up. The raiser's answer to a check-raise is rarer than the answer to a bet. */
const POT = { "btn-bb": 1, "co-bb": 0.9, "hj-bb": 0.8, "utg-bb": 0.7 };
const RAISED = 0.4;
/** So many flops have to come before the same three ranks begin or end a pair again: more than a week of a player who sees thirty a day. */
const RANKS_REST = 220;
const one = (l, w, random) => {
  let t = random() * sum(l.map(w));
  return l.find((x) => (t -= w(x)) < 0) || l.at(-1);
};

/* ---------- which side is right ---------- */

/** "on": the fold is graded wrong and the solver goes on. "off": it folds and everything else is graded wrong. "" where neither is sure. */
export function sideOf(d) {
  const g = d.acts.map((_, i) => grade(d, i));
  if (!g.every((x, i) => counts(x) || (d.acts[i].t !== "f" && i !== mainOf(d)))) return "";
  const fold = d.acts.findIndex((a) => a.t === "f");
  const best = mainOf(d);
  if (fold < 0 || g[best].score < 100 || doubtful(d, best)) return "";
  if (best === fold) return g.every((x, i) => i === fold || (counts(x) && x.score < 100)) ? "off" : "";
  return g[fold].score < 100 ? "on" : "";
}
/** Everything a player can see in the own cards on a flop. */
export const seenAs = (cards, board) => ((r) => `${r.cat}|${r.group}|${r.text}|${r.draws.map((x) => x.text).sort().join()}`)(read(cards, board));
/** A decision of the stored flop with another hand in it. */
export function hold(d, c) {
  const q = d.view.at(c);
  const t = sum(q.freq) || 1;
  return { ...d, hero: { ...d.hero, cards: [...COMBOS[c]].reverse() }, freq: q.freq.map((x) => x / t), ev: q.ev, meet: undefined, eq: undefined };
}

/* ---------- the reason ---------- */

export async function partsOf(d) {
  const m = await meet(d);
  const c = d.acts.findIndex((a) => a.t === "c");
  if (!m || c < 0 || m.equity === null || !Number.isFinite(m.kept)) return null;
  const foe = makeup(d.view.reach[1 - d.view.player], d.board);
  const up = m.bets.filter((b) => b && !b.a.allin)[0];
  return {
    d, m, foe: m.foe, equity: m.equity, ahead: m.beats, hold: m.behind.length ? m.wins(m.behind) : 1, catch: m.ahead.length ? m.wins(m.ahead) : 0, kept: m.kept, need: m.raked,
    made: foe.strong + foe.top + foe.pair, folds: up ? up.fold : null, call: ((g) => counts(g) && g.score === 100)(grade(d, c)),
  };
}
/** What makes the call worth more on x than on y, in shares of the pot. They add up to the whole difference, ties aside. */
export function shares(x, y) {
  const mid = (k) => (x[k] + y[k]) / 2;
  return {
    ahead: (x.ahead - y.ahead) * (mid("hold") - mid("catch")), hold: (x.hold - y.hold) * mid("ahead"), catch: (x.catch - y.catch) * (1 - mid("ahead")),
    later: x.kept - y.kept - (x.equity - y.equity),
  };
}
/** Limits for the words. `most`: a reason is the one reason when it makes up so much of the difference; `least`: and is worth so much of the pot. */
export const SAY = { most: 0.55, least: 0.05, made: 0.08, alike: 0.06, folds: 0.12 };
const PART = [[0.62, "most"], [0.44, "about half"], [0.29, "about a third"], [0.2, "about a quarter"], [0.12, "few"], [0, "almost none"]];
export const part = (x) => PART.find(([v]) => x >= v)[1];
export const boardName = (b) => b.slice(0, 3).map(rank).sort((p, q) => q - p).map((r) => face(r * 4)).join("-");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** "bets" or "raises": what the other player did. */
const does = (d) => (d.seats[d.hero.seat].bet > 0.01 ? "raises" : "bets");

/** x: partsOf() where the hand goes on, y: where it is folded. {code, text, rule} or null. */
export function reasonFor(x, y) {
  const [X, Y] = [boardName(x.d.board), boardName(y.d.board)];
  const me = own(x.d);
  const [it, is, foe, act] = [me[0], verb(me, "is", "are"), x.foe, does(x.d)];
  const beats = verb(me, "beats", "beat");
  if (!x.call) {
    // It goes on by raising alone, so the call is not what makes the difference.
    if (x.folds === null || y.folds === null || x.folds - y.folds < SAY.folds) return null;
    return { code: "folds", text: `The raise lives from folds. On ${X}, ${foe} lets go of ${part(x.folds)} of the hands that bet. On ${Y} the bets are stronger and give up less often, so a raise has too little going for it.`,
      rule: "Before you raise with a weak hand, ask how much of what they bet can fold." };
  }
  const s = shares(x, y);
  const all = x.kept - y.kept;
  const [code, big] = Object.entries(s).sort((a, b) => b[1] - a[1])[0];
  if (!(all > 0) || big < SAY.least || big < SAY.most * all) return null;
  const alike = Math.abs(x.ahead - y.ahead) < SAY.alike;
  if (code === "ahead") {
    if (part(x.ahead) === part(y.ahead)) return null;
    const made = y.made - x.made >= SAY.made;
    return { code, made, text: `${made ? `${Y} fits what ${foe} ${act}: a pair or better is there far more often than on ${X}. ` : ""}${made ? "So" : `On ${Y}`} ${it} ${beats} ${part(y.ahead)} of ${made ? "those hands" : `the hands ${foe} ${act}`}. On ${X} ${me[1] ? "they beat" : "it beats"} ${part(x.ahead)}${made ? ", because more of them missed" : ""}.`,
      rule: "Your cards did not change, their hands did. Ask how many of the hands they bet missed this flop." };
  }
  if (!alike) return null;
  if (code === "catch") return { code, text: `You are ahead about equally often on both. But when ${it} ${is} behind, ${me[1] ? "they catch" : "it catches"} up more often on ${X}: more cards help there. On ${Y} fewer do.`, rule: "Behind is not the end. Count the cards that would put you ahead before you fold." };
  if (code === "hold") return { code, text: `You are ahead about equally often on both. But on ${Y} the hands you beat overtake you more often by the river. On ${X} ${it} ${verb(me, "stays", "stay")} ahead more often.`, rule: "Being ahead now is not enough. Ask how many of the next cards help them." };
  if (Math.abs(x.equity - y.equity) >= SAY.alike) return null;
  return { code, text: `If nobody bet again, ${it} would win about equally often on both. The difference comes later: on ${Y} the next cards and bets take more of the pot away from you than on ${X}.`, rule: "A call on the flop is also a plan for the turn. Ask which cards let you go on." };
}
/** Two flops where the hand plays alike. */
export function sameFor(a, b, side) {
  const me = own(a.d);
  const [it, foe, act] = [me[0], a.foe, does(a.d)];
  const both = (f) => f(a) && f(b);
  if (side === "off") return both((x) => x.equity < x.need && x.ahead < 0.44) ? { code: "off", text: `The flop looks different, the answer is the same. On both, most of the hands ${foe} ${act} beat ${it}, and ${me[1] ? "they win" : "it wins"} too seldom for the price.`, rule: "A new flop is not a new answer. Ask what they bet and how often you win against it." } : null;
  return both((x) => x.call && x.equity > x.need + 0.06) ? { code: "on", text: `The flop looks different, the answer is the same. On both, ${it} ${verb(me, "wins", "win")} often enough against the hands ${foe} ${act} to pay for the call.`, rule: "A new flop is not a new answer. Ask what they bet and how often you win against it." } : null;
}

/* ---------- finding two flops ---------- */

/** Something else about the flop: another high card, other suits or another shape. */
const differs = (a, b) => ((x) => x(a) !== x(b))((c) => [Math.max(...c.map(rank)) >> 1, new Set(c.map((y) => y & 3)).size, new Set(c.map(rank)).size].join());

/** Hands of one kind on a flop with a sure answer: {board, by: Map(what it is -> combos), d}. */
async function sureHands(cell, kind, side) {
  const { x, steps } = cell;
  const tree = await openFlop(x.id);
  if (!tree.has(steps)) return null;
  const v = await tree.node(steps);
  const [c0] = v.hands.keys();
  if (c0 === undefined) return null;
  const d = await replay({ k: `${x.id}|${steps.join(".")}`, c: COMBOS[c0], p: seatsOf(x)[x.seats[v.player]] });
  if (d.rough || d.view.source !== "library") return null;
  const reach = v.reach[v.player];
  const top = Math.max(...reach);
  const by = new Map();
  for (const c of v.hands.keys()) {
    if (reach[c] < 0.06 * top || kindOn(COMBOS[c], v.board) !== kind) continue;
    if (sideOf(hold(d, c)) !== side) continue;
    const k = `${className(CLASS[c])}|${seenAs(COMBOS[c], v.board)}`;
    by.set(k, [...(by.get(k) || []), c]);
  }
  return { x, steps, d, by };
}
const kept = (l) => l.filter((e) => !e.live && e.root && e.reply && (!onlySure() || sureEntry(e)));

/**
 * Few flops have a given kind of hand with a sure answer, so a flop that still rests is never taken: another kind of hand is looked for. Without that a week had Q-J-T eleven times, nearly all to begin
 * a pair (test/practice/week.mjs). Here the same three ranks in other suits rest too, for they look like the same flop. Also for the pairs of bet-pairs.js.
 */
export function restedOf(list, past) {
  const ranksOf = (b) => parse(b.slice(-6)).map(rank).sort().join();
  const lately = new Set(past.slice(-RANKS_REST).map(ranksOf));
  const rested = unseen(list, past);
  return (e) => rested(e) && !lately.has(ranksOf(e.board));
}

const LOOKS = 20; // flops looked into for one wish before another takes its place
/**
 * opt: {avoid: signatures not to deal, flops: flops of this sitting, signal, flip: true or false to ask for one, looks, random}. Throws when none is found.
 * Every look costs a stored flop to be opened, a few hundredths of a second; nothing is solved.
 * Which answer comes first and whether the pair turns around is drawn once, and some draws have few flops, more so after a long sitting. Then the other answer comes first, then a pair of the other
 * sort. A flop that rests is not taken for that either. With `looks` (Endless, which has other hands to deal) there is one wish and no other.
 */
export async function pairOf({ flip, looks, random = Math.random, ...opt } = {}) {
  const turn = flip ?? random() < FLIPS;
  const first = random() < 0.5 ? "on" : "off"; // drawn once: a new draw for every try would favour the side that is easier to find
  const other = first === "on" ? "off" : "on";
  const wishes = looks ? [[turn, first]] : [[turn, first], [turn, other], ...(flip === undefined ? [[!turn, first], [!turn, other]] : [[turn, first], [turn, other]])];
  for (const [t, f] of wishes) {
    const two = await search(t, f, { ...opt, random, looks: looks || LOOKS });
    if (two) return two;
  }
  throw new Error("We found no new pair of flops for the same hand just now. Try again, or choose another drill.");
}
/** One such pair, or null after `looks` flops. */
async function search(turn, first, { avoid, flops: past = [], signal, looks, random }) {
  const list = kept(flops());
  const figures = await load();
  const n = tableNow();
  const isNew = restedOf(list, past);
  let opened = 0; // flops looked into
  for (let go = 0; go < 30 && opened < looks; go++) {
    if (signal?.aborted) throw new Error("cancelled");
    const match = one(Object.keys(POT).filter((m) => list.some((e) => e.match === m)), (m) => POT[m], random);
    if (!match) break;
    const jobs = jobsOf(list.filter((e) => e.match === match), figures, 8).filter((j) => j.key !== "bet");
    if (!jobs.length) continue;
    const job = one(jobs, (j) => (j.raised ? RAISED : 1), random);
    const at = (side) => job.flops.flatMap((r) => Object.entries(r.by).filter(([, o]) => (side === "on" ? o.pw : o.aw) >= ENOUGH).map(([kind, o]) => ({ ...r, kind, much: o.w * (side === "on" ? o.pw : o.aw) })));
    const cells = { on: at("on").filter((c) => isNew(c.x)), off: at("off").filter((c) => isNew(c.x)) };
    const [s1, s2] = [first, turn === (first === "on") ? "off" : "on"];
    const kinds = [...new Set(cells[s1].map((c) => c.kind))].filter((k) => cells[s2].some((c) => c.kind === k));
    if (!kinds.length) continue;
    // Each kind by the rarer of its two sides, so that it is not always the commonest hand that comes.
    const much = (k, s) => sum(cells[s].filter((c) => c.kind === k).map((c) => c.much));
    const kind = one(kinds, (k) => Math.sqrt(Math.min(much(k, s1), much(k, s2))), random);
    const draw = (s, no) => ((l) => l.length && byShare(l, { of: (c) => c.x, random }))(cells[s].filter((c) => c.kind === kind && !no.includes(c.x.id) && (turn || !no.length || differs(c.cards, parse(list.find((e) => e.id === no[0]).board)))));
    const a = draw(s1, []);
    opened++;
    const A = a && (await sureHands(a, kind, s1).catch((e) => { if (e.newer) throw e; }));
    if (!A?.by.size) continue;
    const no = [a.x.id];
    for (let k = 0; k < 7 && opened++ < looks; k++) {
      if (signal?.aborted) throw new Error("cancelled");
      const b = draw(s2, no);
      if (!b) break;
      no.push(b.x.id);
      const B = await sureHands(b, kind, s2).catch((e) => { if (e.newer) throw e; });
      const keys = [...(B?.by.keys() || [])].filter((x) => A.by.has(x));
      for (let t = 0; t < 2 && keys.length; t++) {
        const [key] = keys.splice(Math.floor(random() * keys.length), 1);
        const [ca, cb] = [A, B].map((y) => one(y.by.get(key), () => 1, random));
        const [pa, pb] = [await partsOf(hold(A.d, ca)), await partsOf(hold(B.d, cb))];
        const why = pa && pb && (turn ? (s1 === "on" ? reasonFor(pa, pb) : reasonFor(pb, pa)) : sameFor(pa, pb, s1));
        if (!why || (!turn && lookOf(pa.d).trivial && lookOf(pb.d).trivial)) continue;
        const pair = await dealt(A, ca, B, cb, n, random);
        if (!pair || pair.some((d) => avoid?.has(d.sig))) continue;
        pair[0].begins = true;
        pair[1].pair = { first: pair[0], same: !turn, ...why };
        return pair;
      }
    }
  }
  return null;
}
/** Both as Practice deals them: at the player's table, in new suits, with the very same two cards. */
async function dealt(A, ca, B, cb, n, random) {
  let want = null;
  const out = [];
  for (const [y, c] of [[A, ca], [B, cb]]) {
    const e = tellAt(y.x, n) || y.x;
    const entry = recolour(e, random, (to) => {
      const l = COMBOS[c].map(to).sort((p, q) => q - p);
      return !want || String(l) === String(want);
    });
    // Which suits these are is read off the way one board turns into the other.
    const cards = suitsAs(e.board, entry.board, COMBOS[c], want);
    if (!cards) return null;
    want ||= cards;
    const d = await replay({ k: `${entry.id}|${y.steps.join(".")}`, c: cards, p: seatsOf(entry)[entry.seats[y.d.view.player]], d: y.steps.length > 2 ? "vs-raise" : "vs-cbet" });
    if (d.rough || d.proxy || !sideOf(d)) return null;
    out.push(Object.assign(d, { look: lookOf(d), hard: hardnessOf(d) }));
  }
  return out;
}
/** The hand after the change of suits that turns one board into the other; `want` where it is known. */
export function suitsAs(from, to, hand, want) {
  const goal = String(parse(to).sort((p, q) => q - p));
  let got = null;
  recolour({ board: from, line: [], id: "" }, () => 0, (swap) => {
    const l = hand.map(swap).sort((p, q) => q - p);
    if (!got && String(parse(from).map(swap).sort((p, q) => q - p)) === goal && (!want || String(l) === String(want))) got = l;
    return true;
  });
  return got;
}

/* ---------- as a drill ---------- */

/** The drill of its own: one pair after another. Its answers count with "Facing a flop bet" and "Facing a check-raise", which they are. */
export function pairDrill() {
  let second = null;
  return {
    id: "flop-pairs", name: "Same hand, other flop", group: "Flop", street: 1, weight: 0, own: false, quick: true, available: true, pairs: true,
    blurb: "The same two cards against the same bet on two flops. Does your play change, and why?",
    make: async (opt = {}) => {
      if (second) {
        const d = second;
        second = null;
        return d;
      }
      const [a, b] = await pairOf(opt);
      second = b;
      return a;
    },
  };
}
