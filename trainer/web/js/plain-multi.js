// The reason under an answer in a pot with three or more players, in the words of a coach (plain.js has those for two players): what the
// hand is against all of them at once, how likely somebody has more, whom a bet has to get past, who still acts behind. No percentages.
//
//   plainMulti(d, i) -> {text, tip, code}
//
// These solutions are rougher than those with two players, so the words follow the same limits as the grade does (`rival`, `judge`): a choice
// that cannot be told from another is not explained as if it were right, and where nothing is graded only what the cards show is said.
// How often a hand is ahead of all the others at once is reckoned two players at a time, exact for two of them and an estimate for more, and
// every word for it leaves room. test/tutor/multi-claims.mjs deals the hands out and checks each sentence.
import { under, verdict as judged } from "./honest.js";
import { sum } from "./util.js";
import { COMBOS, combo, rank, read } from "./cards.js";
import { AGAIN, isAggro, price, counts, grade } from "./model.js";
import { afterRight, breaks, draw, hope, nuts, own, priced, times, verb } from "./plain.js";
import { against, another, closest, ends, markedPlays, raisers, scene, side } from "./multiway-read.js";
import { and, byKind, CHECKING, judge, kindOf, NUMBERS } from "./multiway-lib.js";
import { strength } from "./dealer.js";
import { told } from "./told.js";
import { crowded } from "./third-man.js";

/** From which share on a word is used: more often than not, less than half the time, seldom, about half. */
const SAY = { sure: 0.88, more: 0.56, less: 0.44, seldom: 0.18, calls: 0.57, seen: 0.02, bets: 0.45, spare: 0.03, mostly: 0.6, far: 0.6, few: 0.2, many: 0.4, blocks: 0.1, part: 0.6, paired: 0.88, half: 0.5, payers: 0.62, range: 0.9, quiet: 0.2, even: 0.12, folds: 0.6, rare: 0.1 };
const ING = { f: "folding", x: "checking", c: "calling", b: "betting", r: "raising" };
const KIND = (a) => (isAggro(a) ? "up" : a.t);
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const join = (l) => l.filter(Boolean).join(" ");
const W = (l) => sum(l.map((x) => x[1]));
const lower = (n) => NUMBERS[n].toLowerCase();

/** What a player can hold here, without the cards in sight: [[combo, weight]]. */
const holds = (d, reach) => {
  const out = new Set([...d.hero.cards, ...d.board]);
  return [...reach].map((w, c) => [c, w]).filter(([c, w]) => w > 5e-4 && !COMBOS[c].some((x) => out.has(x)));
};
/** Shares of a list that the player's hand beats now, and that beat it. */
function duel(d, list) {
  const me = strength([...d.hero.cards, ...d.board]);
  let [worse, better] = [0, 0];
  for (const [c, w] of list) {
    const s = strength([...COMBOS[c], ...d.board]);
    s < me ? (worse += w) : s > me && (better += w);
  }
  const all = W(list) || 1;
  return { worse: worse / all, better: better / all };
}
/** The weight of two hands from these lists that can be held at the same time: no card twice. */
function both(a, b) {
  const by = new Float64Array(52);
  const at = new Map(b);
  const all = W(b);
  for (const [c, w] of b) for (const x of COMBOS[c]) by[x] += w;
  return sum(a.map(([c, w]) => w * (all - by[COMBOS[c][0]] - by[COMBOS[c][1]] + (at.get(c) || 0))));
}
/** How often nobody holds a hand that `is` picks. Similar ranges want the same cards, so what one player holds makes it rarer for the next. */
function none(lists, is) {
  const rest = lists.map((l) => l.filter(([c]) => !is(c)));
  const p = lists.map((l, i) => W(rest[i]) / (W(l) || 1));
  let out = p.reduce((a, b) => a * b, 1);
  if (out) for (let i = 0; i < lists.length; i++) for (let j = 0; j < i; j++) out *= both(rest[i], rest[j]) / both(lists[i], lists[j]) / (p[i] * p[j]);
  return Math.min(1, out);
}
/** How the others stand to the hand before anything more is bet. */
export function table(d) {
  const { node: v } = d.multi;
  const foes = v.live.filter((q) => q !== v.p);
  const lists = foes.map((q) => holds(d, v.reach[q]));
  const me = strength([...d.hero.cards, ...d.board]);
  return {
    foes, each: lists.map((l) => duel(d, l)), ahead: none(lists, (c) => strength([...COMBOS[c], ...d.board]) > me),
    top: 1 - none(lists, (c) => read(COMBOS[c], d.board).group >= 4),
  };
}
/**
 * What a bet or raise meets, player after player: {all: how often everybody folds, worse, better: of what goes on first}, or null where the
 * solution has not looked closely enough. `all` is null when somebody is all-in and cannot fold, or when the line is not stored to its end.
 * `gone`: how much of what beats the hand folds. `held`: the card of the player's that takes most from the hands that go on, or null.
 */
export function meets(d, i) {
  const v = d.multi.node;
  if (v.mix[i] < SAY.seen) return null;
  const foes = v.live.filter((q) => q !== v.p);
  const go = [];
  const me = strength([...d.hero.cards, ...d.board]);
  let [all, path, n, over, gone] = [1, [...v.path, i], 0, 0, 0];
  const free = [1, 1]; // how often everybody folds when only the one or the other card is known
  for (;; n++) {
    const x = v.from.node(v.k, path);
    if (!x || x.p === v.p) break;
    const f = x.acts.findIndex((a) => a.t === "f");
    if (f < 0) return null;
    const l = holds(d, x.reach[x.p]).filter(([c]) => x.at(c));
    if (!l.length) return null;
    const stay = l.map(([c, w]) => [c, w * (1 - x.at(c).freq[f])]);
    const on = W(stay) / W(l);
    if (on > 0.005) go.push({ w: all * on, ...duel(d, stay.filter((y) => y[1] > 1e-6)) });
    for (const [c, w] of l) if (strength([...COMBOS[c], ...d.board]) > me) (over += (all * w) / W(l)), (gone += (all * w * x.at(c).freq[f]) / W(l));
    // What the hands that go on lose by one card being in the player's hand: dealt with only the other one in sight.
    d.hero.cards.forEach((_, j) => {
      const out = new Set([d.hero.cards[1 - j], ...d.board]);
      let [w, o] = [0, 0];
      for (const [c, h] of x.hands) if (!COMBOS[c].some((y) => out.has(y))) (w += x.reach[x.p][c]), (o += x.reach[x.p][c] * h.freq[f]);
      free[j] *= w ? o / w : 1;
    });
    all *= 1 - on;
    path = [...path, f];
  }
  if (!n) return null;
  const less = free.map((o) => (1 - o > 0.02 ? 1 - (1 - all) / (1 - o) : 0));
  const j = less[0] >= less[1] ? 0 : 1;
  const w = sum(go.map((x) => x.w));
  const part = (k) => (w ? sum(go.map((x) => x.w * x[k])) / w : 0);
  return { all: n === foes.length ? all : null, called: w, worse: part("worse"), better: part("better"), gone: over > 0.05 ? gone / over : 0, held: less[j] >= SAY.blocks ? d.hero.cards[j] : null };
}
/** After a check: how often somebody behind bets, or null when it is not stored. */
export function betsBehind(d, i) {
  const v = d.multi.node;
  if (!v.behind.length || v.mix[i] < SAY.seen) return null;
  let [none, path] = [1, [...v.path, i]];
  for (let n = 0; n < v.behind.length; n++) {
    const x = v.from.node(v.k, path);
    const c = x?.acts.findIndex((a) => a.t === "x") ?? -1;
    if (c < 0) return null;
    const l = holds(d, x.reach[x.p]).filter(([y]) => x.at(y));
    none *= l.length ? sum(l.map(([y, w]) => w * x.at(y).freq[c])) / W(l) : x.mix[c];
    path = [...path, c];
  }
  return 1 - none;
}

/**
 * Beside a bet the solution hardly looked at, what the cards alone show. `beaten`: of the better half of the hands the others hold (the ones
 * that would pay first), how much beats the player's. `pair`: how often somebody has at least a pair of their own.
 */
function shown(d, t) {
  const me = strength([...d.hero.cards, ...d.board]);
  const lists = t.foes.map((q) => holds(d, d.multi.node.reach[q]));
  let [all, over] = [0, 0];
  for (const l of lists) {
    let left = SAY.half * W(l);
    const by = l.map(([c, w]) => [strength([...COMBOS[c], ...d.board]), w / (W(l) || 1)]).sort((a, b) => b[0] - a[0]);
    left /= W(l) || 1;
    for (const [s, w] of by) {
      if (left <= 0) break;
      const x = Math.min(w, left);
      (left -= x), (all += x), s > me && (over += x);
    }
  }
  return { beaten: all ? over / all : 0, pair: 1 - none(lists, (c) => read(COMBOS[c], d.board).group >= 2) };
}
/**
 * Why a check, where the solution's own bets do not say it: these only speak while nothing better does. What a bet would run into, what the
 * check leaves open, and at last that hands in general check here. All of it is counted from the cards, the order of play and the range.
 */
function quiet(d, t, best, b) {
  const { node: v } = d.multi;
  const last = !v.behind.length;
  const wins = t.ahead > SAY.seldom;
  const next = betsBehind(d, best);
  const { beaten, pair } = shown(d, t);
  const many = t.foes.length > 1;
  const of = byKind(v);
  const good = ["strong", "top"].filter((y) => of[y]?.share >= 0.04);
  return [
    wins && d.street === 3 && beaten >= SAY.payers && "If only the better half of their hands pay a bet, most of those beat you.",
    wins && d.street === 3 && b?.called >= 0.05 && b.better >= b.worse - 0.02 && b.better - b.worse <= SAY.even && "When somebody goes on after a bet, it is with a better hand about as often as with a worse one, so a bet would gain you little.",
    !wins && many && pair >= SAY.paired && `A bluff has to get past ${them(d, t)}, and somebody almost always has at least a pair.`,
    wins && d.street === 3 && last && "Nobody can bet after your check, so you see the showdown for free.",
    wins && d.street === 3 && !last && next !== null && next <= SAY.quiet && `${names(d, v.behind)} can still bet after your check, but seldom ${v.behind.length === 1 ? "does" : "do"}, so you often see the showdown for free.`,
    v.mix[best] >= SAY.range && `Nearly all your hands check here${good.length && good.every((y) => of[y].mix[best] >= SAY.range) ? ", the good ones too" : ""}.`,
  ].filter(Boolean);
}

const names = (d, l) => and(l.map((q) => d.multi.node.from.names[q]));
/** "both opponents", "all three opponents", or the name of the only one. */
const crowd = (d, t) => (t.foes.length === 1 ? names(d, t.foes) : t.foes.length === 2 ? "both opponents" : `all ${lower(t.foes.length)} opponents`);
const them = (d, t) => (t.foes.length === 1 ? names(d, t.foes) : t.foes.length === 2 ? "both of them" : `all ${lower(t.foes.length)} of them`);

/** Where the hand stands against all of them at once. */
function stand(d, t) {
  const me = own(d);
  const s = cap(me[0]);
  const is = verb(me, "is", "are");
  const now = (t) => (d.street < 3 ? `Right now ${t}` : cap(t));
  const dr = d.street < 3 && draw(read(d.hero.cards, d.board));
  const n = t.foes.length;
  if (dr && t.ahead < SAY.less) return `${s} ${is} usually behind for now, but ${hope(d, dr)}.`;
  if (t.ahead > 0.98 && nuts(d)) return `No hand beats ${me[0]} ${d.street === 3 ? "here" : "right now"}.`;
  if (t.ahead >= SAY.sure) return now(`${me[0]} ${is} almost always the best hand.`);
  if (t.ahead >= SAY.more) return now(`${me[0]} ${is} ahead of ${crowd(d, t)} more often than not.`);
  // The point of these pots: good enough against one, not good enough against all of them.
  if (n > 1 && t.ahead <= SAY.less && t.each.every((x) => 1 - x.better >= SAY.more)) return `${s} would usually be ahead of any one of them, but with ${them(d, t)} still in, somebody has better more often than not.`;
  if (t.ahead <= SAY.seldom) return told(d, "plain multi seldom", [["seldom ahead", now(`${me[0]} ${is} seldom ahead of ${crowd(d, t)}.`)], ["seldom best", now(`${me[0]} ${is} seldom the best hand${n > 1 ? ` with ${lower(n)} opponents still in` : ""}.`)]])[1];
  if (t.ahead <= SAY.less) return n > 1 ? `With ${lower(n)} opponents, somebody has a better hand than ${me[0]} more often than not.` : now(`${me[0]} ${is} behind ${crowd(d, t)} more often than not.`);
  return now(`${me[0]} ${is} ahead of ${crowd(d, t)} about half the time.`);
}
/** Who goes on after a bet. */
const calls = (b, raise) => (!b || b.called < 0.05 ? "" : b.worse >= SAY.calls ? `When somebody goes on after a ${raise ? "raise" : "bet"}, it is mostly with a worse hand.` : b.better >= SAY.calls ? `When somebody goes on after a ${raise ? "raise" : "bet"}, it is mostly with a better hand.` : "");
/** Whether they all fold often enough, for a hand that needs it. */
function folds(d, t, b, i) {
  if (!b || b.all === null) return "";
  const v = d.multi.node;
  const risk = d.acts[i].to - v.bets[v.p];
  const need = risk / (risk + d.pot);
  const raise = d.toCall > 0 ? "raise" : "bet";
  const who = t.foes.length === 1 ? `${names(d, t.foes)} folds` : `${t.foes.length === 2 ? "Both" : `All ${lower(t.foes.length)}`} of them fold`;
  if (b.all > need + SAY.spare) return `${who} often enough that the ${raise} makes money right there.`;
  if (t.foes.length > 1 && b.all < need - SAY.spare) return b.all < 0.06 ? `A bluff has to get past ${them(d, t)}, and they hardly ever all fold.` : `A bluff has to get past ${them(d, t)}, and that works only ${times(b.all)}.`;
  return "";
}
/** What a call may still cost: no word for somebody who raised, and only of players who can still raise. */
const behind = (d, i) => {
  const l = raisers(d.multi.node);
  return l.length && d.toCall > 0 && !isAggro(d.acts[i]) ? `${names(d, l)} can still raise behind you, so a call may cost more than it looks.` : "";
};

/** The hands of the player who bet or raised last: {name, raise, list}, or null. */
function aggressor(d) {
  const { node: v } = d.multi;
  const at = v.path.map((_, j) => v.from.node(v.k, v.path.slice(0, j)));
  const j = at.findLastIndex((x, y) => isAggro(x.acts[v.path[y]]));
  return j < 0 ? null : { name: names(d, [at[j].p]), raise: at[j].acts[v.path[j]].t === "r", list: holds(d, v.reach[at[j].p]) };
}
/** What they do it with. */
function bettor(d) {
  const a = aggressor(d);
  if (!a) return "";
  const l = a.list;
  const part = (f) => W(l.filter(([c]) => f(read(COMBOS[c], d.board).group))) / (W(l) || 1);
  const [good, none] = [part((g) => g >= 4), part((g) => g < 2)];
  const did = `${a.name} ${a.raise ? "raises" : "bets"}`;
  if (good >= SAY.mostly) return `${did} mostly with top pair or better here.`;
  if (none >= 0.5) return `${did} here with many hands that have no pair${d.street < 3 ? " yet" : ""}.`;
  return good >= 0.3 ? `${did} good hands here, but weaker ones too.`.replace("raises good", "raises with good") : "";
}

/** The one player who called the last bet, where that says something for a fold: mostly with a hand that beats the player's. */
function caller(d) {
  const { node: v } = d.multi;
  const at = v.path.map((_, j) => v.from.node(v.k, v.path.slice(0, j)));
  const j = at.findLastIndex((x, y) => isAggro(x.acts[v.path[y]]));
  const l = j < 0 ? [] : at.slice(j + 1).filter((x, y) => x.acts[v.path[j + 1 + y]].t === "c");
  return l.length === 1 && duel(d, holds(d, v.reach[l[0].p])).better >= SAY.mostly ? `${names(d, [l[0].p])} has already called, and mostly holds a hand that beats yours.` : "";
}
/** What the one player behind does after a good call, where the solution shows that it is little to fear. */
function afterCall(d, i) {
  const { node: v } = d.multi;
  if (v.behind.length !== 1 || !raisers(v).length) return "";
  const x = v.from.node(v.k, [...v.path, i]);
  const l = x && x.p === v.behind[0] ? holds(d, x.reach[x.p]).filter(([c]) => x.at(c)) : [];
  if (!l.length) return "";
  const part = (f) => sum(l.map(([c, w]) => w * sum(x.at(c).freq.filter((_, j) => f(x.acts[j]))))) / W(l);
  const [out, up] = [part((a) => a.t === "f"), part(isAggro)];
  return up > SAY.rare ? "" : out >= SAY.folds ? `${names(d, v.behind)} still acts after you, but mostly folds.` : `${names(d, v.behind)} still acts after you, but seldom raises.`;
}

/** Why a made hand that is often ahead now still wins too little: what the player who bet or raised holds is largely draws, with cards to come. */
function chasing(d) {
  const a = aggressor(d);
  if (!a || d.street > 2) return "";
  const draws = a.list.filter(([c]) => ((r) => r.group < 2 && r.draws.some((x) => x.k !== "backdoor"))(read(COMBOS[c], d.board)));
  return W(draws) / (W(a.list) || 1) >= SAY.many ? `Many of the hands ${a.name} ${a.raise ? "raises" : "bets"} here are draws, which can still pass yours.` : "";
}

/** Why a hand that wins far less often than the price asks is a fold: what these cards and this board leave it, before any general word. */
function far(d, i) {
  const r = read(d.hero.cards, d.board);
  const a = aggressor(d);
  const s = a && duel(d, a.list);
  const [x, y] = d.hero.cards.map(rank);
  const none = r.group < 2 && !r.draws.some((z) => z.k !== "backdoor");
  const own = [
    s && s.worse <= SAY.few && ["far worse", `Hardly any of the hands ${a.name} ${a.raise ? "raises" : "bets"} here are worse than yours.`],
    none && d.street < 3 && ["far nothing", "You have no pair and no real draw to pay for."],
    none && d.street === 3 && ["far river", "No card is left to come that could still save it."],
    d.street < 3 && r.group >= 2 && r.group < 5 && !r.draws.some((z) => z.k !== "backdoor") && x === y && !d.board.some((c) => rank(c) === x) && ["far set", `Only two cards in the deck can still turn your ${MANY[x]} into a set.`],
    scene(d.multi.node).ups > 1 && d.multi.node.bets[d.multi.node.p] < 0.005 && ["far raised", "There has been a bet and a raise already, so you pay for both at once."],
  ].filter(Boolean);
  const any = [["far price", "You win far too seldom to pay for it."], ["far no bet", "Even if nobody bet again, this call would lose money."], ["far back", "You would win too few of these pots to get your chips back."]];
  return told(d, "plain multi far", own.length > 1 ? own : [...own, ...any.filter(([id]) => id !== "far no bet" || !(isAggro(d.acts[i]) || ends(d)))])[1];
}
const MANY = ["deuces", "threes", "fours", "fives", "sixes", "sevens", "eights", "nines", "tens", "jacks", "queens", "kings", "aces"];
const CARD = ["a deuce", "a three", "a four", "a five", "a six", "a seven", "an eight", "a nine", "a ten", "a jack", "a queen", "a king", "an ace"];

/** Why the best choice is best, most telling reason first: [sentences]. */
function reasons(d, t, best, i) {
  const { node: v, hand: x } = d.multi;
  const k = KIND(d.acts[best]);
  const raise = d.toCall > 0;
  // The bet that is spoken of: the solver's own, the player's, or the best one passed up.
  let at = k === "up" ? best : isAggro(d.acts[i]) ? i : d.acts.map((_, j) => j).filter((j) => isAggro(d.acts[j])).sort((a, b) => d.ev[b] - d.ev[a])[0];
  let b = at === undefined ? null : meets(d, at);
  // Beside a check the best bet may be one the solution hardly makes; another size that it does make tells the same.
  if (!b && k === "x" && !isAggro(d.acts[i])) at = d.acts.map((_, j) => j).filter((j) => isAggro(d.acts[j]) && v.mix[j] >= SAY.seen).sort((x, y) => d.ev[y] - d.ev[x])[0] ?? at, (b = at === undefined ? null : meets(d, at));
  const weak = t.ahead <= SAY.less;
  const first = stand(d, t);
  if (k === "up") {
    const good = calls(b, raise);
    const pay = weak ? folds(d, t, b, at) : "";
    // Two ways to win: they fold, or the draw comes in.
    // Where the solution does not show how often they fold, it is still so that they can, unless somebody is all-in.
    const some = b?.all === undefined || b.all === null ? t.foes.every((q) => v.stacks[q] > 0.005) : b.all >= 0.15;
    const dr = t.ahead < SAY.more && !pay.includes("makes money") && d.street < 3 && !d.acts[at].allin && some && draw(read(d.hero.cards, d.board));
    const pays = !weak && !b && "Worse hands that want to stay have to pay for it.";
    const fits = [pays, dr && `If ${t.foes.length === 1 ? `${names(d, t.foes)} folds` : "they all fold"}, you win right away, and if somebody goes on, you can still improve.`, /worse hand/.test(good) && good, /makes money/.test(pay) && pay].filter(Boolean);
    return fits.length ? [first, ...fits] : [first, ...bluffs(d, t, b, at)];
  }
  if (k === "x") {
    const no = weak ? folds(d, t, b, at) : "";
    const next = betsBehind(d, best);
    const found = [first,
      /works only|hardly ever/.test(no) && no,
      b?.better >= SAY.calls && calls(b, raise),
      !weak && next >= SAY.bets && `${names(d, v.behind)} can still bet after your check, and often ${v.behind.length === 1 ? "does" : "one of them does"}.`,
      weak && t.foes.length > 1 && t.top >= SAY.more && !/somebody/.test(first) && `With ${lower(t.foes.length)} opponents, somebody has top pair or better more often than not.`,
    ].filter(Boolean);
    return found.length > 1 ? found : [first, ...quiet(d, t, best, b).slice(0, 2)];
  }
  const { need } = price(d);
  const odd = against(d);
  const fair = side(d); // 0: too near the price to say which side of it the hand is on
  const they = bettor(d);
  // Far from the price there is no need to do the sum.
  if (k === "f") return [first, caller(d) || (/mostly with/.test(they) ? they : ""), // that they often have nothing, or weaker hands too, would speak for a call
    x.eq !== null && x.eq < SAY.far * need ? far(d, i) : fair < 0 ? `${priced(d)}, and against ${them(d, t)} you do not get there.` : odd?.loses ? "The price looks good enough, but more bets are still to come, and with them a call loses money." : !ends(d) && x.eq !== null && x.eq - need < 0.04 ? "The price is only just about right, and more bets can still follow." : "",
    crowded(d) === "price" && third(d), behind(d, i)].filter(Boolean);
  // Beside a raise that was wrong, who goes on against it says more than the price of a call.
  if (isAggro(d.acts[i]) && b?.better >= SAY.calls && calls(b, raise)) return [first, calls(b, raise)];
  return [first, /no pair/.test(they) && they,
    fair > 0 ? `${weak ? `But y${priced(d).slice(1)}` : priced(d)}, and even against ${them(d, t)} you do.`.replace("even against", t.foes.length > 1 ? "even against" : "against") : odd && !odd.loses ? "The price alone is a little short, but the betting still to come makes up for it." : fair === 0 ? "The price is about right." : "",
    fair < 0 && !(odd && !odd.loses) && alone(d, best),
    scene(v).called > 0 && "Somebody has called already, so there is more in the pot for the same price.",
    !(fair < 0 && !(odd && !odd.loses) && alone(d, best)) && afterCall(d, best)].filter(Boolean);
}

/** A river call that is good because the last player behind mostly lets go: against all of them at once the hand would win too seldom for the price. */
function alone(d, i) {
  const { node: v } = d.multi;
  const a = aggressor(d);
  if (d.street < 3 || !a || v.behind.length !== 1 || v.live.length !== 3) return "";
  const x = v.from.node(v.k, [...v.path, i]);
  const f = x?.acts.findIndex((y) => y.t === "f") ?? -1;
  const l = x && x.p === v.behind[0] ? holds(d, x.reach[x.p]).filter(([c]) => x.at(c)) : [];
  if (f < 0 || !l.length || sum(l.map(([c, w]) => w * x.at(c).freq[f])) / W(l) < SAY.folds || 1 - duel(d, a.list).better < price(d).need + 0.03) return "";
  return `${names(d, v.behind)} mostly folds after your call, so most of the time you only have to beat ${a.name}, and against ${a.name} alone you win often enough for the price.`;
}

/** For a bet or raise that is no plain value and does not pay by folds alone: what else speaks for it, as far as the solution shows it. */
function bluffs(d, t, b, at) {
  const v = d.multi.node;
  const raise = d.toCall > 0 ? "raise" : "bet";
  const c = d.acts.findIndex((a) => a.t === "c");
  const risk = d.acts[at].to - v.bets[v.p];
  return [
    c >= 0 && d.ev[c] < -d.limits[c] && "Just calling would lose money, so it is a raise or a fold.",
    c >= 0 && Math.abs(d.ev[c]) <= d.limits[c] && d.ev[at] - d.ev[c] > d.limits[c] && "Just calling earns next to nothing here, and the raise earns more.",
    b?.gone >= SAY.many && `Many of the hands that beat you fold to this ${raise}.`,
    b?.all && b.all < 1 && (b.all * d.pot) / ((1 - b.all) * risk) >= SAY.part && `${t.foes.length === 1 ? `${names(d, t.foes)} folds` : "They all fold"} often enough to pay for most of this ${raise}.`,
    t.ahead <= SAY.less && b?.held !== null && b?.held !== undefined && `You hold ${CARD[rank(b.held)]}, which takes away some of the hands they would go on with.`,
  ].filter(Boolean).slice(0, 2);
}

/**
 * What may have been behind a choice that is surely worse, as an "if", and what breaks that idea here, counted from the solution or from the ranges.
 * "" where nothing countable answers it: then slip() has the word. thought() in plain.js does the same for two players.
 */
function thought(d, t, i, best) {
  const [k, top] = [KIND(d.acts[i]), KIND(d.acts[best])];
  if (k === top) return "";
  const me = own(d);
  const ahead = `${me[0]} ${verb(me, "is", "are")}`;
  const many = t.foes.length > 1;
  const weak = t.ahead <= SAY.less;
  const pair = read(d.hero.cards, d.board).group >= 2;
  const else_ = many ? `with ${lower(t.foes.length)} opponents, somebody has a better hand ${t.ahead <= 1 - SAY.sure ? "almost always" : "more often than not"}.` : `${names(d, t.foes)} has a better hand ${t.ahead <= 1 - SAY.sure ? "almost always" : "more often than not"}.`;
  if (k === "up") {
    const b = meets(d, i);
    const raise = d.toCall > 0;
    const did = raise ? "raised" : "bet";
    const need = (d.acts[i].to - d.multi.node.bets[d.multi.node.p]) / (d.acts[i].to - d.multi.node.bets[d.multi.node.p] + d.pot);
    if (!weak) return b?.better >= SAY.calls && b.called >= 0.05 ? `If you ${did} because ${ahead} often ahead: when somebody goes on, it is mostly with a better hand.` : b?.better >= 0.45 && b.better <= 0.55 && b.called >= 0.05 ? `If you ${did} because ${ahead} often ahead: when somebody goes on, that is with a better hand about half the time.` : t.ahead < SAY.more ? `If you ${did} because ${me[0]} looked good enough: ${verb(me, "it is", "they are")} ahead of ${crowd(d, t)} only about half the time.` : "";
    if (pair && b?.better >= SAY.calls && b.called >= 0.05) return `If you ${did} because ${me[0]} looked good enough: when somebody goes on, it is mostly with a better hand.`;
    const bare = (x) => times(x).replace(/^(?:about|a little (?:more|less) than) /, "");
    if (b && b.all !== null && b.all < need - SAY.spare && bare(b.all) === bare(need)) return `If you ${did} to make ${many ? "them all" : names(d, t.foes)} fold: that works not quite often enough to pay by itself.`;
    if (b && b.all !== null && b.all < need - SAY.spare) return `If you ${did} to make ${many ? "them all" : names(d, t.foes)} fold: that works ${times(b.all)}, and to pay by itself it has to work ${times(need)}.`;
    if (pair) return `If you ${did} because ${me[0]} looked good enough: ${else_}`;
    return d.street === 3 && shown(d, t).pair >= SAY.paired ? `If you ${did} to make ${many ? "them all" : names(d, t.foes)} fold: ${many ? "somebody" : names(d, t.foes)} almost always has at least a pair.` : "";
  }
  if (k === "c" && top === "f") {
    if (d.multi.hand.eq === null) return "";
    const a = aggressor(d);
    if (pair && weak) return `If you called because ${me[0]} looked good enough: ${else_}`;
    if (!pair && d.street === 3 && a) return duel(d, a.list).worse <= SAY.few ? `If you called because ${a.name} may be bluffing: hardly any of the hands it ${a.raise ? "raises" : "bets"} here are worse than yours.` : many ? `If you called because ${a.name} may be bluffing: you have to beat everybody still in, and ${else_}` : "";
    return side(d) < 0 && times(d.multi.hand.eq) !== times(price(d).need) ? `If you called because the price looked good: you win ${times(d.multi.hand.eq)}, and this price needs ${times(price(d).need)}.` : "";
  }
  const b = isAggro(d.acts[best]) ? meets(d, best) : null;
  const paid = b?.worse >= SAY.calls && b.called >= 0.05;
  if (k === "c") return paid ? "If you called to keep them in: when somebody goes on after a raise, it is mostly with a worse hand, and it pays more." : t.ahead >= SAY.more ? `If you called for fear of a better hand: ${ahead} ahead of ${crowd(d, t)} ${t.ahead >= SAY.sure ? "almost always" : "more often than not"}.` : "";
  if (k === "f") {
    if (t.ahead >= SAY.more) return `If you folded for fear of a better hand: ${ahead} ahead of ${crowd(d, t)} ${t.ahead >= SAY.sure ? "almost always" : "more often than not"}.`;
    const [win, need] = [d.multi.hand.eq, price(d).need];
    if (side(d) <= 0 || win === null || times(win) === times(need)) return "";
    return weak ? `If you folded because somebody probably has better: that is true, but you win ${times(win)}, and this price needs only ${times(need)}.` : `If you folded because the ${aggressor(d)?.raise ? "raise" : "bet"} looked strong: you win ${times(win)}, and this price needs only ${times(need)}.`;
  }
  if (paid && !weak) return "If you checked for fear of a better hand: when somebody goes on after a bet, it is mostly with a worse one.";
  if (weak && /makes money/.test(folds(d, t, b, best))) return `If you checked because you are usually behind: ${many ? "they all fold" : `${names(d, t.foes)} folds`} often enough that the bet makes money right there.`;
  return "";
}
/** What the thought has said is not said again below it. */
const again = (said, s) => /^When somebody goes on after/.test(s) ? /when somebody goes on/.test(said) : /^A bluff has to get past/.test(s) ? /to make .* fold:/.test(said)
  : /makes money right there/.test(said) && /makes money right there|seldom/.test(s) ? true : /somebody has (?:a )?better|probably has better/.test(said) ? /somebody has (?:a )?better|seldom (?:ahead of|the best)/.test(s) : /^If you (?:folded|called) for fear|only about half the time/.test(said) ? / ahead of .* (?:more often than not|about half the time)\.$|almost always the best hand/.test(s)
    : /hardly any of the hands/.test(said) ? /^Hardly any of the hands/.test(s) : /this price needs/.test(said) && /(?:^|But y|Y)ou put in /.test(s);

/** What the player's own choice gives up or runs into, when it is surely worse. */
function slip(d, t, i, best) {
  const [k, top] = [KIND(d.acts[i]), KIND(d.acts[best])];
  const v = d.multi.node;
  const need = d.toCall > 0 ? price(d).need : 0;
  if (k === top) {
    const [mine, other] = [meets(d, i), meets(d, best)];
    const bigger = d.acts[best].to > d.acts[i].to;
    const act = d.acts[i].t === "b" ? "bet" : "raise";
    if (bigger && other?.worse >= SAY.calls) return `${cap(ING[d.acts[i].t])} is right, but this ${act} is too small: when somebody goes on after the bigger one, it is still mostly with a worse hand.`;
    if (!bigger && mine && other && mine.better - other.better >= 0.1) return `${cap(ING[d.acts[i].t])} is right, but this ${act} is too big: against the smaller one, more of the hands that go on are worse than yours.`;
    return `${cap(ING[d.acts[i].t])} is right, but another size does better here.`;
  }
  if (k === "f") return t.ahead >= SAY.more ? "Folding throws away what is usually the best hand." : side(d) > 0 ? "A fold feels safe, but it passes up a good price." : "A fold feels safe, but this hand is good enough to go on.";
  if (k === "x") return t.ahead >= SAY.more ? "Checking misses the bet that worse hands would pay." : "Checking passes up a bet that earns more.";
  if (k === "c" && top === "f") {
    const n = lower(t.foes.length);
    const kind = kindOf(combo(...d.hero.cards), v.board);
    const mine = byKind(v)[kind];
    const drops = mine?.share >= 0.04 && ["pair", "air"].includes(kind) && sum(mine.mix.filter((_, j) => d.acts[j].t === "f")) > 0.6;
    return told(d, "plain multi called", t.foes.length > 1 ? [
      drops && ["called kind", kind === "pair" ? `A pair like yours looks like enough, but with ${n} others still in it is mostly a fold.` : `You cannot call just to see what happens: with ${n} others still in, hands without a pair mostly fold here.`.replace("without a pair", d.street < 3 ? "without a pair or a draw" : "without a pair")],
      raisers(v).length && d.street < 3 && ["called behind", `A call does not even buy you the next card for sure: ${names(d, raisers(v))} can still raise.`],
      scene(v).called > 0 && ["called crowd", "The call before yours makes the price look better, but it is one more hand to beat."],
      need < 0.26 && ["called cheap", "A call looks cheap, but you have to beat every one of them, not only the one who bet."],
      ["called all", "To call you have to beat every one of them, not only the one who bet."],
    ] : [need < 0.26 && ["called cheap one", "A call looks cheap, but this hand does not earn it back."], ["called loses", "A call feels safer than it is: it loses money here."], d.street < 3 && ["called card", "A call to see one more card costs more than that card is worth here."]])[1];
  }
  if (k === "c") return v.behind.length && v.behind.every((q) => Math.abs(v.bets[q] - v.bets[v.p]) < 0.005) ? `Just calling lets ${names(d, v.behind)} in behind you for the same price.` : "Just calling is too careful with this hand.";
  if (d.toCall > 0) return top === "f" ? told(d, "plain multi raised", [
    t.ahead <= SAY.less && ["raised big", "If somebody does not fold, a raise leaves you in a bigger pot with a hand that is usually beaten."],
    t.foes.length > 1 && t.foes.every((q) => v.stacks[q] > 0.005) && d.ev[i] < 0 && ["raised all", `A raise only wins at once if ${them(d, t)} fold, and here that does not happen often enough.`],
    ["raised more", "A raise puts even more money in with a hand that is better let go."],
  ])[1] : "A raise feels strong, but this hand does better with a call.";
  return t.foes.length > 1 ? `A bet has to get past ${them(d, t)}, and one good hand among them is enough to spoil it.` : "A bet feels strong, but this hand does better with a check.";
}

/** Rules without figures. Those about what this kind of hand does hold for this very pot; the others hold in every one. */
function rules(d, t, k) {
  const { node: v } = d.multi;
  const kind = kindOf(combo(...d.hero.cards), v.board);
  const of = v.doubt === null || k === null ? {} : byKind(v);
  const part = (e, y) => sum(e.mix.map((f, i) => (KIND(v.acts[i]) === y ? f : 0)));
  const mine = of[kind]?.share >= 0.04 ? of[kind] : null;
  const strong = kind === "strong" || kind === "top";
  const weak = kind === "pair" || kind === "air";
  const many = t.foes.length > 1;
  const [dr, pr, air] = ["draw", "pair", "air"].map((y) => (of[y]?.share >= 0.04 ? of[y] : null));
  const unfold = !!d.marks?.some((j) => d.acts[j].t === "f"); // folding is the marked mistake: no rule that speaks for a fold
  const l = d.toCall > 0 ? [
    crowded(d) === "price" && ["pm third", "A price that is good against one player can be too high against two. Count everybody who is still in."],
    against(d)?.loses && ["pm least", "While others can still bet, the price is only the least a call needs."],
    k === "up" && kind === "strong" && mine && part(mine, "up") > part(of.all, "up") + 0.1 && ["pm strong raise", "With several players in, raise your strong hands. There are more who can pay you."],
    k === "c" && kind === "strong" && mine && part(mine, "c") > 0.5 && ["pm strong call", "A strong hand does not have to raise every time."],
    k === "f" && weak && mine && part(mine, "f") > 0.6 && many && ["pm weak fold", "A bet into several players is a warning. Let your weak hands go."],
    k !== "up" && dr && pr && (kind === "draw" || kind === "pair") && part(pr, "f") > part(dr, "f") + 0.1 && ["pm draws", "Against several players, hold on to a draw before you hold on to a small pair."],
    d.marks && ["pm price", "The price comes first. Ask how often you have to win, then how often you do."],
    ends(d) && (v.doubt === null || !isAggro(d.acts[d.ev.indexOf(Math.max(...d.ev))])) && ["pm exact", "When your call ends the betting, only the price counts."],
    !unfold && raisers(v).length && k !== "up" && ["pm behind", "Before you call, look who can still raise behind you."],
    many && !unfold && ["pm beat all", "You have to beat every hand still in, not only the one that bet."],
    scene(v).called > 0 && k !== "up" && ["pm calls", "Each call before yours makes your price better, but it is also one more hand to beat."],
  ] : [
    k === "up" && strong && mine && many && part(mine, "up") > part(of.all, "up") + 0.1 && ["pm value", "Into several players, bet your strong hands first."],
    k === "x" && strong && mine && many && part(mine, "x") > 0.5 && ["pm strong check", "Even good hands often check into several players."],
    dr && air && (kind === "draw" || kind === "air") && part(dr, "up") > part(air, "up") + 0.08 && ["pm draw bluff", "When you bet without a made hand, prefer one that can still improve."],
    k === "x" && weak && mine && many && part(mine, "x") > 0.7 && ["pm weak check", "Into several players, most weak hands just check."],
    k !== "up" && many && (kind === "draw" || kind === "air") && ["pm all fold", "A bluff has to get past everybody. The more players are in, the less often it works."],
    many && (kind === "pair" || kind === "top") && ["pm one pair", "The more players are in, the less one pair is worth: any one of them can have you beat."],
    many && k === null && ["pm count", "Before you bet, count the players who still have to fold or call."],
    many && k !== null && ["pm name", "Before you bet into several players, name the worse hands that would call."],
  ];
  return l.filter(Boolean);
}

/** What speaks against a marked play, only by what holds without the solution's values: the price, and how often the hand is ahead. "" where neither says anything. */
function against1(d, t, i) {
  const k = d.acts[i].t;
  const all = t.foes.length > 1 ? them(d, t) : "";
  // Where the price alone does not speak against the play, only the betting still to come can: the solutions' judge plays it out.
  if (k === "f") return side(d) > 0 ? `You win often enough for this price${all && `, even against ${all}`}, so a fold gives up too much.` : ends(d) ? "" : `The price alone is ${side(d) ? "a little short" : "only just about right"}, but what you can still win later makes up for it.`;
  if (k === "c") return side(d) < 0 ? `${all ? `Against ${all} you` : "You"} win too seldom for this price.` : ends(d) ? "" : `The price alone looks ${side(d) ? "good enough" : "about right"}, but more bets can still follow, and with them this call loses too much.`;
  if (k === "x") return t.ahead >= SAY.more ? "A check asks nothing of the worse hands that are still in." : "";
  return t.ahead <= SAY.less ? `A ${k === "b" ? "bet" : "raise"} puts more money in with a hand that is usually behind.` : "";
}
/** What the third player changes, where the hand's chances against the one who bet alone say something else (third-man.js). */
function third(d) {
  const { name } = d.multi.alone || {};
  const others = d.multi.node.live.length > 3 ? "the others" : names(d, d.multi.node.live.filter((q) => q !== d.multi.node.p && d.multi.node.from.names[q] !== name));
  return { price: `Against ${name} alone you would win often enough for this price. With ${others} in as well you do not.`, less: `With ${others} in as well you win less often than against ${name} alone, but still often enough for this price.` }[crowded(d)] || "";
}
/** On a flop where only big mistakes are marked: never which play is right, for nobody has measured that. */
function markedText(d, i, t, opt) {
  const wrong = counts(grade(d, i, opt));
  const about = wrong ? i : d.marks.find((j) => against1(d, t, j)) ?? d.marks[0];
  return [wrong ? `${cap(ING[d.acts[i].t])} is a big mistake here.` : d.marks.length ? `Marked as a big mistake for this hand: ${markedPlays(d)}.` : "No play is marked as a big mistake for this hand.",
    about === undefined ? "" : (["f", "c"].includes(d.acts[about].t) && (crowded(d) === "price" ? d.acts[about].t === "c" : d.acts[about].t === "f") && third(d)) || against1(d, t, about), stand(d, t), d.acts[about]?.t === "c" && t.ahead > SAY.less && chasing(d), d.marks.some((j) => d.acts[j].t === "f") ? "" : behind(d, i)]; // beside a wrong fold, a word against calling would take the lesson back
}

const ideaOf = (d, j) => (judge(d.ev, d.limits, j).sure ? thought(d, table(d), j, d.ev.indexOf(Math.max(...d.ev))) : "");
/** breaks() of plain.js for a pot with several players; nothing where the solution is too rough to say. */
export const breaksMulti = (d, i) => (d.marks || d.multi.node.doubt === null ? [] : breaks(d, i, (j) => ideaOf(d, j)));
export function plainMulti(d, i, opt = {}) {
  const p = answer(d, i, opt);
  if (!p || p.code !== "reason") return p;
  return afterRight(d, i, p, opt, (j) => ideaOf(d, j), (said, main) => main.split(/(?<=\.) (?=[A-Z0-9])/).filter((s) => !again(said, s) && !/^Beyond that/.test(s)).join(" "), "");
}
function answer(d, i, opt) {
  const v = d.multi.node;
  const t = table(d);
  let idea = "";
  const out = (code, l, k) => {
    // As much as fits on a phone above the button, the most telling first.
    let text = "";
    for (const s of l.filter(Boolean)) if (!(/can still raise/.test(text) && /can still raise/.test(s)) && (!text || /very likely, not certain\.$/.test(s) /* what the answer rests on always stays */ || text.length + s.length < (idea ? 285 : 300))) text = join([text, s]);
    return { text, tip: told(d, `plain multi ${code}`, rules(d, t, k))[1], code };
  };
  if (d.marks) return out("marked", markedText(d, i, t, opt), null);
  const best = d.ev.indexOf(Math.max(...d.ev));
  if (v.doubt === null) return out("rough", [v.notYet === CHECKING ? CHECKING : `Take this answer as uncertain. ${v.notYet || v.many < 3 ? "In a spot like this" : "With this many players"} our solution is too rough to say which choice is right.`, stand(d, t), behind(d, i)], null);
  // Behind by exactly as much as the solution can be off is not graded either (values are rounded), so it is said here too.
  const near = closest(d, i) < 0 && KIND(d.acts[i]) !== KIND(d.acts[best]) && !counts(grade(d, i, opt)) ? i : closest(d, i);
  if (near >= 0) {
    if (another(d, near)) return out("again", [`${AGAIN}, so neither ${ING[d.acts[best].t]} nor ${ING[d.acts[near].t]} counts as a mistake.`, stand(d, t), behind(d, i)], null);
    if (!(d.limits[near] < 1e3)) return out("unseen", [`Our solver hardly looked at ${ING[d.acts[near].t]} here, so we cannot say how good it is.`, stand(d, t), behind(d, i)], null);
    return out("near", [`${cap(ING[d.acts[best].t])} and ${ING[d.acts[near].t]} are too close here for our solution to tell apart, so neither counts as a mistake.`, stand(d, t), behind(d, i)], null);
  }
  const wrong = judge(d.ev, d.limits, i).sure;
  if (wrong) idea = thought(d, t, i, best);
  const why = reasons(d, t, best, i).filter((s) => !idea || !again(idea, s));
  // A free showdown is reason enough for a hand in the middle, not for one that is usually ahead; and that others check says nothing about this one.
  const real = idea ? [idea] : why.slice(1).filter((x) => !/^Nearly all your hands/.test(x) && !(t.ahead >= SAY.more && /showdown for free/.test(x)));
  const verdict = real.length ? "" : `Beyond that, no single reason for ${ING[d.acts[best].t]} stands out.`;
  return out("reason", [wrong && under(judged(d, i, opt), idea || slip(d, t, i, best)), ...why, verdict, wrong && d.street === 1 && "Flops with this many players are solved roughly, so this is very likely, not certain."], KIND(d.acts[best]));
}
