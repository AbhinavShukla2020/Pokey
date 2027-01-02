// The instant explanation under every answer, worked out on the device from solver data. No Claude, no page.
//
//   why(d, i)   {lines, lead, tip, plain}: at most four short reasons, which of them says most, and one idea for other hands.
//               plain: {text, tip}, the same without figures, as a coach would say it (plain.js), or null. It is shown first
//   quiz(d)     one question to think about first: {q, options, right, after}, or null
//   hint(d)     a question to think about before answering (hints.js)
import { bb, pct, sum } from "./util.js";
import { COMBOS, className, classOf, classSize, listed, rank, read, texture } from "./cards.js";
import { grade, kindOf, kindOff, isAggro, preflopMix } from "./model.js";
import { TIP, because, mainOf as mainPlay, ruleFor } from "./because.js";
import { explain, holding, odds, villainOf } from "./drills.js";
import { chartFamily, modelLimper, outOfOrder, rangeMakeup } from "./tutor-facts.js";
import { tsolverPre } from "./trust.js";
import { standing } from "./tsolver.js";
import { becausePre, ideas, standardMix } from "./preflop-why.js";
import { TIMES, plain, betIs, gapWhy, priced } from "./plain.js";
import { plainMulti } from "./plain-multi.js";
import { told } from "./told.js";
import { shares } from "./hints.js";
export { hint } from "./hints.js";
import { explained, fairTip, isReason } from "./realise.js";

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

/** Until equity and the raise have been looked into (see preflop-why.js): what the chart itself says about the hand. */
function reasons(d) {
  if (d.street) return [];
  const odd = outOfOrder(d.view, classOf(...d.hero.cards));
  if (odd !== null) return ["Take this answer as uncertain: a hand next to it on the chart does the opposite."];
  const o = villainOf(d);
  return o ? [modelLimper(d, o.name) ? `The solver never limps from ${o.name}, so the app assumes a loose player there: about ${pct(seatShare(o.reach))} of hands, without the best ones.` : `${o.name} gets here with ${pct(seatShare(o.reach))} of hands.`] : [];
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
  // Several sizes that add up to more than checking are a bet, not a check.
  const main = d.street ? mainPlay(d) : mainOf(d.freq);
  const best = d.acts[main];
  const seat = d.seats[d.hero.seat].name;
  if (kindOff(d)) return TIP.unsure;
  if (!d.street) {
    const b = becausePre(d);
    if (b && ["odd", "rough", "noise", "short all-in", "against the price", "folds pay", "sizes disagree", "same"].includes(b.code)) return told(d, b.code, b.tips)[1];
    if (outOfOrder(d.view, classOf(...d.hero.cards)) !== null) return "When a chart breaks its own pattern, trust the pattern. Compare the price with your equity, and give one odd hand no weight.";
    const n = raisesIn(d);
    const line = chartLine(d);
    const o = villainOf(d);
    const deep = d.stackSize && d.stackSize !== 100 ? ` with ${bb(d.stackSize)} bb` : "";
    const callers = (d.view?.log || []).filter((l) => l.a.t === "c" && l.seat !== d.hero.seat).length;
    const pool = [...(b?.tips || []), ...ideas(d).filter((x) => x[0] !== "goes on")];
    if (!line) return (pool.length && told(d, "pre", pool)[1]) || (n ? "Compare your hand with the hands that raise like this, not with all those that are dealt." : callers ? "With limpers in, expect a call. Raise with hands that do well once they are called." : "First in, count the players still to act before you look at your cards. The more there are, the better the hand has to be.");
    const where = !n ? (callers ? `From ${seat} against ${callers > 1 ? "limpers" : "a limp"}` : `First in from ${seat}`) : `From ${seat} against ${o?.name || "the"}${o ? "'s" : ""} ${n > 1 ? `${n + 1}-bet` : "raise"}`;
    // The line on the chart is the rule. What is added to it may change, and stays away when it was read a moment ago.
    const idea = b ? told(d, "idea", ideas(d), 6)[1] : "";
    const whole = `${where}${deep}, ${line}${idea ? ` ${idea}` : ""}`;
    return whole.length > 220 ? `${where}${deep}, ${line}` : whole;
  }
  // After the flop the idea belongs to the reason. Without one (a hand that never gets here), a rule that always holds.
  const b = because(d, main);
  if (b) return ruleFor(d, b);
  const q = odds(d);
  return q ? `Start with the price: here a call has to win ${pct(q.need)} of the time.` : "Bet when worse hands call or better hands fold. When neither happens often enough, check.";
}

/** Before the flop by the chart of tsolver.js nobody solved anything: the words speak of the chart. */
const ofChart = (t) => t.replace(/\b([Tt])he solver('s)?\b/g, "$1he chart$2").replace(/\bSolver play\b/g, "The chart's play");
export function why(d, i, opt) {
  const x = whyOf(d, i, opt);
  if (d.street || d.multi || !tsolverPre() || !standing(d)) return x;
  return { ...x, lines: x.lines.map(ofChart), tip: ofChart(x.tip || ""), plain: x.plain && { ...x.plain, text: ofChart(x.plain.text || ""), tip: ofChart(x.plain.tip || "") } };
}
function whyOf(d, i, opt) {
  if (d.multi) return { ...d.multi.why(i), plain: plainMulti(d, i, opt) };
  // This play has no verdict by the chart of tsolver.js: what the chart does and why there is none, and no figures that argue for one side.
  const gap = !d.street && !d.proxy && d.acts?.[i] && grade(d, i, opt).gap;
  if (gap && standing(d)?.at.graded) return { lines: [`Take this answer as uncertain. ${standardMix(d)}. ${gapWhy(gap)}.`], lead: 0, tip: "", plain: plain(d, i, opt) };
  // The chart makes this play and our own count has another one ahead: no reasons, as if it were settled.
  const ahead = !d.street && !d.proxy && d.acts?.[i] && grade(d, i, opt).behind;
  if (ahead) return { lines: [`Take this answer as uncertain. The chart often ${{ fold: "folds", call: "calls", raise: "raises" }[kindOf(d.acts[i])]} this hand here, but our own count puts a ${ahead} ahead.`], lead: 0, tip: reasoned(d, i).tip, plain: plain(d, i, opt) };
  const said = reasoned(d, i);
  // More equity than the price asks for is never left standing as if it settled the matter.
  const lines = explained(d, said.lines);
  return { ...said, lines, tip: lines.some(isReason) ? fairTip(said.tip) : said.tip, plain: plain(d, i, opt) };
}
function reasoned(d, i) {
  const base = explain(d, i);
  const b = d.street ? because(d, i) : null;
  if (b) {
    // The reason first, then what it is worth, then the hand. Whatever the reason has said already is not said again.
    const said = /price asks for|the price asks/.test(b.lead);
    const rest = base.filter((t) => !(b.code === "noise" && /in the same solution/.test(t))).map((t) => (said ? t.replace(/, with \d+% equity against .*$/, ".") : t));
    return { lines: [b.lead, ...rest, b.extra].filter(Boolean).slice(0, 4), lead: 0, tip: ruleFor(d, b) };
  }
  const p = becausePre(d);
  if (p) {
    const same = p.code === "same" || p.code === "noise";
    const rest = base.filter((t) => !(p.said && /^It has \d+% equity/.test(t)) && !/in the same solution/.test(t) && !(same && /^This is close/.test(t)));
    return { lines: [p.lead, ...rest, p.extra].filter(Boolean).slice(0, 4), lead: 0, tip: tip(d) };
  }
  // The first line repeats what the action tiles show already, so it leads only when there is nothing else.
  return { lines: [...base, ...reasons(d)], lead: Math.min(1, base.length - 1), tip: tip(d) };
}

/* ---------- a question first ---------- */

const hash = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** How often a call has to win, as options: the right one and two that are clearly something else. */
function often(need, seed) {
  const [y, word] = TIMES.reduce((a, b) => (Math.abs(b[0] - need) < Math.abs(a[0] - need) ? b : a));
  const walk = (l, far) => l.reduce((a, x) => (far(x[0], a.length ? a.at(-1)[0] : y) ? [...a, x] : a), []);
  const less = walk(TIMES.filter((x) => x[0] < y).reverse(), (x, z) => x <= z / 1.45).slice(0, 2);
  const more = walk(TIMES.filter((x) => x[0] > y), (x, z) => x >= z * 1.45).slice(0, 2);
  const sets = [less.length > 1 && less, less[0] && more[0] && [less[0], more[0]], more.length > 1 && more].filter(Boolean); // the right one is not always in the middle
  const list = [[y, word], ...sets[seed % sets.length]].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  return { options: list.map((x) => cap(x)), right: list.indexOf(word) };
}
/** How many of all hands somebody plays. */
const HANDS = [[0.05, "one hand in twenty"], [1 / 7, "one hand in seven"], [0.25, "one hand in four"], [0.4, "two hands in five"], [0.6, "three hands in five"], [0.8, "four hands in five"]];
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** Two strong hands that one side holds at least three times as often as the other, by name. */
function onlyOurs(d, mine, theirs) {
  const of = (r) => {
    const t = {};
    const all = sum(listed(r).map(([c, w]) => (COMBOS[c].some((x) => d.board.includes(x)) ? 0 : w)));
    for (const [c, w] of listed(r)) if (!COMBOS[c].some((x) => d.board.includes(x)) && read(COMBOS[c], d.board).group >= 5) t[className(classOf(...COMBOS[c]))] = (t[className(classOf(...COMBOS[c]))] || 0) + w / all;
    return t;
  };
  const [a, b] = [of(mine), of(theirs)];
  return Object.entries(a).filter(([k, w]) => w > 0.004 && w > 3.2 * (b[k] || 0)).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k]) => k);
}

export function quiz(d) {
  const o = villainOf(d);
  const pool = [];
  const price = odds(d);
  if (price && price.need > 0.05) {
    const later = d.street === 3 || d.seats.some((s) => !s.folded && s.stack < 0.01) ? "" : ", before any later betting";
    pool.push({ q: `It costs ${bb(d.toCall)} bb to win ${bb(price.win)} bb. About how often must a call win to break even?`, ...often(price.need, hash(d.key + d.toCall)),
      after: `${priced(d)}${later}.${{ cheap: " The smaller the bet is next to the pot, the less often you have to be right.", dear: " The bigger the bet is next to the pot, the more often you have to be right." }[betIs(d)] || ""}` });
  }
  const s = strengths(d);
  if (s && o) {
    const [a, b] = [s[0].strong, s[1].strong];
    const even = Math.max(a, b) < 1.25 * Math.min(a, b) || Math.abs(a - b) < 0.02;
    const [who, whose, other] = a > b ? ["You hold", "in your range", `${o.name}'s`] : [`${o.name} holds`, `in ${o.name}'s range`, "yours"];
    const l = even ? [] : a > b ? onlyOurs(d, d.view.reach[d.view.player], o.reach) : onlyOurs(d, o.reach, d.view.reach[d.view.player]);
    pool.push({ q: `Who has more strong hands here, two pair or better${shares(d.board) ? " with their own cards" : ""}?`, options: ["You", o.name, "About even"], right: even ? 2 : a > b ? 0 : 1,
      after: even ? `You and ${o.name} hold such hands about equally often here.` : `${who} them clearly more often.${l.length ? ` ${l.join(" and ")} ${l.length > 1 ? "are" : "is"} ${whose} far more often than in ${other}.` : ""}` });
    if (d.eq?.range) {
      const e = d.eq.range;
      const even = Math.abs(e - 0.5) < 0.02;
      const small = Math.abs(e - 0.5) < 0.05 ? "a little" : "clearly";
      pool.push({ q: "Whose whole range is ahead on average?", options: ["Yours", `${o.name}'s`, "About even"], right: even ? 2 : e > 0.5 ? 0 : 1,
        after: even ? `Dealt out to the end, your hands and ${o.name}'s win about equally often.` : `Dealt out to the end, ${e > 0.5 ? "your" : `${o.name}'s`} hands win ${small} more often on average. That is about all hands together, not about the one you hold.` });
    }
  }
  if (!d.street && o && !modelLimper(d, o.name)) {
    const x = seatShare(o.reach);
    const r = HANDS.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a));
    const k = Math.min(Math.max(0, HANDS.indexOf(r) - 1), HANDS.length - 3);
    const y = x / r[0];
    const about = Math.abs(y - 1) < 0.08 ? "about" : y > 1.2 ? "more than" : y > 1 ? "a little more than" : y < 0.8 ? "less than" : "a little less than";
    pool.push({ q: `Roughly how many hands does ${o.name} play this way?`, options: HANDS.slice(k, k + 3).map((z) => cap(z[1])), right: HANDS.indexOf(r) - k, after: `${o.name} plays ${about} ${r[1]} this way.` });
  }
  return pool.length ? pool[hash(d.key + d.hero.cards) % pool.length] : null;
}
