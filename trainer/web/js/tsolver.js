// TSolver's chart before the flop, the standard for decisions before the flop while the switch TSOLVER_PRE in trust.js is on. The one file that knows its rule. No page.
//
// Trusting it was decided by the player this app is made for. It is not a test: nothing may be called checked or proven because this chart says so. Plan, count and limits: bot/eval/TSOLVER-STANDARD.md.
//
//   loadTsolver()              loads the chart (or null: then nothing before the flop has a grade by it)
//   tsolverAt(line, n, stack)  -> the decision after `line`, or null where the chart has none (other sizes, callers, stacks):
//     {line, seat, acts, graded, asks, known(k), mix(k, kind), mark(k, kind, own)}     `k`: class of the hand (cards.js); kind: "fold", "call", "raise" (an all-in is a raise)
//     mark -> {v: 1 right | -1 wrong | 0 no verdict, only: the one answer, slip: it costs this many bb, too little for a mistake, why: for a 0 "between" | "apart" | "ours" | "none" | "spot"}
//     own  {kind, value}: what our own solved pots say this play (call or raise) earns over a fold, in bb
//   standing(q)                -> the same for a decision or a stored answer `q` before the flop, with its hand: {at, k} or null
//   standardised(pf, line)     -> what the engine says of a decision, with this chart's shares in it
//   CHART_SAY, NO_CALL_SAY     what the page says of it, always; chartSay(pf): the same for Study, also where the chart shown is ours
import { className, classOf } from "./cards.js";
import { asSix, standardLine, tsolverPre } from "./trust.js";
import { readPreKey } from "./model.js";
import { ask } from "./files.js";

/** How often the chart makes a play: from `only` on it is the one answer, from `right` on right, up to `wrong` wrong, between no verdict. `slip`: bb; what costs less by our own values is no mistake. `far`: so far apart and the other chart takes the whole hand (trainer/tsolver-chart.mjs). */
export const RULE = Object.freeze({ only: 0.85, right: 0.15, wrong: 0.03, slip: 0.05, far: 0.5 });
export const CHART_SAY = "Chart: TSolver, six players, 100 bb, opens to 2.5 bb. Rake 5%, at most 0.6 bb. Only one player may call a raise.";
/** For the tutor: a spot that the chart has and that is not graded. */
export const CHART_ONLY = `${CHART_SAY} This kind of spot is not graded. Call it "the chart", never "our solver" or "the solver", and never say that it was checked, tested or proven. It says how often a play is made and not what a play earns.`;
/** For the tutor. */
export const CHART_FACT = `${CHART_SAY} The grade goes by this chart. Call it "the chart", never "our solver" or "the solver", and never say that it was checked, tested or proven. It says how often a play is made and not what a play earns: name no cost or gain in bb, but for the one that the lines here give. Our own stored flops were solved with other starting hands than this chart's.`;
export const NO_CALL_SAY = "This chart has no call here. So it does not say that calling is wrong, and some of its 3-bets may only be there because it cannot call.";
/** After an answer on a turn or river solved from its charts: whose the starting hands are. */
export const lateFrom = (street) => `From TSolver's charts: the hands both players start with. This ${street === 2 ? "turn" : "river"} was solved ahead from those.`;
const OWN_SAY = "This is our own chart. TSolver's has no answer for this line, so take ours as a rough guide. Nothing is graded here.";
export const FLOP_SAY = "These two ranges are from our own chart and not from TSolver's: the stored flops were solved with them.";
/** What Study says over a chart of the engine while this one is the standard, else "": whose it is, and where it has no grades. */
export const chartSay = (pf) => {
  if (!tsolverPre() || !pf?.grid || pf.over || pf.nine || pf.noChart) return "";
  const s = pf.standard;
  return !s ? OWN_SAY : s.graded ? CHART_SAY : `${CHART_SAY} ${s.line.includes("r") && !s.kinds.includes("call") ? `${NO_CALL_SAY} ` : ""}Nothing is graded here.`;
};
/** Does this chart both fold a hand and play it, each often enough to be right? */
export const eitherAt = (pf, k) => !!pf.standard?.graded && pf.standard.known(k) && Math.min(pf.standard.mix(k, "fold"), 1 - pf.standard.mix(k, "fold")) >= RULE.right;
const SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];
const KINDS = { f: "fold", c: "call", r: "raise", a: "raise" };

let chart = null;
let asked;
export const loadTsolver = () => (asked ??= ask(new URL("../data/tsolver/6max-100bb-a0-nl500.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then((m) => (chart = m?.spots ? { ...m, at: new Map() } : null))
  .catch(() => ((asked = undefined), (chart = null))));

/** Has the chart arrived? Until then nobody can say which old answers it contradicts. */
export const chartHere = () => !!chart;

/** At seven and eight seats the same hand, once the extra ones have folded (asSix). */
export function tsolverAt(line, n = 6, stack = 100) {
  const l = tsolverPre() && chart && Array.isArray(line) && Math.abs(stack - 100) <= 0.5 ? asSix(line.map(String), n) : null;
  if (!l) return null;
  const key = l.map((t) => (t[0] === "r" ? `r${+t.slice(1)}` : t)).join(" ");
  if (!chart.at.has(key)) chart.at.set(key, chart.spots[key] ? spotOf(key, l) : null);
  return chart.at.get(key);
}
function spotOf(key, l) {
  const s = chart.spots[key];
  const kinds = s.acts.map((t) => KINDS[t[0]]);
  const graded = standardLine(l);
  const out = new Map((chart.out[key] || "").split(" ").filter(Boolean).map((x) => x.split(":")));
  const share = (k, j) => s.mix[j][k] / 1000;
  const known = (k) => s.mix[0][k] >= 0;
  const mix = (k, kind) => (!known(k) || !kinds.includes(kind) ? null : Math.min(1, kinds.reduce((n, x, j) => n + (x === kind ? share(k, j) : 0), 0)));
  const favourite = (k) => [...new Set(kinds)].reduce((a, b) => (mix(k, b) > mix(k, a) ? b : a));
  // An all-in is a raise only where the chart goes all-in itself: what one gives up where the chart raises small, it does not say.
  const jams = (k) => (known(k) ? s.acts.reduce((n, t, j) => n + (t === "a" ? share(k, j) : 0), 0) : 0);
  function mark(k, kind, own = null, allin = false) {
    const p = mix(k, kind);
    const none = (why) => ({ v: 0, only: false, why });
    if (!graded) return none("spot");
    if (p === null) return none("none");
    const gone = out.get(className(k));
    if (out.has(className(k)) && (gone === undefined || gone.includes(kind[0]))) return none("apart");
    if (p >= RULE.right && allin && kind === "raise" && jams(k) < RULE.right) return none(jams(k) < RULE.wrong ? "jam" : "jams");
    if (p >= RULE.right) return { v: 1, only: p >= RULE.only };
    if (p > RULE.wrong) return none("between");
    // Our value holds this play against a fold. It says something only where these two are the play and the chart's own.
    const top = favourite(k);
    if (own && ((kind === "fold" && top === own.kind) || (kind === own.kind && top === "fold"))) {
      const loss = kind === "fold" ? own.value : -own.value;
      if (loss < 0) return none("ours");
      if (loss < RULE.slip) return { v: -1, only: false, slip: loss };
    }
    return { v: -1, only: false };
  }
  return { line: key, seat: SEATS[l.length > 5 ? l.findIndex((t) => t !== "f") : l.length], acts: s.acts, kinds: [...new Set(kinds)], graded, known, mix, jams, mark, favourite };
}
/** The decision of `q` (one before the flop, or a stored answer) and the class of its hand. */
export function standing(q) {
  const at = tsolverPre() && q && !q.street && !q.s ? readPreKey(q.key ?? q.k) : null;
  const cards = q?.hero?.cards ?? q?.c;
  if (!at || cards?.length !== 2) return null;
  const stacks = at.stacks || [at.stack ?? 100];
  const spot = stacks.every((x) => Math.abs(x - 100) <= 0.5) ? tsolverAt(Array.isArray(q.line) ? q.line : at.line, at.players, 100) : null;
  return spot && { at: spot, k: classOf(...cards) };
}
/** Is `q` before the flop and graded by this chart? Then nothing may speak of a solver, of ours, or of a check. */
export const byChart = (q) => !!standing(q)?.at.graded;
/** Are the shares of `q` this chart's, graded or not? Then they come from no training of ours. */
export const onChart = (q) => !!standing(q);
const isUp = (a) => a.t === "r";
/** A decision of the engine with this chart's shares in place of ours, where it has the spot: `standard` is the spot. Each kind of play has its share on our own action of that kind, and a raise the size it has there. */
export function standardised(pf, line) {
  const spot = pf.grid && !pf.over && pf.seats.every((s) => Math.abs(s.stack + s.bet - 100) <= 0.5) ? tsolverAt(line, pf.seats.length, 100) : null;
  if (!spot) return pf;
  const kinds = pf.acts.map((a) => KINDS[a.t] ?? "fold");
  const size = (kind) => kinds.reduce((best, x, i) => (x === kind && (best < 0 || (pf.acts[best].allin && !pf.acts[i].allin)) ? i : best), -1);
  const at = Object.fromEntries(spot.kinds.map((x) => [x, size(x)]));
  // Who raised did it with this chart's hands too, or the reasons would rest on other ones than the answer.
  const ups = spot.graded ? line.flatMap((t, i) => (t[0] === "r" ? [{ at: tsolverAt(line.slice(0, i), pf.seats.length, 100), seat: pf.log[i]?.seat }] : [])) : [];
  const seats = ups.some((u) => !u.at || u.seat === undefined) ? pf.seats : pf.seats.map((s, i) => { const u = ups.find((x) => x.seat === i); return u ? { ...s, reach: Array.from(s.reach, (_, k) => u.at.mix(k, "raise") ?? 0) } : s; });
  const to = +(spot.acts.find((t) => t[0] === "r") || "r0").slice(1);
  const acts = pf.acts.map((a, i) => (to && i === at.raise && !a.allin ? { ...a, to } : a));
  // Nothing measured on our own chart, and no value of ours, goes with it.
  return { ...pf, acts, standard: spot, worth: null, measured: undefined, chart: undefined, ups: undefined, seats, grid: pf.grid.map((_, k) => {
    if (!spot.known(k)) return null;
    const jam = spot.jams(k);
    const apart = jam > 0 && pf.acts.some((a) => a.allin && isUp(a)) && !pf.acts[at.raise].allin; // the page has both sizes: each its own share
    return kinds.map((x, i) => (at[x] === i ? spot.mix(k, x) - (apart && x === "raise" ? jam : 0) : apart && pf.acts[i].allin && isUp(pf.acts[i]) ? jam : 0));
  }) };
}
