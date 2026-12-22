// The instant explanation under every answer, worked out on the device from solver data. No Claude, no page.
//
//   why(d, i)   {lines, lead, tip}: at most four short reasons, which of them says most, and one idea for other hands
//   quiz(d)     one question to think about first: {q, options, right, after}, or null
//   hint(d)     something to look at before answering; it never names an action
import { bb, pct, sum } from "./util.js";
import { COMBOS, className, classOf, classSize, rank, read, texture } from "./cards.js";
import { grade, isAggro, preflopMix } from "./model.js";
import { explain, holding, odds, villainOf } from "./drills.js";
import { chartFamily, clash, modelLimper, rangeMakeup } from "./tutor-facts.js";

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
  const mine = d.hero.cards;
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
  const cards = d.hero.cards;
  if (!d.street) {
    const odd = clash(d.view, classOf(...cards));
    if (odd !== null) out.push([6, `The chart contradicts itself here: ${className(odd)} does the opposite. Such a gap is noise from training, so take this answer as uncertain.`]);
    const aces = cards.filter((c) => rank(c) === 12).length;
    const kings = cards.filter((c) => rank(c) === 11).length;
    if (o) out.push([3, modelLimper(d, o.name) ? `The solver never limps from ${o.name}, so the app assumes a loose player there: about ${pct(seatShare(o.reach))} of hands, without the best ones.` : `${o.name} gets here with ${pct(seatShare(o.reach))} of hands.`]);
    if (o?.raised && aces === 1 && !kings && isAggro(best)) out.push([4, "Your ace leaves 3 ways to hold AA instead of 6, and 12 ways to hold AK instead of 16."]);
    const log = d.view?.log || [];
    if (!log.some((l) => l.a.t !== "f")) {
      const left = d.seats.filter((s, i) => !s.folded && i !== d.hero.seat).length;
      const played = 1 - (preflopMix(d.view).mix[d.acts.findIndex((a) => a.t === "f")] || 0);
      out.push([3, `With ${left} ${left === 1 ? "player" : "players"} still to act, ${d.seats[d.hero.seat].name} plays ${pct(played)} of hands here.`]);
    }
    return out;
  }
  const v = node(d);
  if (!v || !o) return out;
  const [me, he] = strengths(d);
  const gap = me.strong - he.strong;
  const kept = keeps(d);
  // Equity alone would say call. What the call is worth in the solution says otherwise, and that is the lesson.
  if (kept && best.t === "f" && kept.equity > kept.need + 0.03) out.push([5, `The equity looks like enough, but only if every card came for free. With later bets counted, a call ${kept.back > kept.need - 0.01 ? "only about breaks even" : `gets back about ${pct(Math.max(0, kept.back))} of the pot and needs ${pct(kept.need)}`}.`]);
  if (kept && best.t !== "f" && kept.equity < kept.need + 0.01 && kept.back > kept.need) out.push([5, `The equity alone would not pay for a call. It pays because more can be won on later streets: counted that way, a call gets back about ${pct(kept.back)} of the pot.`]);
  const m = v.mix;
  const passive = m ? sum(m.filter((_, i) => !isAggro(v.acts[i]))) : null;
  if (Math.abs(gap) > 0.04 && Math.max(me.strong, he.strong) > 1.25 * Math.min(me.strong, he.strong)) out.push([gap > 0 === isAggro(best) ? 4 : 2, `${gap > 0 ? "You have" : `${o.name} has`} more of the strongest hands: two pair or better is ${pct(gap > 0 ? me.strong : he.strong)} of ${gap > 0 ? "your range" : "that range"}, against ${pct(gap > 0 ? he.strong : me.strong)}.`]);
  if (d.toCall < 0.01 && passive !== null && (passive > 0.8 || passive < 0.35)) out.push([passive > 0.8 === !isAggro(best) ? 3.5 : 1, passive > 0.8 ? `Your whole range checks ${pct(passive)} of the time here.` : `Your whole range bets ${pct(1 - passive)} of the time here.`]);
  const b = blocking(d);
  const mineNow = read(cards, d.board);
  if (b && b.before > 0.04 && mineNow.group < 5 && (d.toCall > 0 || isAggro(best) || d.street === 3)) {
    const r = b.after / b.before;
    if (r < 0.87 && b.before - b.after > 0.015) out.push([4.5, `Your cards block some of the best hands: ${o.name} holds two pair or better ${pct(b.after)} of the time instead of ${pct(b.before)}.`]);
    else if (r > 1.13 && d.toCall > 0) out.push([2.5, `Your cards block weaker hands more than strong ones: ${o.name} holds two pair or better ${pct(b.after)} of the time, up from ${pct(b.before)}.`]);
  }
  const behind = Math.min(...d.seats.filter((s) => !s.folded).map((s) => s.stack));
  if (behind > 0.01 && behind / d.pot < 1.2 && d.street < 3) {
    if (mineNow.group >= 3 && mineNow.group < 5 && d.eq?.hand > 0.5 && best.t !== "f") out.push([3, `Stacks are short: ${bb(behind)} bb behind with ${bb(d.pot)} bb in the pot, so a good pair can play for everything more easily.`]);
  } else if (d.street < 3) out.push([1.5, last(d) ? "You act last on every later street, which makes calling and taking a free card worth more." : "You act first on every later street, so your hand wins a little less than its equity says."]);
  return out;
}

/** What a call before the river gets back once later betting is counted, as shares of the final pot. Null when unknown. */
function keeps(d) {
  const q = odds(d);
  const c = d.acts.findIndex((a) => a.t === "c");
  if (!q || !d.ev || d.proxy || d.street === 3 || c < 0 || typeof d.eq?.hand !== "number") return null;
  if (d.seats.some((s, i) => !s.folded && s.stack < 0.01 && i !== d.hero.seat) || d.seats[d.hero.seat].stack <= d.toCall + 0.01) return null; // all-in: no later betting
  return { need: q.need, equity: d.eq.hand, back: (d.ev[c] + d.toCall) / (q.win + d.toCall) };
}

const HIGH = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
/** Where the chart draws the line for hands like this one, in words. Null when the line is not clean enough to remember. */
function chartLine(d) {
  const f = chartFamily(d);
  if (!f || f.list.length < 3 || !f.list.some((x) => x.k === f.cls)) return null;
  const runs = [];
  f.list.forEach((x, i) => {
    if (x.play < 0.5) return;
    if (runs.at(-1)?.end === i - 1) runs.at(-1).end = i;
    else runs.push({ at: i, end: i });
  });
  if (runs.length && runs[0].at > 0) return null;
  // Suited aces really do pick up again at the bottom, for their straights. Anywhere else a gap is noise in the
  // chart: a single stray hand is left out, more than that means there is no line to teach.
  if (runs.length > 1 && !(f.kind === "suited" && f.high === 12 && runs.length === 2)) {
    const stray = runs.splice(1).flatMap((x) => f.list.slice(x.at, x.end + 1));
    if (stray.length > 1 || stray.some((x) => x.k === f.cls)) return null;
  }
  const nm = (i) => className(f.list[i].k);
  const [does, does1, not, not1] = !f.fold ? ["raise", "raises", "check", "checks"] : (d.view.log || []).some((l) => isAggro(l.a)) ? ["continue", "continues", "fold", "folds"] : ["play", "plays", "fold", "folds"];
  const kind = f.kind === "pair" ? "pocket pair" : `${f.kind} ${HIGH[f.high]}-high hand`;
  const mine = f.list.find((x) => x.k === f.cls);
  const edge = mine && mine.play > 0.3 && mine.play < 0.7 ? ` ${className(f.cls)} is on the edge and can go either way.` : "";
  if (!runs.length) return edge || f.list.some((x) => x.play > 0.15) ? `${kind}s mostly ${not}.${edge}` : `every ${kind} ${not1}.`;
  const end = runs[0].end;
  if (end === f.list.length - 1) return `every ${kind}${f.list.length < (f.kind === "pair" ? 13 : f.high) ? " that gets here" : ""} ${does1}.${edge}`;
  if (runs[1]) return `${kind}s ${does} down to ${nm(end)}, and again ${runs[1].at === runs[1].end ? `with ${nm(runs[1].at)}` : `from ${nm(runs[1].at)} to ${nm(runs[1].end)}`}. The others mostly ${not}.${edge}`;
  return end === 0 ? `${nm(0)} is the only ${kind} that ${does1}${edge && f.list[0].k === f.cls ? ", and only some of the time" : ""}.${edge && f.list[0].k !== f.cls ? edge : ""}` : `${kind}s ${does} down to ${nm(end)} and mostly ${not} below that.${edge}`;
}

/** One idea to carry over, true for this very decision: what it advises is what the solver does here. */
export function tip(d) {
  let main = mainOf(d.freq);
  // Several sizes that add up to more than checking are a bet, not a check.
  const bets = d.freq.map((f, i) => (isAggro(d.acts[i]) ? f : 0));
  if (d.street && !isAggro(d.acts[main]) && sum(bets) > d.freq[main]) main = mainOf(bets);
  const best = d.acts[main];
  const seat = d.seats[d.hero.seat].name;
  if (!d.street) {
    const n = raisesIn(d);
    const odd = clash(d.view, classOf(...d.hero.cards));
    if (odd !== null) return "When a chart breaks its own pattern, trust the pattern. Compare the price with your equity, and give one odd hand no weight.";
    const line = chartLine(d);
    const o = villainOf(d);
    const deep = d.stackSize && d.stackSize !== 100 ? ` with ${bb(d.stackSize)} bb` : "";
    const callers = (d.view?.log || []).filter((l) => l.a.t === "c" && l.seat !== d.hero.seat).length;
    const blinds = o && d.seats.length > 2 && [seat, o.name].every((x) => x === "SB" || x === "BB");
    const limped = best.t === "c" ? "Against a limp you can also just call: a cheap look at the flop, for hands that would rather not build a pot yet."
      : `Raise limpers with hands that are glad to be called by worse ones, and ${d.acts.some((a) => a.t === "x") ? "see a free flop with the rest" : "do not get involved with the rest"}.`;
    if (!line) {
      if (!n) return callers ? limped : "First in, count the players still to act before you look at your cards. The more there are, the better the hand has to be.";
      if (n === 1) return blinds ? "Blind against blind, one player acts first on every street. That player needs the better hand to go on." : "Look at the raiser's seat before your cards. The earlier it is, the stronger the hands you are up against.";
      return `Against a ${n + 1}-bet, compare your hand with the few hands that raise again, not with all those that open. ${best.t === "f" ? "Many fine opening hands become folds." : "What counts is how you do against those."}`;
    }
    const where = !n ? (callers ? `From ${seat} against ${callers > 1 ? "limpers" : "a limp"}` : `First in from ${seat}`) : `From ${seat} against ${o?.name || "the"}${o ? "'s" : ""} ${n > 1 ? `${n + 1}-bet` : "raise"}`;
    const idea = !n ? (callers ? (best.t === "c" ? "Playing does not always mean raising: this hand mostly calls." : "Raise with hands that are glad to be called by worse.") : seat === "SB" ? "Only one player is left, but you act first after the flop." : "The later the seat, the more hands you can play.")
      : n > 1 ? "Each further raise stands for stronger hands, so fewer of yours go on."
        : blinds ? (seat === "BB" ? (best.t === "f" ? "Acting last after the flop does not make up for cards this weak." : "You act last after the flop, which helps your weaker hands.") : "You act first after the flop, which hurts your weaker hands.")
          : best.t === "f" || Math.max(...d.freq) < 0.7 ? "The earlier the raiser's seat, the fewer hands go on." : "The later the raiser's seat, the more hands go on.";
    const whole = `${where}${deep}, ${line} ${idea}`;
    return whole.length > 220 ? `${where}${deep}, ${line}` : whole;
  }
  const made = read(d.hero.cards, d.board);
  const eq = d.eq?.hand ?? null;
  const river = d.street === 3;
  const draw = made.group < 5 && made.draws.some((x) => x.k !== "backdoor");
  const pair = made.group >= 2 && made.group < 5;
  // A pair with a gutshot goes on because of the pair. The gutshot only matters when it bets.
  const drawing = draw && !(pair && made.draws.every((x) => x.k === "gutshot" || x.k === "backdoor"));
  const top = made.cat === "top pair" || made.cat === "overpair";
  // A full house made mostly by the board is a bluff-catcher, whatever it is called.
  const strong = made.group >= 5 && (eq === null || eq > 0.6);
  // Two pair or better that the board makes ordinary: neither strong nor "nothing".
  const plain = made.group >= 5 && !strong;
  const g = d.ev && !d.proxy ? grade(d, main) : null;
  const kinds = new Set(d.acts.filter((_, i) => d.freq[i] >= 0.2).map((a) => (isAggro(a) ? "r" : a.t)));
  if (g?.close && kinds.size > 1) return "When two choices are worth the same, take the one that leaves you the easier decisions later. Save your effort for spots where they differ.";
  if (d.toCall > 0) {
    const need = pct(odds(d)?.need ?? 0);
    if (river) {
      if (best.t === "f") return `On the river only the price and the bluffs count. This call has to win ${need} of the time: if you cannot name enough bluffs for that, fold.`;
      if (isAggro(best) && plain) return "Raise a made hand that is not far ahead only when worse hands call or better ones fold. Otherwise call.";
      if (isAggro(best)) return strong ? "Raise the river when worse hands can still call. If only better ones would, just call." : "A river bluff raise needs a hand that cannot win by calling, and a bet that looks thin enough to fold.";
      return strong ? "Raise a strong hand on the river only if enough worse hands call the raise. If mostly better ones do, call." : `A river call does not have to be right most of the time. At this price it has to win ${need}, so count the hands that would bluff like this.`;
    }
    const kept = keeps(d);
    const best0 = d.ev && !d.proxy ? d.acts[d.ev.indexOf(Math.max(...d.ev))] : best;
    if ((best.t === "c" && best0.t === "f") || (best.t === "f" && best0.t === "c")) return "When a call is worth about as much as a fold, start with the price. Compare it with your equity before anything else.";
    const ends = Math.min(...d.seats.filter((s) => !s.folded).map((s, _, l) => (s === d.seats[d.hero.seat] ? s.stack - d.toCall : s.stack))) < 0.01; // nothing left to bet after a call
    if (best.t === "c" && ends) return `Facing an all-in, only two things count: the price and how often you win. Here a call needs ${need}.`;
    if (best.t === "f") {
      if (kept && kept.equity > kept.need + 0.03) return "Pot odds assume you see every card. When you will often face another bet and have to fold, you need clearly more equity than the price says.";
      if (plain) return "Two pair or better is not always strong. When the board helps the other range as much, it can be a fold to a big bet.";
      if (drawing) return "A draw needs the right price or the chance to win more when it comes in. When the bet is too big for both, let it go.";
      if (pair) return "The bigger the bet, the better a pair has to be to go on. When most of what bets has you beaten, fold early and lose little.";
      return "With no pair and little to improve to, even a fair price is a loss. Keep your calls for hands that can become the best one.";
    }
    if (isAggro(best)) {
      if (strong) return "Raise a strong hand when worse ones will pay, most of all when later cards could slow them down.";
      if (plain) return "Raise a made hand that is not far ahead only when worse hands call or better ones fold. Otherwise call.";
      if (draw) return "A draw makes a good raise when some better hands will fold and it can still improve when they do not.";
      if (pair && eq !== null && eq < 0.5) return "Raise a single pair that is not ahead only when enough hands fold. Without those folds, call or let it go.";
      if (pair) return "Raise a single pair when worse hands and draws will still go on. If only better ones would, call instead.";
      return "The best bluff raises are hands too weak to call that can still improve.";
    }
    if ((strong || pair) && !drawing && !d.acts.some(isAggro)) return "Good made hands go on against a raise and weak ones do not. The bigger the raise, the better the hand has to be.";
    if (strong) return "A strong hand does not have to raise. Call when a raise would mostly chase away the hands you beat.";
    if (plain) return "Two pair or better is not always strong. When the board helps the other range as much, call and leave the raising to better hands.";
    if (drawing) return "With a draw, add up the price, the cards that help, and what you can still win when they come.";
    if (top) return "Facing a bet, top pair and overpairs mostly call. A raise tends to fold the hands you beat and keep the ones that beat you.";
    if (pair) return "A middling pair calls to beat bluffs, not to win a big pot. The bigger the bet, the better the pair has to be.";
    return "A hand without a pair can call when the price is low and it may still win, by beating bluffs or by improving. A bigger bet changes that.";
  }
  if (isAggro(best)) {
    const size = (best.to - d.seats[d.hero.seat].bet) / d.pot;
    if (strong || (top && (eq === null || eq > 0.55))) return "When you bet for value, name the worse hands that call. If you can name plenty, bet, and size it by how strong they are.";
    if (plain) return "Before you bet a made hand that is not far ahead, compare the worse hands that call with the better ones that do.";
    if (draw && eq !== null && eq > 0.55) return "A hand that is ahead now can bet to charge the ones that still need a card. If it also has a draw, being called hurts less.";
    if (draw) return "Good bluffs have a way to improve. A draw can win at once when they fold and still get there when they call.";
    if (pair && !river) return "Bet a modest pair when the hands that fold still had a fair chance to beat you. If they had little, check.";
    if (pair && eq !== null && eq < 0.35) return `A weak pair can be a bluff on the river, when it wins too rarely by checking. A bet of ${best.allin ? "everything" : pct(size) + " of the pot"} needs folds ${pct(size / (1 + size))} of the time.`;
    if (pair) return "Before a thin river bet, compare the worse hands that call with the better ones that do. Without enough worse ones, check.";
    if (river && eq !== null && eq > 0.5) return "Before a thin river bet, compare the worse hands that call with the better ones that do. Without enough worse ones, check.";
    return `A bet of ${best.allin ? "everything" : pct(size) + " of the pot"} with nothing pays for itself when they fold ${pct(size / (1 + size))} of the time. ${river ? "On the river that is all it can win by." : "Any chance to improve is extra."}`;
  }
  if (river) {
    if (pair && !top && eq !== null && eq < 0.35) return "A weak pair still wins now and then by checking. Turn it into a bluff only when enough better hands fold.";
    if (!plain && eq !== null && eq < 0.2) return "Not every missed hand has to bluff the river. When the hands you want to fold will not, giving up is the cheapest choice.";
    return "On the river, bet only if worse hands call or better ones fold. When neither happens often enough, check and see who wins.";
  }
  if (strong || top) return "Checking a good hand is not giving up. It keeps weaker hands in the pot and protects the rest of your checks.";
  if (drawing) return last(d) ? "A draw does not have to bet. Checking back takes the next card for free, and nobody can raise you off it." : "A draw does not have to bet. Checking first keeps the pot small while you see what the other player does.";
  if (pair || plain || (eq !== null && eq > 0.45)) return "Hands in the middle like to check: a bet mostly folds what they beat and gets called by what beats them.";
  if (!last(d) && v80(d)) return "When you act first and the other range is at least as strong, check nearly everything. You can still call or raise afterwards.";
  return last(d) ? "With nothing, checking back costs nothing and shows you one more card. Bluff first with hands that can improve." : "A weak hand with little to improve to does not need to bluff. Check, and give it up cheaply if they bet.";
}
const v80 = (d) => {
  const v = node(d);
  return !!v?.mix && sum(v.mix.filter((_, i) => !isAggro(v.acts[i]))) > 0.8 && (d.eq?.range ?? 1) <= 0.52;
};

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
    pool.push({ q: `It costs ${bb(d.toCall)} bb to win ${bb(price.win)}. How often must a call win to break even?`, options: options.map((y) => y + "%"), right: options.indexOf(x), after: `${bb(d.toCall)} out of a final pot of ${bb(price.win + d.toCall)} is ${x}%${d.street === 3 || d.seats.some((s) => !s.folded && s.stack < 0.01) ? "" : ", before any later betting"}.` });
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
  if (!d.street && o && !modelLimper(d, o.name)) {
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
    return `${o && !modelLimper(d, o.name) ? `${o.name} gets here with ${pct(seatShare(o.reach))} of hands. ` : ""}${p ? `A call would need ${pct(p.need)} equity. ` : ""}Does your hand play well against that range, and will you act first or last after the flop?`;
  }
  const s = strengths(d);
  const t = texture(d.board).filter((x) => x !== "no flush").map((x) => ({ "flush draw out there": "open to a flush draw", "flush possible": "one where a flush is possible" })[x] || x).join(", ");
  const made = read(d.hero.cards, d.board);
  const lead = `The board is ${t}, and you have ${holding(made)}.`;
  if (p) return `${lead} A call needs ${pct(p.need)} equity. Which ${d.street === 3 ? "weaker hands and missed" : "worse hands and"} draws would ${o.name} bet like this, and which better ones?`;
  return `${lead} ${s && Math.abs(s[0].strong - s[1].strong) > 0.02 ? `Think about who can hold two pair or better on this board.` : "Neither range has many more strong hands than the other."} If you bet, which worse hands call and which better ones fold?`;
}
