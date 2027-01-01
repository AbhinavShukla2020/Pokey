// Progress by situation: where the big blinds go, how sure that is, whether it is getting better, and what
// to look at again. Pure functions, no page and no storage, on top of the answers from leaks.flatten().
//
// Money: `l` on an answer is what the choice gave up in big blinds. A best or good answer counts as nothing
// lost, because the solver's own values are not finer than that. Preflop answers have no value in big blinds
// until the app has prices for them, so preflop is counted in answers off the solver's play instead.
import { openerShut } from "./trust.js";
import { sum, clamp, day } from "./util.js";
import { STREETS } from "./model.js";
import { MIN_TENDENCY, averaged, compare, drillWeights, rated, sureness } from "./leaks.js";
import { compareSets, isTough, patterns } from "./patterns.js";
import { leanOf } from "./lean.js";
import { playersOf } from "./crowd.js";

/** Hands before a situation gets a number at all, and before it can be called sure. */
export const MIN_SKILL = 20;
const SURE = 80;
/** Only the latest answers in a situation count, so a leak that has been fixed fades. */
const RECENT = 150;
const Z90 = 1.645;

const mean = (l) => (l.length ? sum(l) / l.length : 0);
const wrong = (h) => h.score < 100;
/** Big blinds given up by an answer, or null when it has no value in big blinds. */
export const lossOf = (h) => (typeof h.l !== "number" ? null : wrong(h) ? Math.max(0, h.l) : 0);

/* ---------- which situation an answer belongs to ---------- */

const ORDER = ["SB", "BB", "UTG", "UTG1", "UTG+1", "LJ", "HJ", "CO", "BTN"];
const POT = [[/4-?bet/i, "4bet"], [/3-?bet/i, "3bet"], [/limp/i, "limped"], [/raised|single/i, "raised"]];
const POT_NAME = { raised: "Raised pot", "3bet": "3-bet pot", "4bet": "4-bet pot", limped: "Limped pot", multi: "Three or more players", other: "Other pots" };

/** What the player faces before the flop, from the line kept in the answer's key. */
function preflopSpot(h) {
  const line = String(h.k || "").split("|")[1];
  if (line === undefined || !String(h.k).startsWith("pf")) return "open";
  const acts = line.split(" ").filter(Boolean);
  const up = (t) => t[0] === "r" || t === "a";
  const raises = acts.filter(up).length;
  if (!raises) return acts.includes("c") ? "limpers" : "open";
  if (raises === 1) return acts.slice(acts.findIndex(up)).includes("c") ? "squeeze" : h.p === "BB" ? "bb" : "vsopen";
  return raises === 2 ? "vs3bet" : "vs4bet";
}
const PRE = {
  open: ["Opening the pot", "Everyone has folded to you"], bb: ["Big blind defence", "In the big blind against one raise"], vsopen: ["Facing an open", "A raise in front of you, outside the big blind"],
  squeeze: ["Raise and a call", "Someone opened and someone called"], limpers: ["Against limpers", "Someone has only called the big blind"], vs3bet: ["Facing a 3-bet", "Your raise was raised"], vs4bet: ["Facing a 4-bet or more", "The third raise is in"],
};

/** {id, street, pot, side: "ip"|"oop"|null, act: "bet"|"face"|null}. `act` is whether the player may bet or has to answer one. */
export function situation(h) {
  if (!h.s) {
    const spot = preflopSpot(h);
    return { id: "pre-" + spot, street: 0, spot, pot: null, side: null, act: null };
  }
  const title = String(h.n || "");
  const who = playersOf(h);
  const names = who.seats || [];
  const pot = who.n > 2 ? "multi" : POT.find(([re]) => re.test(title.replace(/^[^,]*,/, "")))?.[1] || "other";
  const me = ORDER.indexOf(h.p);
  const them = names.filter((n) => n !== h.p).map((n) => ORDER.indexOf(n)).filter((i) => i >= 0);
  const side = me < 0 || !them.length ? null : them.every((i) => i < me) ? "ip" : "oop";
  const act = h.x.some((a) => a.t === "f") ? "face" : "bet";
  return { id: [pot, side || "any", h.s, act].join("-"), street: h.s, pot, side, act };
}

/** The situation in a few words: "River, facing a bet". `full` adds the pot and the seat. */
export function sayWhere(s, full = true) {
  if (!s.street) return PRE[s.spot][0];
  const what = `${STREETS[s.street]}, ${s.act === "face" ? "facing a bet" : "no bet yet"}`;
  return full ? `${what}, ${s.side === "ip" ? "in position" : s.side === "oop" ? "out of position" : "either seat"}, ${POT_NAME[s.pot].toLowerCase()}` : what;
}
export const rowName = (pot, side) => [POT_NAME[pot], side === "ip" ? "you act last" : side === "oop" ? "you act first" : ""];

/* ---------- how much, and how sure ---------- */

/**
 * The average of a sample with a 90% range. One imagined further answer, as bad as a usual mistake, is
 * added for the range, so that a lucky run without mistakes is not taken for perfection.
 */
export function estimate(values, usual) {
  const n = values.length;
  if (!n) return { n, avg: 0, lo: 0, hi: 0 };
  const avg = mean(values);
  const more = [...values, usual];
  const m = mean(more);
  const sd = Math.sqrt(sum(more.map((x) => (x - m) ** 2)) / n);
  const half = (Z90 * sd) / Math.sqrt(n);
  return { n, avg, lo: Math.max(0, avg - half), hi: Math.max(m, avg) + half };
}
/** "none" | "early" | "fair" | "sure": how far a number can be trusted, by hands and by the width of its range. */
export function sureOf(e) {
  if (e.n < MIN_SKILL) return "none";
  const width = (e.hi - e.lo) / 2 / Math.max(e.avg, 0.02);
  return e.n >= SURE && width < 0.6 ? "sure" : e.n >= SURE / 2 && width < 1 ? "fair" : "early";
}
export const SURE_SAY = { none: "Not enough spots yet", early: "Early sign", fair: "Fairly sure", sure: "Sure" };

/**
 * One situation's numbers. per100 is in bb (unit "bb") or in answers off the solver's play (unit "hands").
 * Hard spots are never mixed with plain ones: with too few plain answers the number is that of the hard ones alone and `hard` says so, else `left` {n, right} is what was left out of it.
 */
function skill(s, all, usual) {
  const [plain, tough] = [all.filter(rated), all.filter((h) => !rated(h))];
  const hard = plain.length < MIN_SKILL && tough.length >= MIN_SKILL;
  const l = (hard ? tough : plain).slice(-RECENT);
  const priced = l.filter((h) => lossOf(h) !== null);
  const money = l.length ? priced.length >= l.length * 0.8 : s.street > 0;
  const e = estimate(money ? priced.map(lossOf) : l.map((h) => (wrong(h) ? 1 : 0)), money ? usual : 1);
  return {
    ...s, unit: money ? "bb" : "hands", n: e.n, per100: e.avg * 100, lo: e.lo * 100, hi: e.hi * 100, sure: sureOf(e),
    hard, left: !hard && tough.length > 0 && { n: tough.length, right: tough.filter((h) => !wrong(h)).length },
    missed: l.filter(wrong).length, last: all[all.length - 1].t, name: sayWhere(s), short: sayWhere(s, false),
  };
}

/** Which drill or custom drill trains a situation: {drill} an id from drills.js, or {spec} for custom drills. */
export function drillFor(s) {
  if (!s.street) return { drill: { open: "open", bb: "bb-defend", vsopen: "vs-open", squeeze: "squeeze", limpers: "limpers", vs3bet: "vs-3bet", vs4bet: "vs-4bet" }[s.spot] };
  if (s.pot === "multi") return { drill: s.street > 1 ? "mw-late" : s.act === "face" ? "mw-face" : "mw-bet" };
  const pot = { raised: "raised", "3bet": "3bet", "4bet": "4bet", limped: "limped" }[s.pot];
  const back = s.pot === "3bet" && s.street === 1 ? "3bet-pots" : { bet: ["", "cbet-ip", "turn-barrel", "river-bet"], face: ["", "vs-cbet", "turn-defence", "river-call"] }[s.act][s.street];
  return {
    drill: back,
    spec: { name: sayWhere(s, false), blurb: `${cap(sayWhere(s))}. Made from your results.`, street: STREETS[s.street].toLowerCase(), facing: s.act === "face" ? "bet" : "check", ...(pot && { pot: [pot] }) },
  };
}
/** Does practice deal none of this situation, since its grades did not pass a check? `closed`: the drills that are closed for that (drills.js). Betting the flop first or last are two drills, and a limped pot has none of its own. */
export const shutPlace = (s, closed) => (s.street === 1 && (s.pot === "limped" || s.pot === "other") ? openerShut("other") : closed.has(s.street === 1 && s.pot === "raised" && s.act === "bet" && s.side === "oop" ? "cbet-oop" : drillFor(s).drill));
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** Lessons that treat a situation, best first. Ids from lessons.js; the screen skips any that do not exist. */
export function lessonsFor(s) {
  if (!s.street) return { open: ["position"], bb: ["blinds"], vsopen: ["threebet"], squeeze: ["threebet"], limpers: ["limped"], vs3bet: ["threebet"], vs4bet: ["threebet"] }[s.spot];
  if (s.pot === "multi") return s.act === "face" ? ["multi-defend", "multi-order"] : s.street === 3 ? ["multi-value"] : ["multi-bluff", "multi-value"];
  const deep = s.pot === "3bet" || s.pot === "4bet" ? ["threebetpots"] : [];
  if (s.act === "face") return [["facing", "checkraise"], ["turndefence", "facing"], ["river", "odds"]][s.street - 1].concat(deep);
  if (s.street === 1) return [...(s.side === "oop" ? ["oop"] : []), "cbet", ...deep];
  return s.street === 2 ? ["turn", ...deep] : ["thinvalue", "sizing"];
}

/**
 * Every situation the player has met.
 *   cells   {id: skill}   pre: [skill...] in the order of play   rows: [{pot, side}] after the flop, commonest first
 *   worst   the situations worth working on, most costly first. A small sample is pulled towards the player's
 *           own average, so three unlucky hands do not outrank a leak seen a hundred times. Hard spots are held
 *           against the average on hard spots (`above`), or whoever plays Hard is told that the hard hands are the leak.
 *   overall {per100, lo, hi, n, sure} over all decisions after the flop
 */
export function skillMap(all) {
  const by = new Map();
  for (const h of all) {
    const s = situation(h);
    by.has(s.id) ? by.get(s.id).l.push(h) : by.set(s.id, { s, l: [h] });
  }
  const post = averaged(all.filter((h) => h.s > 0 && lossOf(h) !== null));
  const usual = mean(post.map(lossOf).filter((x) => x > 0)) || 0.5;
  const cells = {};
  for (const [id, { s, l }] of by) cells[id] = skill(s, l, usual);
  const list = Object.values(cells);
  const o = estimate(post.slice(-RECENT * 4).map(lossOf), usual);
  const overall = { n: o.n, per100: o.avg * 100, lo: o.lo * 100, hi: o.hi * 100, sure: sureOf(o) };
  const wrongs = mean(averaged(all.filter((h) => !h.s)).map((h) => (wrong(h) ? 100 : 0)));
  const tough = all.filter((h) => !rated(h));
  const toughLoss = 100 * mean(tough.filter((h) => h.s > 0).map(lossOf).filter((x) => x !== null));
  const toughWrong = mean(tough.filter((h) => !h.s).map((h) => (wrong(h) ? 100 : 0)));
  // Two units cannot be ranked together, so each is measured against the player's own average first.
  for (const c of list) {
    const base = c.hard ? (c.unit === "bb" ? toughLoss : toughWrong) : c.unit === "bb" ? overall.per100 : wrongs;
    c.pulled = (c.per100 * c.n + base * 30) / (c.n + 30);
    c.above = base > 0 ? c.pulled / base : 0;
  }
  const seen = list.filter((c) => c.sure !== "none" && c.missed >= 2 && c.per100 > 0);
  const rank = (u) => seen.filter((c) => c.unit === u).sort((a, b) => b.above - a.above || b.pulled - a.pulled);
  const rows = [...new Map(list.filter((c) => c.street).map((c) => [`${c.pot}-${c.side}`, { pot: c.pot, side: c.side }])).values()];
  const weight = (r) => sum(list.filter((c) => c.pot === r.pot && c.side === r.side).map((c) => c.n));
  const pots = Object.keys(POT_NAME);
  return {
    cells, overall, rows: rows.sort((a, b) => pots.indexOf(a.pot) - pots.indexOf(b.pot) || String(a.side).localeCompare(String(b.side)) || weight(b) - weight(a)),
    pre: Object.keys(PRE).map((k) => cells["pre-" + k]).filter(Boolean),
    // Money first: a leak after the flop is measured in big blinds, one before it only in answers.
    worst: [...rank("bb"), ...rank("hands")],
  };
}

/* ---------- is it getting better ---------- */

/** Was this a hand that most simple habits get wrong (habits.js)? How much a mistake costs does not matter here. */
export const isHard = (h) => isTough(h);
/** Standard errors before "better" or "worse" is said. Higher than usual, because the player looks again every day. */
const SAY = 2.4;
/** The same while there are few answers, when one good week can look like a trend: 12 of 300 simulated players who stood still were told "better" within two weeks. */
const FIRST = 3;
/**
 * The latest answers against the ones before, over the same traps (compareSets in patterns.js): a harder week, or one with
 * more of a weak spot in it, does not count as getting worse.
 *   {now, before, diff, say: "up"|"down"|"same"|"few", raw, easier}
 */
export function look(all, late = clamp(Math.round(all.length / 3), 40, 300)) {
  const [old, now] = [all.slice(0, -late).slice(-600), all.slice(-late)];
  const few = { say: "few", n: all.length, need: 120 };
  if (old.length < 80 || now.length < 40) return few;
  const c = compareSets(now, old);
  if (c.share < 0.6) return few;
  const diff = c.now - c.before;
  const raw = mean(now.map((h) => h.score)) - mean(old.map((h) => h.score));
  return { n: all.length, late: now.length, now: c.now, before: c.before, diff, z: c.z, raw, say: Math.abs(c.z) >= (all.length < 600 ? FIRST : SAY) && Math.abs(diff) >= 3 && c.z * diff > 0 ? (diff > 0 ? "up" : "down") : "same", easier: raw - diff > 2 ? "easier" : raw - diff < -2 ? "harder" : null };
}

/**
 * What is said: "up" or "down" only when the look at the end of the practice day before said so too. The app looks again every day, and a verdict by chance lasts for one look.
 * Yesterday's is worked out from the answers, so every device says the same, and days without practice do not count.
 */
export function direction(all, late) {
  const d = look(all, late);
  if (d.say !== "up" && d.say !== "down") return d;
  const last = day(all.at(-1).t);
  const before = all.slice(0, all.findLastIndex((h) => day(h.t) !== last) + 1);
  return look(before).say === d.say ? d : { ...d, say: "same" };
}

/** The same in words, for Home, Progress and the tutor alike. "No sure change" is not "steady": two weeks of real work are often too little to prove. {head, text}, or null when it is "few". */
export function goingSay(d) {
  if (d.say === "few") return null;
  const [now, was] = [Math.round(d.now), Math.round(d.before)];
  return { head: { up: "You are getting better", down: "Lately it has been harder going", same: "No sure change lately" }[d.say],
    text: `Your last ${d.late} spots score ${now} of 100, ${{ up: `up from ${was} on spots just as hard. That is more than luck explains.`, down: `down from ${was} on spots just as hard. That is more than bad luck explains. A rest or an easier drill may help.`, same: now === was ? "the same as before on spots just as hard. A small change would not show yet." : `against ${was} before on spots just as hard. That gap can be chance: it proves neither better nor worse.` }[d.say]}` };
}

/** Score over equal steps of answers, hard and easy spots apart: {steps: [{from, t, n, hard, easy, nHard, nEasy}]}. */
export function trends(all, most = 10) {
  const size = Math.max(24, Math.ceil(all.length / most));
  const out = [];
  for (let end = all.length; end >= size * 0.75; end -= size) {
    const l = all.slice(Math.max(0, end - size), end);
    const [hard, easy] = [l.filter(isHard), l.filter((h) => !isHard(h))];
    // A dot made of a few answers jumps around by chance, so it is left out and the line runs past it.
    const score = (x) => (x.length >= 6 ? Math.round(mean(x.map((h) => h.score))) : null);
    out.unshift({ from: l[0].t, t: l[l.length - 1].t, n: l.length, hard: score(hard), easy: score(easy), nHard: hard.length, nEasy: easy.length });
  }
  return out;
}

/* ---------- habits, street by street ---------- */

/** `every`: the answers without a grade as well. [{street, facing: habit|null, first: habit|null}] with habit {n, rows: [{kind, you, solver, z}], off: kind|null, dir}. */
export function habits(all, every = all) {
  const clear = patterns(all, drillWeights).found.filter((p) => p.sure === "sure" && p.act);
  return [0, 1, 2, 3].map((s) => {
    const l = all.filter((h) => h.s === s && !h.od);
    const canFold = (h) => h.x.some((a) => a.t === "f");
    const part = (has, kinds) => {
      const x = l.filter(has).slice(-RECENT * 2);
      if (!x.length) return null;
      const rows = compare(x, kinds).filter((r) => r.you > 0 || r.solver > 0.002);
      // Only a proven habit is called one; the rest of the difference is shown and left at that.
      const place = s === 0 ? "pre" : has === canFold ? "facing" : "first";
      const own = clear.find((p) => p.place === place && (p.street === "any" || p.street === s) && rows.some((r) => r.kind === p.act && r.you > r.solver));
      // A lean that no grade shows (lean.js) is one as well.
      const lean = !own && place === "first" ? leanOf(every.filter((h) => h.s === s)) : null;
      return { n: x.length, enough: x.length >= MIN_TENDENCY, rows, off: own?.act || (lean && (lean.act === "bet" ? "raise" : "check")) || null, dir: own || lean ? 1 : 0 };
    };
    return { street: s, facing: part(canFold, ["fold", "call", "raise"]), first: part((h) => !canFold(h), ["check", "raise"]) };
  }).filter((x) => x.facing || x.first);
}

/* ---------- the review list ---------- */

export const keyOf = (h) => `${h.t}`;
/**
 * Mistakes to look at again, most costly first. filter: {street, pot, act: "fold"|"check"|"call"|"raise", days, sure, star, hide: Set}
 * One entry per spot and hand. Answers priced in big blinds come before those that are only off the solver's play.
 */
export function reviewList(all, { street, pot, act, days, sure, star, hide, order = "cost" } = {}, now = Date.now()) {
  const seen = new Set();
  const l = all.filter((h) => (star ? h.star : wrong(h)) && (street === undefined || h.s === street) && (!act || h.kind === act) && (!days || now - h.t < days * 864e5)
    && (!pot || situation(h).pot === pot) && (!sure || sureness(h) === "sure") && !hide?.has(keyOf(h)));
  const cost = (h) => (lossOf(h) ?? 0) + h.lost / 1000;
  return l.sort(order === "new" ? (a, b) => b.t - a.t : (a, b) => cost(b) - cost(a) || b.t - a.t).filter((h) => {
    const k = `${h.k}|${[...(h.c || [])].sort()}`;
    return seen.has(k) ? false : seen.add(k);
  });
}

/* ---------- the week ---------- */

/** The seven days from Monday with the hands played on each, and the goal: {days: [{t, n, today, ahead}], played, hands}. */
export function week(days, dayOf, now = Date.now()) {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const today = dayOf(now);
  const out = Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    const k = dayOf(x.getTime());
    return { t: x.getTime(), n: days[k] || 0, today: k === today, ahead: k > today };
  });
  return { days: out, played: out.filter((x) => x.n > 0).length, hands: sum(out.map((x) => x.n)) };
}

/** How work on one situation is going since it was chosen: {n, per100, before, unit, sure, done} or null. */
export function focusProgress(all, goal) {
  if (!goal?.id) return null;
  const l = all.filter((h) => situation(h).id === goal.id && h.t > goal.start && rated(h) === !goal.hard); // like the number it began from
  const priced = goal.unit !== "hands";
  const v = l.map((h) => (priced ? lossOf(h) ?? 0 : wrong(h) ? 1 : 0));
  const e = estimate(v, priced ? 0.5 : 1);
  const per100 = e.avg * 100;
  return { n: e.n, per100, before: goal.from, unit: goal.unit, sure: sureOf(e), better: e.n >= 40 && e.hi * 100 < goal.from * 0.85 }; // the whole likely range below, since a goal is chosen when it looks its worst
}

/* ---------- words for the coach ---------- */

/** The map and the trend as short exact lines for Claude, with how sure each one is. */
export function skillFacts(all) {
  const m = skillMap(all);
  const d = direction(all);
  const n1 = (x) => (Math.round(x * 10) / 10).toString();
  const out = [];
  // The tutor speaks to the player, so it gets the words the player reads.
  if (d.say !== "few") out.push(`Is the player getting better, as Home and Progress say it: "${goingSay(d).head}. ${goingSay(d).text}"${d.easier ? ` The recent spots were ${d.easier} than before, and the comparison allows for that.` : ""}`);
  if (m.overall.n >= MIN_SKILL) out.push(`After the flop the player loses ${n1(m.overall.per100)} bb per 100 spots (90% range ${n1(m.overall.lo)} to ${n1(m.overall.hi)}).`);
  for (const c of m.worst.slice(0, 6)) out.push(`${c.name}: ${c.unit === "bb" ? `${n1(c.per100)} bb lost per 100 spots` : `${Math.round(c.per100)} of 100 answers off the solver's play`}, 90% range ${n1(c.lo)} to ${n1(c.hi)}, ${c.n} hands, ${SURE_SAY[c.sure].toLowerCase()}${c.hard ? ", all of them hard spots, where losing more is normal" : ""}.`);
  return out;
}
