// "Why not the other action?": two actions of one decision side by side, with the solver's numbers for both.
//
//   [[choices]]                       the player's answer beside the solver's main play (or the next best one)
//   [[choices a="call" b="raise"]]    two named actions
//
//   sideBySide(d, i, j)  -> {rows: [{id, label, cells: [text, text]}], verdict, close, what}   no page elements
import { h, pct } from "./util.js";
import { agreed, deepOnes, kindOff, isHint, HINT_SAY, TELL, actLabel, counts, doubtful, grade, isAggro, kindOf, mainOf, margin, price, rangesSay, byRanges, slight, wrongLine } from "./model.js";
import { prettyAll } from "./cards.js";
import { CHART_SAY, byChart, onChart } from "./tsolver.js";
import { standardMix } from "./preflop-why.js";
import { gapWhy } from "./plain.js";
import { reasons } from "./tutor-why.js";
import { replies, roughOf } from "./tutor-crowd.js";
import { roughness } from "./tutor-facts.js";
import { notAllWon } from "./realise.js";
import { Gone, matchAct } from "./tutor-spot.js";
import { frame } from "./tutor-pictures.js";
import { levelOf, recordOf, sayUp, threeBetOf, unmeasured } from "./bb-exact.js";
import { MARK_SAY, NO_MARK, rareSay } from "./how-exact.js";
import { certainty, openOf, openSay, roleOf, saidShare, turnedSay } from "./close-opens.js";

const low = (t) => t[0].toLowerCase() + t.slice(1);
const share = (x) => (x > 0 && x < 0.01 ? "<1%" : pct(x));
const label = (d, i) => (d.acts[i].allin && isAggro(d.acts[i]) ? "All-in" : actLabel(d.acts[i], { pot: d.street ? d.pot : undefined }));
/** "calling", "betting 33%", "raising to 11" */
const doing = (d, i) => (d.acts[i].allin && isAggro(d.acts[i]) ? "going all-in" : low(label(d, i)).replace(/^bet\b/, "betting").replace(/^raise\b/, "raising").replace(/^(fold|check|call)\b/, "$1ing"));
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** What a difference in bb is measured against, as grade() does it. */
const base = (d) => Math.max(d.toCall > 0 && d.seats ? price(d).win : d.pot, d.street ? 1 : 5);

/** The action to set beside `i`: the solver's main one, or when that is `i` itself, the best of another kind. */
export function other(d, i) {
  const m = mainOf(d);
  if (i !== m && d.acts[i]) return m;
  const kind = (k) => (isAggro(d.acts[k]) ? "r" : d.acts[k].t);
  const rest = d.acts.map((_, k) => k).filter((k) => k !== m);
  const far = rest.filter((k) => kind(k) !== kind(m));
  const by = d.ev && !d.proxy ? d.ev : d.freq;
  return (far.length ? far : rest).reduce((x, y) => (x < 0 || by[y] > by[x] ? y : x), -1);
}

/** Can the solution tell these two apart? With several players every value has its own limit. */
export function tooClose(d, i, j) {
  if (!d.ev) return false;
  const gap = Math.abs(d.ev[i] - d.ev[j]);
  if (d.limits) return gap <= Math.max(d.limits[i], d.limits[j]);
  if (!d.street) return gap <= 2 * TELL;
  return gap / base(d) < wrongLine(d, d.ev[i] < d.ev[j] ? i : j);
}

/** Is one of the two better by more than the solution can be off, and not called wrong all the same (byRanges in model.js)? Then they are not worth the same. */
export const unsettled = (d, i, j) => !!d.ev && (d.street > 1 || agreed(d)) && tooClose(d, i, j) && byRanges(d, Math.abs(d.ev[i] - d.ev[j]) / base(d), agreed(d) ? (d.ev[i] < d.ev[j] ? i : j) : undefined);

export async function sideBySide(d, i, j) {
  const two = [i, j];
  const names = two.map((k) => label(d, k));
  const rows = [];
  const put = (id, text, cells) => cells.some((x) => x !== null) && rows.push({ id, label: text, cells: cells.map((x) => x ?? "") });
  put("freq", d.freq.words ? certainty(d) : d.marks ? "One of the two solutions does it" : onChart(d) ? "The chart does it" : "The solver does it", two.map((k) => saidShare(d.freq, k, share) || "worse"));
  if (d.ev) put("ev", "Worth", two.map((k) => `${d.ev[k].toFixed(2).replace("-", "\u2212")} bb`));
  const facts = [];
  let what = "";
  if (d.multi) {
    const v = d.multi.node;
    for (const k of two) {
      const r = isAggro(d.acts[k]) ? replies(v, k) : null;
      facts.push(r ? { fold: r.all, need: (d.acts[k].to - v.bets[v.p]) / (d.acts[k].to - v.bets[v.p] + v.pot) } : {});
    }
    if (d.toCall > 0 && d.multi.hand?.eq != null) facts.call = { need: price(d).need, equity: d.multi.hand.eq };
  } else {
    // reasons() works out the bet that matters most and the player's own, so it is asked once for each side.
    for (const k of two) {
      const { data } = await reasons(d, k).catch(() => ({ data: {} }));
      const o = (data.options || []).find((x) => x.i === k) || (!d.street && isAggro(d.acts[k]) && data.raise) || null;
      facts.push(o ? { fold: o.fold, need: o.need, called: o.equity } : {});
      if (d.acts[k].t === "x" && data.checkBet) facts.at(-1).bets = data.checkBet.bets;
      if (data.call) facts.call = data.call;
      else if (!d.street && d.toCall > 0 && data.need !== undefined) facts.call = { need: data.need, equity: data.equity };
      if (o?.what && !/^hard to name/.test(o.what) && !d.proxy && (!what || d.freq[k] > d.freq[i])) what = `${label(d, k)} is ${o.what}.`;
    }
  }
  const only = (f, none) => {
    const l = two.map((k, x) => f(facts[x], d.acts[k]));
    return l.some((x) => x !== null && x !== undefined) ? l.map((x) => (x === null || x === undefined ? none : share(x))) : [null, null];
  };
  put("fold", d.multi ? "Everybody folds" : "They fold", only((f, a) => (isAggro(a) ? f.fold : null), "no bet"));
  put("need", "Folds a pure bluff needs", only((f, a) => (isAggro(a) ? f.need : null), "no bet"));
  if (!d.multi) put("called", "Your equity when called", only((f, a) => (isAggro(a) ? f.called : null), "no bet"));
  put("bets", "They bet after it", only((f) => f.bets, "no check"));
  if (facts.call && two.some((k) => d.acts[k].t === "c")) {
    put("price", "Equity the call needs", only((_, a) => (a.t === "c" ? facts.call.need : null), "no call"));
    put("have", "Equity you have", only((_, a) => (a.t === "c" ? facts.call.equity : null), "no call"));
  }

  const [hi, lo] = d.ev ? (d.ev[i] >= d.ev[j] ? [0, 1] : [1, 0]) : d.freq[i] >= d.freq[j] ? [0, 1] : [1, 0];
  let verdict;
  let close = false;
  if (d.marks) {
    // Big mistakes are marked and nothing else is graded, so one without a mark is not "better" either.
    const m = two.filter((k) => d.marks.includes(k));
    close = !m.length;
    verdict = m.length === 2 ? `Both are marked as big mistakes: ${MARK_SAY[0].toLowerCase()}${MARK_SAY.slice(1).replace("this play", "each of them")}`
      : m.length ? `${cap(doing(d, m[0]))} is marked as a big mistake: ${MARK_SAY[0].toLowerCase()}${MARK_SAY.slice(1).replace("this play", "it")} ${cap(doing(d, two.find((k) => k !== m[0])))} is not marked. ${NO_MARK}`
        : `Neither of the two is marked. ${NO_MARK}`;
    const rare = two.filter((k) => rareSay(d.multi.node, k));
    if (rare.length) verdict += ` About ${rare.map((k) => doing(d, k)).join(" or ")}: ${((t) => t[0].toLowerCase() + t.slice(1))(rareSay(d.multi.node, rare[0]))}`;
  } else if (deepOnes(d).includes(two[hi]) && !isHint(d)) {
    close = true;
    verdict = "The all-in comes out ahead, but it is for more than two and a half pots, and whether so big an all-in is right is not settled. So neither of the two is called right or wrong.";
  } else if (two.some((k) => doubtful(d, k))) {
    close = true;
    verdict = isHint(d) ? `${HINT_SAY} Neither of the two is called right or wrong.` : kindOff(d) ? `${kindOff(d)} Neither of the two is called right or wrong.` : byChart(d) ? ((open) => `${standardMix(d)}. ${open.length < 2 ? `${cap(doing(d, two.find((k) => !open.includes(k))))} is ${grade(d, two.find((k) => !open.includes(k))).score === 100 ? "right" : "a mistake"}. About ${doing(d, open[0])} there is no verdict: ${low(gapWhy(grade(d, open[0]).gap))}.` : "Neither of the two is called right or wrong."}`)(two.filter((k) => doubtful(d, k))) : "The solver's own answer is in doubt here, so neither of the two is called right or wrong.";
  } else if (two.some((k) => unmeasured(d, k))) {
    close = true;
    verdict = two.map((k) => unmeasured(d, k)).find(Boolean);
  } else if (recordOf(d)?.side === "raise" && two.every((k) => !isAggro(d.acts[k]))) {
    // The chart 3-bets this hand; a call against a fold was measured all the same.
    const o = recordOf(d);
    const [call, fold] = d.acts[i].t === "c" ? [i, j] : [j, i];
    close = o.mark === "close";
    verdict = close ? "Too close to call between the two. Our chart mostly 3-bets this hand." : `${cap(doing(d, o.value > 0 ? call : fold))} is worth about ${Math.abs(o.value).toFixed(2)} bb more than ${doing(d, o.value > 0 ? fold : call)}. Our chart mostly 3-bets this hand.`;
  } else if (openOf(d)?.bb) {
    const o = openOf(d);
    const roles = two.map((k) => roleOf(o, d.acts[k]));
    close = o.how !== "clear";
    const up = roles.includes(null) && threeBetOf(d, two[roles.indexOf(null)]);
    const rest = up && two[1 - roles.indexOf(null)];
    verdict = up?.often && up.behind[kindOf(d.acts[rest])] ? `${cap(doing(d, rest))} probably does better, but that is not sure enough to call a 3-bet wrong.` : up && up.behind[kindOf(d.acts[rest])] ? `${cap(doing(d, rest))} is better: a 3-bet falls behind by more than our check can be off.` : up?.good ? sayUp(up) : roles.includes(null) ? `A 3-bet was not checked as exactly as folding and calling, so which of these two is better is not certain.${turnedSay(o) && ` ${turnedSay(o)}`}`
      : [openSay(o) || `${cap(doing(d, two[roles.indexOf("best")]))} is worth about ${Math.abs(o.value).toFixed(2)} bb more than ${doing(d, two[roles.indexOf("other")])}.`, turnedSay(o)].filter(Boolean).join(" ");
  } else if (d.freq.words) {
    const o = openOf(d);
    close = o?.how === "lean";
    verdict = o ? [openSay(o), turnedSay(o)].filter(Boolean).join(" ") : `${cap(doing(d, two[hi]))} is the better play here.`;
  } else if (!d.ev && byChart(d)) {
    const [a, b] = two.map((k) => grade(d, k));
    close = a.score === 100 && b.score === 100;
    const slip = [a, b].find((g) => g.slip);
    const bad = two.filter((_, n) => [a, b][n].score < 100);
    verdict = `${standardMix(d)}. ${close ? "Both are right" : bad.length === 2 ? "Both are wrong" : `${cap(doing(d, two.find((k) => !bad.includes(k))))} is right, ${doing(d, bad[0])} is ${slip ? `a small slip: by our own count it costs about ${slip.loss.toFixed(2)} bb` : "a mistake"}`}.${slip ? "" : " What the difference is worth the chart does not say."}`;
  } else if (!d.ev) {
    close = Math.min(d.freq[i], d.freq[j]) >= 0.15;
    const g = grade(d, two[lo]); // the grade under the answer names this cost, so it is known here too
    const known = !close && counts(g) && two[hi] === mainOf(d) ? g.loss : 0;
    verdict = close ? `The solver mixes the two, so neither is a mistake. What the difference is worth is not known here.` : `The solver prefers ${doing(d, two[hi])}: ${share(d.freq[two[hi]])} against ${share(d.freq[two[lo]])}. ${known > 0 ? `${cap(doing(d, two[lo]))} costs about ${known.toFixed(2)} bb.` : "What the other one costs is not known here."}`;
  } else {
    const gap = d.ev[two[hi]] - d.ev[two[lo]];
    close = tooClose(d, i, j);
    if (unsettled(d, i, j)) verdict = `${cap(doing(d, two[hi]))} is worth ${gap.toFixed(2)} bb more than ${doing(d, two[lo])} here, but ${rangesSay(d)} that, so ${doing(d, two[lo])} is not called wrong.`;
    else if (close) verdict = `Too close to call: ${gap.toFixed(2)} bb apart, which is less than the solution can tell. ${d.limits || !d.street || gap / base(d) < slight(d, two[lo]) ? "Either is fine" : "Neither is called wrong"}.`;
    else {
      verdict = `${cap(doing(d, two[hi]))} is worth ${gap.toFixed(2)} bb more than ${doing(d, two[lo])}${d.street ? `, ${pct(gap / d.pot, gap / d.pot < 0.1 ? 1 : 0)} of the pot` : ""}.`;
      if (d.freq[two[lo]] > d.freq[two[hi]]) verdict += ` The solver still prefers ${doing(d, two[lo])}, so do not read much into the gap.`;
      else if (d.freq[two[lo]] >= 0.15) verdict += ` The solver plays both, so the lesser one is no mistake.`;
    }
  }
  // The two equity rows alone would make every such fold look like a mistake.
  const reason = facts.call && two.some((k) => d.acts[k].t === "c") ? notAllWon(d, !!kindOff(d)) : "";
  return { rows, verdict, close, what, names, reason };
}

/** How far the numbers can be trusted, for the player. */
export const trustWords = (d) => [
  d.proxy ? `The numbers belong to ${prettyAll(d.proxy)}, the nearest hand the solver gets here with.` : "",
  d.multi ? roughOf(d) : d.street ? `Two players, a few bet sizes, equity without later betting.` : onChart(d) ? CHART_SAY : `From the preflop charts, which come from self-play${d.ev ? "; the values are estimates" : ""}.`,
  d.multi ? "" : roughness(d),
].filter(Boolean).join(" ");

export async function choicesCard(a, ctx) {
  const d = ctx.decision;
  if (!d?.freq?.length || !d.acts || d.acts.length < 2) throw new Gone("There is no solved decision here to compare.");
  const one = (t) => matchAct(t, d.acts, d.freq, d.pot);
  let i = a.a ? one(a.a) : d.acts[ctx.chosen] ? ctx.chosen : mainOf(d);
  let j = a.b ? one(a.b) : other(d, i);
  if (!a.a && a.b && i === j) i = other(d, j);
  if (i === j || j < 0) throw new Gone("Those are the same action here.");
  const s = await sideBySide(d, i, j);
  const mine = d.acts[ctx.chosen] ? ctx.chosen : -1;
  const best = mainOf(d);
  // A bet can be the main play though each single size is rarer than a check: then the sizes are counted together.
  const all = d.acts.reduce((n, x, k) => n + (isAggro(x) ? d.freq[k] : 0), 0);
  const tag = (k) => (k === mine ? "Your choice" : k !== best ? "The other choice" : d.freq[k] < Math.max(...d.freq) ? `All sizes together ${share(all)}` : byChart(d) ? "The chart's main play" : "The solver's main play");
  const trust = trustWords(d);
  return {
    say: `${s.names[0]} beside ${s.names[1]}. ${s.rows.map((r) => `${r.label}: ${r.cells[0] || "-"} and ${r.cells[1] || "-"}`).join("; ")}. ${s.verdict}${s.what ? " " + s.what : ""}${s.reason ? " " + s.reason : ""} ${trust}`,
    el: frame("choices", { title: `${s.names[0]} or ${low(s.names[1])}`, sub: d.title || "This decision" },
      h("p.tm-line", s.verdict),
      h("table.tm-diff.tm-pick.num", h("thead", h("tr", h("td"), [i, j].map((k, x) => h("th", { scope: "col" }, h("b", s.names[x]), h("span", tag(k)))))),
        h("tbody", s.rows.map((r) => h("tr", h("th", { scope: "row" }, r.label), r.cells.map((t) => h("td", { class: /^no /.test(t) ? "none" : "" }, t)))))),
      s.what && h("p.tm-line", s.what),
      s.reason && h("p.tm-line", s.reason),
      h("p.tm-exact", trust)),
  };
}
