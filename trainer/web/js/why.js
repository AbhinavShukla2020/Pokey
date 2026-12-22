// The instant explanation under every answer, worked out on the device from solver data. No Claude, no page.
//
//   why(d, i)   {lines, lead, tip}: at most four short reasons, which of them says most, and one idea for other hands
//   quiz(d)     one question to think about first: {q, options, right, after}, or null
//   hint(d)     something to look at before answering; it never names an action
import { bb, pct, sum } from "./util.js";
import { COMBOS, className, classOf, classSize, rank, read, texture } from "./cards.js";
import { grade, isAggro, preflopMix } from "./model.js";
import { because } from "./because.js";
import { explain, holding, odds, villainOf } from "./drills.js";
import { chartFamily, clash, modelLimper, rangeMakeup } from "./tutor-facts.js";

const node = (d) => (d.view && typeof d.view.at === "function" && d.view.reach ? d.view : null);
const mainOf = (q) => q.indexOf(Math.max(...q));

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
const raisesIn = (d) => (d.view?.log || []).filter((l) => isAggro(l.a)).length;
const seatShare = (r) => sum(Array.from(r, (w, k) => w * classSize(k))) / 1326;

/** Before the flop: whose range it is up against, what the cards block, how many are still to act. After it: because.js. */
function reasons(d) {
  if (d.street) return [];
  const o = villainOf(d);
  const best = d.acts[mainOf(d.freq)];
  const out = [];
  const cards = d.hero.cards;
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
  // After the flop the idea belongs to the reason. Without one (a hand that never gets here), a rule that always holds.
  const b = because(d, main);
  if (b) return b.tip;
  const q = odds(d);
  return q ? `Start with the price: here a call has to win ${pct(q.need)} of the time.` : "Bet when worse hands call or better hands fold. When neither happens often enough, check.";
}

export function why(d, i) {
  if (d.multi) return d.multi.why(i);
  const base = explain(d, i);
  const b = d.street ? because(d, i) : null;
  if (b) {
    // The reason first, then what it is worth, then the hand. Whatever the reason has said already is not said again.
    const said = /price asks for|the price asks/.test(b.lead);
    const rest = base.filter((t) => !(b.code === "noise" && /in the same solution/.test(t))).map((t) => (said ? t.replace(/, with \d+% equity against .*$/, ".") : t));
    return { lines: [b.lead, ...rest, b.extra].filter(Boolean).slice(0, 4), lead: 0, tip: b.tip };
  }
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
