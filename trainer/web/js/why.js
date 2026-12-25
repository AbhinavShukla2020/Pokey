// The instant explanation under every answer, worked out on the device from solver data. No Claude, no page.
//
//   why(d, i)   {lines, lead, tip, plain}: at most four short reasons, which of them says most, and one idea for other hands.
//               plain: {text, tip}, the same without figures, as a coach would say it (plain.js), or null. It is shown first
//   quiz(d)     one question to think about first: {q, options, right, after}, or null
//   hint(d)     something to look at before answering; it never names an action
import { bb, pct, sum } from "./util.js";
import { COMBOS, className, classOf, classSize, listed, rank, read, texture } from "./cards.js";
import { isAggro, preflopMix } from "./model.js";
import { because, mainOf as mainPlay, ruleFor } from "./because.js";
import { explain, holding, odds, villainOf } from "./drills.js";
import { chartFamily, modelLimper, outOfOrder, rangeMakeup } from "./tutor-facts.js";
import { becausePre, ideas } from "./preflop-why.js";
import { plain } from "./plain.js";
import { plainMulti } from "./plain-multi.js";
import { told } from "./told.js";
import { explained, fairTip, isReason } from "./realise.js";

const node = (d) => (d.view && typeof d.view.at === "function" && d.view.reach ? d.view : null);
const mainOf = (q) => q.indexOf(Math.max(...q));

/** Do the board cards alone make a pair or more? Then what everybody has is left out of "two pair or better". */
const shares = (board) => new Set(board.map(rank)).size < board.length || texture(board).some((x) => /^(flush|straight) on/.test(x));
/** Does the other player get here with draws that did not come in? Unknown without a solution. */
function missedDraws(d) {
  const v = node(d);
  if (!v || d.board.length < 5) return false;
  const [flop, turn] = [d.board.slice(0, 3), d.board.slice(0, 4)];
  const drew = (c, b) => read(c, b).draws.some((x) => x.k !== "backdoor");
  let [n, all] = [0, 0];
  listed(v.reach[1 - v.player]).forEach(([c, w]) => {
    const cs = COMBOS[c];
    if (cs.some((x) => d.hero.cards.includes(x))) return;
    all += w;
    if (read(cs, d.board).group < 2 && (drew(cs, turn) || drew(cs, flop))) n += w;
  });
  return n > 0.02 * all;
}
const LOOKS = { "flush draw out there": "open to a flush draw", "flush possible": "one where a flush is possible", "four to a flush": "one card from a flush", "one card to a straight": "one card from a straight", "flush on the board": "a flush by itself", "straight on the board": "a straight by itself", "two pair on the board": "one with two pair on it", "three of a kind on the board": "one with three of a kind on it", "four of a kind on the board": "one with four of a kind on it", "full house on the board": "a full house by itself" };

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

export function why(d, i) {
  if (d.multi) return { ...d.multi.why(i), plain: plainMulti(d, i) };
  const said = reasoned(d, i);
  // More equity than the price asks for is never left standing as if it settled the matter.
  const lines = explained(d, said.lines);
  return { ...said, lines, tip: lines.some(isReason) ? fairTip(said.tip) : said.tip, plain: plain(d, i) };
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
    pool.push({ q: `It costs ${bb(d.toCall)} bb to win ${bb(price.win)}. How often must a call win to break even?`, options: options.map((y) => y + "%"), right: options.indexOf(x), after: `${bb(d.toCall)} bb out of a final pot of ${bb(price.win + d.toCall)} is ${x}%${d.street === 3 || d.seats.some((s) => !s.folded && s.stack < 0.01) ? "" : ", before any later betting"}.` });
  }
  const s = strengths(d);
  if (s && o) {
    const [a, b] = [s[0].strong, s[1].strong];
    const even = Math.max(a, b) < 1.25 * Math.min(a, b) || Math.abs(a - b) < 0.02;
    pool.push({ q: `Who has more strong hands here, two pair or better${shares(d.board) ? " with their own cards" : ""}?`, options: ["You", o.name, "About even"], right: even ? 2 : a > b ? 0 : 1, after: `Two pair or better is ${pct(a)} of your range and ${pct(b)} of ${o.name}'s${shares(d.board) ? ", when what the board gives everybody is left out" : ""}.` });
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
  const t = texture(d.board).filter((x) => x !== "no flush").map((x) => LOOKS[x] || x).join(", ");
  const made = read(d.hero.cards, d.board);
  const lead = `The board is ${t}, and you have ${holding(made)}.`;
  if (p) return `${lead} A call needs ${pct(p.need)} equity. Which ${d.street === 3 ? `weaker hands${missedDraws(d) ? " and missed draws" : ""}` : "worse hands and draws"} would ${o.name} bet like this, and which better ones?`;
  return `${lead} ${s && Math.abs(s[0].strong - s[1].strong) > 0.02 ? `Think about who can hold ${shares(d.board) ? "more than the board gives everybody" : "two pair or better on this board"}.` : "Neither range has many more strong hands than the other."} If you bet, which worse hands call and which better ones fold?`;
}
