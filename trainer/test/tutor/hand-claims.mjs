// Holds every sentence about a whole hand (lessonOf in hand-line.js) against the decisions themselves. A sentence without a rule is a fault.
//   storyFaults(lesson, answers, story, {won, sure})  -> ["what is wrong: the sentence"]; answers: [{d, i, g}]
// The reason of one decision is taken over word for word from plain.js, whose sentences plain-claims.mjs checks. Here it only has to belong to the decision that is named.
import { model as M } from "./app.mjs";
const RANK = { fold: 0, check: 0, call: 1, raise: 2 };
const STREET = { "before the flop": 0, "on the flop": 1, "on the turn": 2, "on the river": 3 };
const WHERE = "(before the flop|on the (?:flop|turn|river))";
const MANY = `${WHERE}(?:(?:, ${WHERE})? and ${WHERE})?`;
const streets = (t) => new Set((t.match(new RegExp(WHERE, "gi")) || []).map((x) => STREET[x.toLowerCase()]));
const eq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const NUM = { one: 1, two: 2, three: 3, four: 4 };
const HINTS = /\b(?:right|wrong|mistake|good|bad|better|fine)\b/i;

export async function storyFaults(x, answers, story, { won = 0, sure = (e) => M.counts(e.g) && !e.d.rough && !e.d.proxy } = {}) {
  if (!x) return answers.length < 2 ? [] : ["no lesson for a hand with several decisions"];
  const all = answers.map((e, k) => {
    const [d, i] = [e.d, e.i];
    const ok = !!sure(e);
    const top = d.acts && M.mainOf(d);
    const by = new Map();
    d.acts.forEach((a, j) => by.set(M.kindOf(a), Math.max(by.get(M.kindOf(a)) ?? -1e9, d.ev?.[j] ?? NaN)));
    const v = [...by.values()].sort((a, b) => b - a);
    return { e, k, d, i, ok, s: d.street, did: M.kindOf(d.acts[i]), noun: d.acts[i].t === "b" ? "bet" : M.kindOf(d.acts[i]), best: M.kindOf(d.acts[top]), bestNoun: d.acts[top].t === "b" ? "bet" : M.kindOf(d.acts[top]), wrong: ok && e.g.score < 100, score: e.g?.score, loss: e.g?.loss, hangs: v[0] - v[1] };
  });
  const S = all.filter((y) => y.ok);
  const bad = S.filter((y) => y.wrong);
  const open = all.filter((y) => !y.ok);
  const set = (l) => new Set(l.map((y) => y.s));
  const at = (noun, where, l = S) => l.filter((y) => y.noun === noun && y.s === STREET[where.toLowerCase()]);
  const top = (l) => l.every((y) => y.score >= bad.reduce((n, z) => Math.min(n, z.score), 100));
  let named = null; // the decision that the sentences after this one explain
  const rules = [
    [/^(.+) you put money in where (a fold|a check|less) was better\.$/, (m) => bad.length > 1 && eq(streets(m[1]), set(bad)) && bad.every((y) => RANK[y.did] > RANK[y.best] && (m[2] === "less" || y.best === m[2].slice(2)))],
    [/^(.+) you held back where the solver puts money in\.$/, (m) => bad.length > 1 && eq(streets(m[1]), set(bad)) && bad.every((y) => RANK[y.did] < RANK[y.best])],
    [new RegExp(`^The (\\w+) ${WHERE} was the worst of them\\.$`), (m) => (named = at(m[1], m[2], bad).find((y) => bad.every((z) => z === y || y.score < z.score || (y.score === z.score && y.loss > z.loss))))],
    [new RegExp(`^The (\\w+) ${WHERE} was not the best play, but it cost little\\.$`), (m) => (named = at(m[1], m[2], bad).find((y) => y.e.g.share < 0.025))],
    [new RegExp(`^The mistake was your (\\w+) decision ${WHERE}\\.$`), (m) => { const y = all.filter((z) => z.s === STREET[m[2]])[["first", "second", "third", "fourth"].indexOf(m[1])]; return bad.length === 1 && y?.wrong && (named = y); }],
    [/^The (\w+) was right, its size was not\.$/, (m) => ((c) => c.length && (named = c.includes(named) ? named : c[0]))(bad.filter((y) => y.noun === m[1] && y.did === y.best && top([y]) !== null))],
    [/^The (\w+) was the right idea, but too (big|small)\.$/, (m) => ((c) => c.length && (named = c.includes(named) ? named : c[0]))(bad.filter((y) => y.noun === m[1] && y.did === y.best && y.d.acts[y.i].to > y.d.acts[M.mainOf(y.d)].to === (m[2] === "big")).sort((a, b) => a.score - b.score || b.loss - a.loss))],
    [/^The solver would (\w+), you chose the (\w+)\.$/, (m) => ((c) => c.length && (named = c.includes(named) ? named : c.sort((a, b) => a.score - b.score || b.loss - a.loss)[0]))(bad.filter((y) => y.noun === m[2] && y.bestNoun === m[1]))],
    [/^(?:Another mistake|Others) came (.+)\.$/, (m) => bad.length > 1 && eq(streets(m[1]), set(bad.filter((y) => y !== named)))],
    [/^Everything after it was about a pot you should have left\.$/, () => all[0].wrong && all[0].best === "fold" && all.length > 1],
    [/^You won the pot, but one result is mostly luck: over many hands this play costs money\.$/, () => bad.some((y) => RANK[y.did] > RANK[y.best]) && won > 0.5],
    [/^You won the pot, but on average the better play wins more\.$/, () => bad.length && !bad.some((y) => RANK[y.did] > RANK[y.best]) && won > 0.5],
    [/^You lost the pot, and there was nothing to do better\.$/, () => !bad.length && !open.length && won < -0.5],
    [/^Losing the pot does not change that\.$/, () => !bad.length && open.length && won < -0.5],
    [new RegExp(`^The (\\w+) ${WHERE} was right, and so was the (fold|check) ${WHERE}\\.$`), (m) => !bad.length && at(m[1], m[2]).length && at(m[3], m[4]).includes(S.at(-1))],
    [new RegExp(`^You put money in (${MANY}), each time with worse hands left to call\\.$`), (m) => !bad.length && [...streets(m[1])].every((s) => S.some((y) => y.s === s && y.did === "raise" && y.d.meet?.bets[y.i]?.beats > 0.5))],
    [new RegExp(`^The (\\w+) ${WHERE} was there to make better hands fold, and that was right\\.$`), (m) => !bad.length && (named = at(m[1], m[2]).find((y) => y.d.meet?.bets[y.i]?.better >= 0.24))],
    [new RegExp(`^You called (${MANY}), and each call was good enough for its price\\.$`), (m) => !bad.length && eq(streets(m[1]), set(S.filter((y) => y.did === "call"))) && !S.some((y) => y.did === "raise")],
    [/^Checking was right each time\.$/, () => !bad.length && S.length > 1 && S.every((y) => y.did === "check")],
    [new RegExp(`^The (\\w+) ${WHERE} was right\\.$`), (m) => !bad.length && S.length === 1 && (named = at(m[1], m[2])[0])],
    [/^Nothing here was a mistake\.$/, () => !bad.length && !open.length],
    [/^No graded decision was a mistake\.$/, () => !bad.length && open.length && S.length > 1],
    [new RegExp(`^(What|After the flop, what) mattered most was the (\\w+) ${WHERE}\\.$`), (m) => !bad.length && (named = at(m[2], m[3]).find((y) => S.every((z) => z === y || (m[1] !== "What" && !z.s) || (y.hangs > z.hangs * 1.19 && y.hangs > 0.039 * y.d.pot))))],
    [new RegExp(`^One decision that counted was the (\\w+) ${WHERE}\\.$`), (m) => !bad.length && (named = at(m[1], m[2]).find((y) => y.hangs > 0.039 * y.d.pot))],
    [/^And little hung on any of them: each time another play was worth about as much\.$/, () => !bad.length && S.length > 1 && S.every((y) => y.hangs <= 0.041 * y.d.pot)],
    [/^None of your decisions here got a (?:sure )?grade\.$/, () => !S.length],
    [/^Each of them was too close to call\.$/, () => !S.length && all.every((y) => y.e.g?.tied)],
    [/^So do not read anything into how it ended\.$/, () => !S.length],
    [/^(.+) (?:was|were) (not judged, so nothing here is about that|too close to grade)\.$/, (m) => {
      const l = open.filter((y) => !!y.e.g?.tied === /close/.test(m[2]));
      const n = /(\w+) of your (\w+) decisions/i.exec(m[1]);
      const s = set(l);
      if (n && (NUM[n[1].toLowerCase()] !== l.filter((y) => y.s === [...streets(m[1].slice(n.index))][0]).length || NUM[n[2]] !== all.filter((y) => y.s === [...streets(m[1].slice(n.index))][0]).length)) return false;
      return l.length && eq(streets(m[1]), s) && !HINTS.test(m[0]);
    }],
    // How the hand's worth moved: only said where no reason of a decision is there.
    [new RegExp(`^${WHERE} your .+ beat .+ of what .+ could hold, ${WHERE} .+\\.$`, "i"), (m) => all.some((y) => y.s === STREET[m[1].toLowerCase()]) && all.some((y) => y.s === STREET[m[2]])],
    [/^Your hand stayed the same, theirs got better: weak hands drop out along the way\.$|^The new card made the difference\.$/, () => true],
  ];
  const out = [];
  // First the reason is taken out as a whole: it belongs to one decision, and to the one named just before it.
  let text = x.text;
  const said = S.map((y) => [y, story[y.k].why]).filter(([, t]) => t);
  let of = null;
  const tails = said.flatMap(([y, t]) => [t, t.split(/(?<=\.) (?=[A-Z0-9])/).slice(1).join(" ")].filter((z) => z && text.includes(z)).map((z) => [y, z])).sort((a, b) => b[1].length - a[1].length);
  if (tails.length) (of = tails[0][0]), (text = text.replace(tails[0][1], "\u0001"));
  for (const s of text.split(/(?<=\.) (?=[A-Z0-9])|(?<=\.) (?=\u0001)|(?<=\u0001) /).filter(Boolean)) {
    if (s === "\u0001") { if (!named && of.wrong && of.did === of.best && bad.every((y) => y.score >= of.score)) named = of; // a wrong size: its reason comes first
      if (named !== of) out.push(`the reason belongs to another decision than the one named: ${of.d.street} and ${named?.s}`); continue; }
    const r = rules.find(([re]) => re.test(s));
    let ok = false;
    try { ok = !!r && !!r[1](r[0].exec(s)); } catch (e) { if (!(e instanceof TypeError)) throw e; }
    if (!ok) out.push(`${r ? "not so" : "unknown"}: ${s}`);
  }
  // A decision without a verdict has to be named as such, and the heading may not claim more than the grades.
  if (S.length && open.length && !/not judged|too close to grade/.test(x.text)) out.push("the decisions without a verdict are not named");
  if (/^Right until/.test(x.head) && !(named && all.slice(0, named.k).every((y) => y.ok && !y.wrong))) out.push(`heading: ${x.head}`);
  if (/mistake|slip|careful/i.test(x.head) && !/^No mistake/.test(x.head) !== bad.length > 0) out.push(`heading: ${x.head}`);
  if (/^Played like the solver/.test(x.head) && (bad.length || open.length)) out.push(`heading: ${x.head}`);
  const w = new RegExp(WHERE).exec(x.head);
  if (w && named && !/One of the big/.test(x.head) && named.s !== STREET[w[1]]) out.push(`heading: ${x.head}`);
  if (x.text.length > 700) out.push(`too long: ${x.text.length}`);
  return out;
}
