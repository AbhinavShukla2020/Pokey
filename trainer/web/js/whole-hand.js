// "Play the hand out": one hand from the first decision before the flop to its end, every decision the player's own. No page.
//
//   dealWhole({n, flops, avoid, hard})  -> a hand: {state, entry, act(i, onProgress), think(), hurry(), stop()}, used like the hands of fullHand() in drills.js
//     state   {decision}, or how it ended: {over: "fold" | "showdown", ...} as there; {over: "pre", won, net, say}: it ended before the flop;
//             {over: "off", why, say}: nobody can say how to play on. No result is given then.
//   wholeFrom(d, {flops, hard})         the same, from a decision that was open when the page was left
//   OFF                                 why a hand stops, in words
//
// Which hands come: the table is played by the charts. The seat is drawn, everybody before the player acts as the charts do on average, and so does everybody after them, so
// pots come as often as at a table, with three exceptions that are said on the page:
//   * only decisions trust.js is sure of are dealt: first in before the small blind, and the big blind against one raise, both with the usual 2.5 bb; the pots after them have stored flops
//   * plain folds are thinned until FOLDS of the hands are ones to fold. Some have to stay: with none, whoever plays everything would be right before the flop
//   * of the raises that everybody folds to only WALKS are shown
//   * the flop is often one where the raiser has something to decide (TELLS). The turn and the river come as they fall
// A hand that got here by a mistake is played on as long as the solver has it in its range on that flop. It never goes on after a play the solver hardly makes (goesOn in hand-line.js).
import { bookOfPre, flops, fullHand, playOn, preflopSpot, withLook } from "./drills.js";
import { byShare, canon, depthOf, recolour, tellAt } from "./flop-pool.js";
import { COMBOS, className, classCombos, classOf, classSize, parse } from "./cards.js";
import { openingChart, preKey, preOpt, readPreKey } from "./seats.js";
import { goesOn } from "./hand-line.js";
import { mayDeal } from "./bb-exact.js";
import { checkedThree, onlySure } from "./trust.js";
import { SEATS, counts, grade, isAggro } from "./model.js";
import { draw, pick, sum } from "./util.js";

export const FOLDS = 0.2;
export const WALKS = 0.05;
const SIZE = 2.5;
const NAME = "full-hand";
/** On Hard: how many flops are looked at for a first decision that most simple rules get wrong. */
const LOOK = 6;
/**
 * With most single hands the raiser may bet or check the flop, both are fine: whoever always does the one would be told "Best" nearly every time. So for this share of
 * the hands up to LOOK flops are looked at for one where the check is wrong, or as often one where the bet is.
 */
export const TELLS = 0.7;

export const OFF = {
  rare: "The solver almost never makes this play here, so it has hardly studied what comes after it. From here nobody can say what is right.",
  range: "Hands like yours are not in the solved range for this pot, so the solver has no answer for them after the flop. From here nobody can say what is right.",
  three: "This is now a pot with a second raise before the flop. Our answers after the flop are not reliable enough there, so the hand stops.",
  odd: "After this play before the flop there is no reliable solution. From here nobody can say what is right.",
  lost: "The solver could not follow this line any further. From here nobody can say what is right.",
};
const off = (why) => ({ over: "off", why, say: OFF[why] });

const charts = new Map();
/** The chart for a line, and how often each play is made there by everybody who gets that far. */
async function at(line, n) {
  const id = `${n}|${line.join(" ")}`;
  if (!charts.has(id)) charts.set(id, openingChart(line, preOpt(100, n), line.every((t) => t === "f") ? SIZE : 0).then((pf) => {
    if (!pf.grid) return { pf, mix: null };
    const reach = pf.seats[pf.seat].reach;
    const mix = pf.acts.map((_, i) => sum(pf.grid.map((q, k) => (q ? (q[i] || 0) * classSize(k) * (reach?.[k] ?? 1) : 0))));
    return { pf, mix };
  }).catch((e) => (charts.delete(id), Promise.reject(e))));
  return charts.get(id);
}
const token = (a) => (a.t === "r" ? (a.allin ? "a" : `r${a.to}`) : a.t);
const isOpen = (t) => t[0] === "r" && Math.abs(+t.slice(1) - SIZE) < 0.05;

/** Is this play clearly wrong here? `bet`: the usual bets, all of them; else the check. */
function wrong(d, bet) {
  if (!d || d.rough || d.proxy || d.toCall > 0) return false;
  const l = d.acts.map((a, i) => ({ a, i })).filter(({ a }) => (bet ? isAggro(a) && !a.allin : a.t === "x"));
  return l.length > 0 && l.every(({ i }) => ((g) => counts(g) && g.score < 100)(grade(d, i)));
}
/** How the hand comes to the player: one of the sheet's pages, by the charts. */
async function comeTo(pages, n) {
  for (let go = 0; go < 400; go++) {
    const hero = Math.floor(Math.random() * n); // in the order they act
    const line = [];
    while (line.length < hero) {
      const { mix, pf } = await at(line, n);
      line.push(token(pf.acts[draw(mix)]));
      if (line.at(-1) !== "f" && !isOpen(line.at(-1))) break;
    }
    const page = line.length === hero && pages.find((s) => s.line.join(" ") === line.join(" "));
    if (page) return page;
  }
  return pick(pages);
}

/** Which hand: as cards fall, but plain folds thinned out. `avoid`: signatures of late hands. */
function handFor(page, avoid, hard) {
  const looks = page.hands;
  const w = looks.map((l, k) => (l ? classSize(k) * (avoid?.has(`${page.key}:${className(k)}`) ? 0.2 : 1) : 0));
  const tricky = looks.map((l, k) => (l?.hard ? w[k] : 0));
  if (hard && sum(tricky) && Math.random() < 0.5) return draw(tricky);
  const folds = looks.map((l) => l?.best === "fold");
  // The folds that come are mostly ones somebody would think about.
  folds.forEach((f, k) => f && looks[k].trivial && (w[k] *= 0.15));
  const [f, p] = [sum(w.filter((_, k) => folds[k])), sum(w.filter((_, k) => !folds[k]))];
  if (f && p) folds.forEach((x, k) => x && (w[k] *= (FOLDS / (1 - FOLDS)) * (p / f)));
  return draw(w);
}

/** What everybody else does after the player's raise: {line, end: "walk" | "flop" | "three"}. */
async function answers(line, n, cards) {
  for (let go = 0; go < 200; go++) {
    const l = [...line];
    while (l.length < n) {
      const { pf, mix } = await at(l, n);
      const t = token(pf.acts[draw(mix)]);
      l.push(t);
      if (t !== "f") break;
    }
    if (l.every((t, i) => i < line.length || t === "f")) {
      if (Math.random() < WALKS) return { line: l, end: "walk" };
      continue;
    }
    if (l.length === n && l.at(-1) === "c") return { line: l, end: "flop" };
    // The button against a blind's 3-bet was measured by itself, for the clear hands only.
    if (l.at(-1)[0] === "r") {
      const all = checkedThree([...l, ...Array(Math.max(0, n - l.length)).fill("f")], n);
      if (!all) continue;
      const { pf } = await at(all, n);
      if (pf.grid && mayDeal({ key: preKey(all, 100, n), line: all, acts: pf.acts, c: cards })) return { line: all, end: "three" };
    }
  }
  return { line: [...line, ...Array(n - line.length).fill("f")], end: "walk" };
}

export async function dealWhole({ n = 6, flops: had = [], avoid, hard = false } = {}) {
  const pages = (await bookOfPre(n)).filter((s) => !s.three && s.hands.some(Boolean) && (!s.to || s.to === SIZE));
  let d = null;
  let page;
  for (let go = 0; go < 20 && !d; go++) {
    page = await comeTo(pages, n);
    const k = handFor(page, avoid, hard);
    const { pf } = await at(page.line, n);
    d = await preflopSpot(pf, page.line, 100, [...COMBOS[pick(classCombos(k))]].reverse(), NAME);
  }
  if (!d) throw new Error("No hand could be dealt. Try again.");
  withLook(d);
  if (hard && d.look?.hard) d.picked = true;
  return hand(d, page.line, { n, had, hard });
}
/** The hand a decision belongs to, to go on with: after the page was left and opened again. */
export function wholeFrom(d, { flops: had = [], hard = false } = {}) {
  const x = d.street ? null : readPreKey(d.key);
  const inner = d.street ? playOn(d, !hard) : null;
  if (d.street && !inner) return null;
  return hand(d, x?.line || [], { n: x?.players || d.seats.length, had, hard, inner });
}

function hand(d, line0, { n, had, hard, inner = null }) {
  const { seat, cards } = d.hero;
  let stage = { d, line: line0 }; // before the flop: the decision the player is at
  // `inner`: the hand after the flop
  let gone = false;
  let ahead = null;

  /** The flop of a pot, with the player's own cards: {inner} or {over}. */
  async function flop(line) {
    const key = line.join(" ");
    const all = flops().map((e) => tellAt(e, n)).filter((e) => e && depthOf(e) === 100 && e.line.join(" ") === key);
    if (!all.length) return { over: off("odd") };
    const late = new Set(had.slice(-12).map((b) => canon(b.slice(-6))));
    let left = all.filter((e) => !late.has(canon(e.board)));
    if (!left.length) left = all;
    let spare = null;
    const seek = hard ? (x) => x?.look?.hard && !x.rough && !x.proxy : seat !== 1 && Math.random() < TELLS ? ((bet) => (x) => wrong(x, bet))(Math.random() < 0.5) : null;
    let failed = 0;
    for (let go = 0; go < (seek ? LOOK : 1) + failed && left.length; go++) {
      const base = byShare(left);
      left = left.filter((e) => e !== base);
      const free = (swapped) => !parse(base.board).some((c) => cards.includes(swapped(c)));
      let x;
      try {
        x = await fullHand({ entry: recolour(base, Math.random, free), hero: base.seats.indexOf(seat), cards, fair: !hard });
      } catch (e) {
        if (e.out) return { over: off("range") };
        if (gone || ++failed > 3) throw e; // its file cannot be had: another flop
        continue;
      }
      if (gone) throw (x.stop(), new Error("cancelled"));
      const first = x.state.decision;
      if (!seek) return { inner: x };
      if (seek(first)) return hard && (first.picked = true), spare?.stop(), { inner: x };
      spare ? x.stop() : (spare = x);
    }
    return spare ? { inner: spare } : { over: off("lost") };
  }
  /** What follows the player's play `i` before the flop: {inner}, {stage} or {over}. Changes nothing by itself: it is also asked ahead of time. */
  async function before({ d: now, line }, i) {
    const t = token(now.acts[i]);
    const done = (won, net, say) => ({ over: { over: "pre", won, net, say } });
    if (checkedThree(line, n)) {
      if (t === "f") return done(0, -SIZE, "You fold to the second raise.");
      return t === "c" && !onlySure() ? flop([...line, "c"]) : { over: off(t === "c" ? "three" : "odd") };
    }
    if (t === "f") return done(0, seat === 1 ? -1 : 0, "You fold before the flop.");
    if (seat === 1) {
      if (t === "c") return flop([...line, "c"]);
      const { mix, pf } = await at([...line, t], n).catch(() => ({}));
      const r = mix && sum(mix) > 0 ? pf.acts[draw(mix)].t : "";
      return r === "f" ? done(1, SIZE + 0.5, `${SEATS[n][pf.seat]} folds to your raise. The pot is yours.`) : { over: off(r === "c" ? "three" : "odd") };
    }
    if (!isOpen(t)) return { over: off("odd") };
    const x = await answers([...line, t], n, cards);
    const walk = () => done(1, 1.5, "Everybody folds. The blinds are yours.");
    if (x.end === "walk") return walk();
    if (x.end === "flop") {
      const got = await flop(x.line);
      return got.over?.why === "range" && now.freq[i] >= 0.5 ? walk() : got; // a right raise is not punished for a gap in our ranges
    }
    const next = await preflopSpot((await at(x.line, n)).pf, x.line, 100, cards, NAME);
    return next ? { stage: { d: withLook(next), line: x.line } } : { over: off("odd") };
  }

  const it = {
    state: { decision: d },
    get entry() { return inner?.entry || null; },
    /** Works out what follows the solver's own play while the player thinks. */
    think() {
      if (inner) return void inner.think();
      if (ahead || !it.state.decision) return;
      const { freq } = stage.d;
      const i = freq.indexOf(Math.max(...freq));
      ahead = { i, job: before(stage, i) };
      ahead.job.catch(() => {});
    },
    hurry: () => inner?.hurry(),
    async act(i, onProgress, how) {
      if (inner) {
        const way = goesOn(it.state.decision, i);
        if (way?.instead || (!way && it.state.decision.view.next(i) !== "fold")) return inner.stop(), (it.state = off("rare"));
        return (it.state = await inner.act(i, onProgress, how).catch((e) => { if (gone) throw e; return off("lost"); }));
      }
      const was = ahead;
      ahead = null;
      if (was && was.i !== i) was.job.then((x) => x.inner?.stop(), () => {}); // worked out for another play
      const got = (was?.i === i && (await was.job.catch(() => null))) || (await before(stage, i));
      if (gone) throw (got.inner?.stop(), new Error("cancelled"));
      if (got.inner) inner = got.inner;
      if (got.stage) stage = got.stage;
      it.state = got.over || inner?.state || { decision: stage.d };
      if (got.stage) it.think();
      return it.state;
    },
    stop() {
      gone = true;
      inner?.stop();
      ahead?.job.then((x) => x.inner?.stop(), () => {});
    },
  };
  return it;
}
