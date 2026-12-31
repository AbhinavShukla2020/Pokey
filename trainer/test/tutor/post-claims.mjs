// Everything the app says about a turn or river decision of two players, not only the reasons that claims.mjs knows:
// the hint before the answer, the question, what would change the answer, and every fact the tutor is given.
//   FLOPS=<sample folder of claims-sample.mjs> [WEB=<js folder of another version>] node trainer/test/tutor/post-claims.mjs [every nth decision] [show]   (FROM=1 starts at the second one)
// Prints how many sentences are true, false or say nothing. A sentence without a rule here counts as false, so that
// nothing new goes unchecked. The figures are worked out from the solution once more (truth() of claims.mjs, and below).
import { pathToFileURL } from "node:url";
import { cards as C, drills, load, model, stop, engine } from "./app.mjs";
import { sample, show, unsettled, verdicts } from "./claims.mjs";

const { strength } = await load("dealer.js");
const { reasons } = await load("tutor-why.js");
const whyjs = await load("why.js");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const W = (l) => sum(l.map((x) => x[1]));
const pc = (x) => +x / 100;
const near = (a, b, tol = 0.0125) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const figs = (t) => [...t.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => pc(m[1]));
const HEAD = 2 ** 26; // strength() without its kickers: 0 high card .. 8 straight flush

/** What is wrong with the words for the player's own hand, from the engine's evaluation: "" when nothing is. */
export function misnamed(text, hole, board) {
  const all = strength([...hole, ...board]);
  const own = strength(board);
  const [a, b] = [Math.floor(all / HEAD), Math.floor(own / HEAD)];
  const river = board.length === 5;
  if (river && /overcard|draw|gutshot/.test(text)) return "nothing can come on the river";
  const plays = river && all === own;
  if (plays && !/all on the board|the board's|counterfeited/.test(text)) return "plays the board";
  const paired = hole.some((c) => board.some((x) => C.rank(x) === C.rank(c))) || C.rank(hole[0]) === C.rank(hole[1]);
  if (a === b && a >= (river ? 0 : 2) && a <= 3 && !paired && !plays && !(a === 0 && Math.max(...hole.map(C.rank)) > Math.max(...board.map(C.rank))) && !/kicker/.test(text)) return "only a kicker is the player's";
  return "";
}

/** Everything about one decision that the rules below need and truth() does not hold. */
async function more(d, t) {
  const v = d.view;
  const [me, foe] = [v.reach[v.player], v.reach[1 - v.player]];
  const range = (r) => { const m = Math.max(...r); return [...r].map((w, c) => [c, w / m]).filter((x) => x[1] > 0.0005); };
  const mine = range(me);
  const open = C.listed(foe);
  const free = open.filter(([c]) => !C.COMBOS[c].some((x) => d.hero.cards.includes(x)));
  const pow = strength([...d.hero.cards, ...d.board]);
  const lead = (c) => Math.sign(pow - strength([...C.COMBOS[c], ...d.board]));
  const strong = (l) => W(l.filter(([c]) => strength([...C.COMBOS[c], ...d.board]) >= 2 * HEAD && C.read(C.COMBOS[c], d.board).group >= 5)) / W(l);
  const answers = [];
  for (const [i, a] of d.acts.entries()) {
    if (v.next(i) !== "node" || !d.tree.has([...d.steps, i])) continue;
    const n = await d.tree.node([...d.steps, i]);
    const part = (ok) => free.map(([c, w]) => [c, w * sum((n.at(c)?.freq || []).filter((_, j) => ok(n.acts[j])))]).filter((x) => x[1] > 1e-6);
    answers[i] = { folds: part((x) => x.t === "f"), stay: part((x) => x.t !== "f"), ups: part(model.isAggro), a };
  }
  return { open, free, mine, lead, strong: [strong(mine), strong(open)], answers, pow };
}
/** "second pair 40% (A8s, 87s), gutshot 12%": are the shares those of the list? */
function listed(text, list, board) {
  if (/^none/.test(text)) return !list.length;
  const by = new Map();
  for (const [c, w] of list) {
    const r = C.read(C.COMBOS[c], board);
    const k = (r.group < 3 && r.draws.find((x) => x.k !== "backdoor")?.k) || r.cat;
    by.set(k, (by.get(k) || 0) + w / W(list));
  }
  const items = [...text.matchAll(/([a-z][a-z ]*?) (\d+)% \(([^)]*)\)/g)];
  return items.length > 0 && items.every(([, k, x, eg]) => {
    const name = { nothing: "no pair", overcards: "two overcards" }[k.trim()] || k.trim();
    return near(by.get(name), pc(x)) && eg.split(", ").every((h) => list.some(([c]) => C.className(C.CLASS[c]) === h));
  });
}
const two = (x) => Math.round(x * 100) / 100;
const LESS = "nothing";

/** The tutor's facts: [pattern, (match, truth, decision, more) -> true, false or LESS (true, and says nothing)]. */
const FACTS = [
  [/^Range against range: .* averages (\d+)% equity/, (m, t) => near(pc(m[1]), t.range.equity) && near(figs(m.input).at(-2), t.range.strong[0], 0.02) && near(figs(m.input).at(-1), t.range.strong[1], 0.02)],
  [/range, with the player's own cards taken out, is mostly (.*)\.$/, (m, t, d, x) => listed(m[1], x.free, d.board)],
  [/^This hand has (\d+)% equity against .* ahead of (\d+)%/, (m, t) => {
    // Hands that tie are named by themselves, and are not among those it is ahead of.
    const tied = /; (\d+)% ties with it\.$/.exec(m.input);
    return near(pc(m[1]), t.equity) && (tied ? near(pc(tied[1]), t.ties) && near(pc(m[2]), t.beats - t.ties / 2) : t.ties < 0.035 && near(pc(m[2]), t.beats));
  }],
  [/^Margin: (.*) is worth ([\d.]+) bb more than (.*), ([\d.]+)% of the pot/, (m, t, d) => near(+m[2], gapOf(d), 0.011) && near(pc(m[4]), gapOf(d) / d.pot, 0.002) && (!/clear difference/.test(m.input) || gapOf(d) > 2 * t.noise * d.pot)
    // Between what the solution can be off and the line for a mistake, the reason is that other ranges or bet sizes could change it.
    && (!/less than this solution can be off/.test(m.input) || !unsettled(gapOf(d) / t.pot, d)) && (!/other ranges or more bet sizes/.test(m.input) || unsettled(gapOf(d) / t.pot, d))],
  [/^Margin: .* worth nearly the same \(([\d.]+) bb/, (m, t, d) => near(+m[1], gapOf(d), 0.011)],
  [/^(.*): \S+ folds (<?\d+)% \(a bluff with no equity needs (\d+)%\)/, (m, t, d, x) => {
    const i = Object.keys(t.bets).find((q) => near(pc(m[3]), t.bets[q].need) && near(pc(m[2].replace("<", "")), t.bets[q].fold));
    if (i === undefined) return false;
    const b = t.bets[i];
    const { folds, stay } = x.answers[i];
    const against = /Against that this hand has (\d+)% equity and is ahead of (\d+)%(?:, mostly (.*))?\.$/.exec(m.input);
    const ups = /raises (\d+)% \(this hand has (\d+)% equity/.exec(m.input);
    return listed(/What folds: (.*?)\.(?: What|$)/.exec(m.input)[1], folds, d.board) && (!against || (near(pc(against[1]), b.eqStay) && near(pc(against[2]), b.beatsStay)
      && listed(/What continues: (.*)\. Against/.exec(m.input)[1], stay, d.board) && (!against[3] || listed(against[3], stay.filter(([c]) => x.lead(c) > 0), d.board)))) && (!ups || (near(pc(ups[1]), b.raise) && near(pc(ups[2]), b.eqRaise, 0.02)));
  }],
  [/^If (.*) is called, the pot is ([\d.]+) bb with ([\d.]+) bb behind/, (m, t, d) => d.acts.some((a) => {
    if (!model.isAggro(a)) return false;
    const [me, foe] = [d.view.bets[d.view.player], d.view.bets[1 - d.view.player]];
    const left = Math.min(...d.view.stacks.map((s, p) => s - (a.to - d.view.bets[p])));
    return Math.abs(d.pot + 2 * a.to - me - foe - m[2]) < 0.06 && Math.abs(left - m[3]) < 0.06;
  })],
  [/^For this hand, /, () => true], // claims.mjs
  [/^Blockers: holding .* moves the folds/, () => true], // claims.mjs
  [/^Blockers are not a reason here: .* the folds/, (m, t) => Object.values(t.bets).some((b) => Math.abs(b.fold - b.fold0) < 0.022)],
  [/^Check: \S+ then bets (\d+)% of the time, and this hand has (\d+)% equity/, (m, t) => near(pc(m[1]), t.check.bets) && near(pc(m[2]), t.check.equity) && (!/ahead of/.test(m.input) || near(figs(m.input)[2], t.check.beats))],
  [/^Check: showdown, which this hand wins (\d+)%/, (m, t, d) => t.river && d.view.player === 1 && near(pc(m[1]), t.equity)],
  [/betting range: (\d+)% is ahead of this hand now, mostly (.*?)(?:; (\d+)% is behind it, mostly (.*?)|; almost nothing is behind it)(?:\. (\d+)% ties with it)?\.$/, (m, t, d, x) => {
    const [over, under] = [x.free.filter(([c]) => x.lead(c) < 0), x.free.filter(([c]) => x.lead(c) > 0)];
    const all = W(x.free);
    return near(pc(m[1]), W(over) / all) && listed(m[2], over, d.board) && (m[3] ? near(pc(m[3]), W(under) / all) && listed(m[4], under, d.board) : W(under) < 0.035 * all) && (!m[5] || near(pc(m[5]), 1 - (W(over) + W(under)) / all));
  }],
  [/^Calling wins (\d+)% of the time, half a win for a tie, and needs (\d+)%/, (m, t) => near(pc(m[1]), t.equity) && near(pc(m[2]), t.need)],
  [/^The hand has (\d+)% raw equity, but once later betting is counted a call is worth about (\d+)%.* against (\d+)% needed/, (m, t) => near(pc(m[1]), t.equity) && near(pc(m[2]), Math.max(0, t.call.kept)) && near(pc(m[3]), t.need) && t.call.later],
  [/^Next card: /, async (m, t, d, x) => {
    // Cards said by name, each with the share it leads to: the best ones must really be better than the worst ones.
    const eq = async (c) => (await engine.equity({ a: [[C.combo(...d.hero.cards), 1]], b: x.free.filter(([q]) => !C.COMBOS[q].includes(c)).map(([q, w]) => [q, Math.max(1e-3, Math.min(1, w))]), board: C.names([...d.board, c]) })).equity;
    const [good, bad] = [/best \w+ are (.*?), \d+ of/.exec(m.input)?.[1], /worst are (.*?), \d+ cards/.exec(m.input)?.[1]];
    const one = async (txt) => { const c = [...(txt || "").matchAll(/(10|[2-9JQKA])([♣♦♥♠])/g)].map((q) => C.parse(q[0])?.[0]).filter((q) => q !== undefined).slice(0, 2); return Promise.all(c.map(eq)); };
    const [g, b] = [await one(good), await one(bad)];
    return g.every((q) => q > t.equity) && b.every((q) => q < t.equity);
  }],
  [/^Calling wins (\d+)% of the time and needs (\d+)%\. No more bets/, (m, t) => near(pc(m[1]), t.equity) && near(pc(m[2]), t.need) && !t.call.later],
  [/^Pattern: the player's hands of this kind \((.*?)\) go (.*?)\.(?: Exceptions nearby: (.*))?$/, (m, t, d) => {
    const self = C.read(d.hero.cards, d.board);
    const draw = (r) => r.draws.find((q) => q.k !== "backdoor")?.k;
    const mix = d.acts.map(() => 0);
    const most = Math.max(...d.view.reach[d.view.player]);
    for (const [c, h] of d.view.hands) {
      const r = C.read(C.COMBOS[c], d.board);
      if (r.cat === self.cat && draw(r) === draw(self)) h.freq.forEach((f, i) => (mix[i] += (d.view.reach[d.view.player][c] / most) * f));
    }
    const all = sum(mix);
    const said = [...m[2].matchAll(/<?(\d+)%(?=,|$)/g)].map((q) => pc(q[1]));
    return said.length === mix.length && mix.every((q, i) => near(said[i], q / all, 0.03));
  }],
];
const gapOf = (d) => {
  const at = d.ev.indexOf(Math.max(...d.ev));
  const k = (a) => (model.isAggro(a) ? "r" : a.t);
  return d.ev[at] - Math.max(...d.ev.filter((_, i) => k(d.acts[i]) !== k(d.acts[at])));
};

const named = (d, n) => d.seats.some((s, i) => s.name === n && !s.folded && i !== d.hero.seat);
const WORDS = { "one time in twenty": 1 / 20, "one time in ten": 1 / 10, "one time in eight": 1 / 8, "one time in six": 1 / 6, "one time in five": 1 / 5, "one time in four": 1 / 4, "three times in ten": 3 / 10, "one time in three": 1 / 3, "two times in five": 2 / 5, "half the time": 1 / 2, "three times in five": 3 / 5, "two times in three": 2 / 3, "three times in four": 3 / 4, "four times in five": 4 / 5, "nine times in ten": 9 / 10 };
/** Is "a little more than one time in four" what x is? */
export function oftenIs(text, x) {
  const m = /^(about|a little more than|a little less than|less than) (.*)$/.exec(text);
  const y = m && WORDS[m[2]];
  if (!y) return false;
  return m[1] === "about" ? Math.abs(x / y - 1) < 0.07 : m[1] === "a little more than" ? x > y && x < 1.42 * y : m[1] === "a little less than" ? x < y && x > 0.79 * y : x < y;
}
/** What is wrong with a question: the answer marked right has to be the one that fits, and by far. */
export function quizFault(d, q, x, range) {
  if (q.options.length !== 3 || new Set(q.options).size !== 3 || !q.options[q.right]) return "options";
  if (/%/.test([q.q, ...q.options, q.after].join(" "))) return "a percentage";
  const said = q.options.map((o) => WORDS[o[0].toLowerCase() + o.slice(1)]);
  if (/^It costs/.test(q.q)) {
    const need = d.toCall / (d.toCall + +/to win ([\d.]+) bb/.exec(q.q)[1]);
    if (said.some((y) => !y)) return "unknown words";
    const off = said.map((y) => Math.abs(Math.log(y / need)));
    return off.every((o, i) => i === q.right || o > off[q.right] + 0.15) ? "" : "two answers fit";
  }
  if (/^Who has more strong/.test(q.q)) { const [a, b] = x.strong; return [a > b * 1.2, b > a * 1.2, Math.max(a, b) < 1.27 * Math.min(a, b) || Math.abs(a - b) < 0.022][q.right] ? "" : "wrong answer"; }
  if (/^Whose whole range/.test(q.q)) return [range > 0.515, range < 0.485, Math.abs(range - 0.5) < 0.025][q.right] ? "" : "wrong answer";
  return "unknown question";
}

/** Hint, question and the line under the answer. */
const PAGE = [
  [/^The board is (.*), and you have /, (m, t, d, x) => {
    // "Paired" is one pair, and the board's own pair or better is nothing to think about.
    const most = Math.floor(strength(d.board) / HEAD);
    if (/\bpaired\b/.test(m[1]) !== (most === 1) || (most > 1 && /two pair or better/.test(m.input))) return false;
    // A question about missed draws needs draws that could have missed.
    if (/missed/.test(m.input)) {
      const turn = d.board.slice(0, 4);
      const n = W(x.free.filter(([c]) => C.read(C.COMBOS[c], d.board).group < 2 && [d.board.slice(0, 3), turn].some((b) => C.read(C.COMBOS[c], b).draws.some((q) => q.k !== "backdoor"))));
      if (n < 0.005 * W(x.free)) return false;
    }
    const [a, b] = x.strong;
    if (/Neither range has many more strong hands/.test(m.input) && Math.abs(a - b) > 0.035) return false;
    const need = /A call needs (\d+)%/.exec(m.input);
    return !need || near(pc(need[1]), t.need);
  }],
  [/^You put in ([\d.]+) bb to win ([\d.]+) bb, so you need to win (.*?)(, before any later betting)?\.(?: The (smaller|bigger) the bet is next to the pot, the (?:less|more) often you have to be right\.)?$/, (m, t, d) => {
    if (m[5] && (m[5] === "smaller" ? t.need > 0.26 : t.need < 0.29)) return false;
    const over = d.street === 3 || d.seats.some((s) => !s.folded && s.stack < 0.01);
    return Math.abs(m[1] - d.toCall) < 0.06 && Math.abs(m[1] / (+m[1] + +m[2]) - t.need) < 0.01 && oftenIs(m[3], t.need) && !m[4] === over;
  }],
  // Who has more strong hands, and two of them by name: each at least three times as much of the one range as of the other.
  [/^You and (\S+) hold such hands about equally often here\.$/, (m, t, d, x) => { const [a, b] = x.strong; return named(d, m[1]) && (Math.max(a, b) < 1.27 * Math.min(a, b) || Math.abs(a - b) < 0.022); }],
  [/^(?:You hold|(\S+) holds) them clearly more often\.(?: (\w+)(?: and (\w+))? (?:is|are) in (?:your|(\S+)'s) range far more often than in (?:yours|(\S+)'s)\.)?$/, (m, t, d, x) => {
    const [a, b] = m[1] ? [x.strong[1], x.strong[0]] : x.strong;
    if (a < 1.23 * b || a - b < 0.018 || [m[1], m[4], m[5]].some((n) => n && !named(d, n)) || (m[2] && !m[1] !== !m[4])) return false;
    const share = (l, k) => W(l.filter(([c]) => C.className(C.CLASS[c]) === k && C.read(C.COMBOS[c], d.board).group >= 5)) / W(l);
    const [us, them] = m[1] ? [x.open, x.mine] : [x.mine, x.open];
    return [m[2], m[3]].filter(Boolean).every((k) => share(us, k) > 0.003 && share(us, k) > 3 * share(them, k));
  }],
  [/^Dealt out to the end, (?:your hands and (\S+)'s win about equally often|(?:your|(\S+)'s) hands win (a little|clearly) more often on average)\./, (m, t, d) => {
    const e = t.range.equity;
    if (/equally/.test(m[0])) return named(d, m[1]) && Math.abs(e - 0.5) < 0.025;
    const by = m[2] ? 0.5 - e : e - 0.5;
    return (!m[2] || named(d, m[2])) && by > 0.015 && (m[3] === "a little" ? by < 0.055 : by > 0.045) && / That is about all hands together, not about the one you hold\.$/.test(m.input);
  }],
  [/^Against \S+ (betting|raising to) (.*) instead, this hand mostly (\w+)/, async (m, t, d) => {
    const up = d.steps.slice(0, -1);
    const n = await d.tree.node(up);
    for (const [i, a] of n.acts.entries()) {
      if (i === d.steps.at(-1) || !model.isAggro(a) || !d.tree.has([...up, i])) continue;
      const y = await d.tree.node([...up, i]);
      const q = y.at(C.combo(...d.hero.cards));
      const say = { folds: "f", calls: "c", raises: "r", checks: "x", bets: "b" }[m[3]];
      if (q && sum(q.freq.filter((_, j) => (model.isAggro(y.acts[j]) ? "r" : y.acts[j].t) === say)) > 0.5) return true;
    }
    return false;
  }],
  [/would mostly be an? (\w+) here/, (m, t, d) => {
    const want = m[1] === "bet" ? "raise" : m[1];
    const group = (h) => { const l = [...d.view.hands].filter(([c]) => C.className(C.CLASS[c]) === h).map(([c]) => C.read(C.COMBOS[c], d.board).group); return sum(l) / l.length; };
    const alike = [...m.input.matchAll(/\b([2-9TJQKA]{2}[so]?)\b/g)].every(([, h]) => Math.abs(group(h) - C.read(d.hero.cards, d.board).group) < 3.5);
    const ok = want !== { r: "raise", x: "check", f: "fold", c: "call" }[t.does] && [...m.input.matchAll(/\b([2-9TJQKA]{2}[so]?)\b/g)].every(([, h]) => {
      let [a, n] = [0, 0];
      for (const [c, q] of d.view.hands) if (C.className(C.CLASS[c]) === h) {
        const w = d.view.reach[d.view.player][c];
        n += w;
        a += w * sum(q.freq.filter((_, j) => model.kindOf(d.acts[j]) === want));
      }
      return a / n > 0.5;
    });
    return ok && (alike || LESS); // what a full house does says nothing about a hand without a pair
  }],
];

/** Sentences that are true and tell the player nothing about this decision. */
const EMPTY = [
  [/no single reason stands out\.$/, "no reason"],
  [/are worth about the same here\.$/, "worth the same, without a figure"],
  [/^Not every choice has a simple reason/, "rule without content"],
];

async function by(rules, text, t, d, x) {
  for (const [re, f] of rules) {
    const m = re.exec(text);
    if (!m) continue;
    try { const r = await f(m, t, d, x); return r === LESS ? "empty" : r ? "true" : "false"; } catch (e) { if (!(e instanceof TypeError)) throw e; return "false"; }
  }
  return "unknown";
}
/** All sentences of one decision: [{where, kind, ok: "true" | "false" | "empty" | "unknown", text}] */
export async function said(d, t) {
  const x = await more(d, t);
  const out = [];
  const { r } = await verdicts(d, t);
  for (const y of r) {
    const none = EMPTY.find(([re]) => re.test(y.text));
    out.push({ where: "reason", kind: y.kind, text: y.text, ok: y.ok === false ? "false" : none || y.ok === "trivial" ? "empty" : "true" });
  }
  for (const l of (await reasons(d, t.at)).lines) out.push({ where: "tutor", kind: l.replace(/\S+\d\S*|\b(UTG|HJ|CO|BTN|SB|BB)\b/g, "#").slice(0, 26), text: l, ok: await by(FACTS, l, t, d, x) });
  const q = whyjs.quiz(d);
  for (const l of [whyjs.hint(d), q?.after, await drills.flips(d)]) if (l) out.push({ where: "page", kind: l.replace(/\S*\d\S*/g, "#").slice(0, 14), text: l, ok: await by(PAGE, l, t, d, x) });
  if (q) { const bad = quizFault(d, q, x, t.range?.equity); if (bad) out.push({ where: "page", kind: `question: ${bad}`, text: `${q.q} ${q.options.join(" | ")} -> ${q.options[q.right]}`, ok: "false" }); }
  // The words for the hand itself, wherever they stand.
  for (const y of out) {
    const m = /(?:^You have|and you have) (.*?)(?:, with \d+% equity|\. |\.$)/.exec(y.text);
    const bad = m && misnamed(m[1], d.hero.cards, d.board);
    if (bad) Object.assign(y, { ok: "false", kind: `hand name: ${bad}` });
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , step = "1", see] = process.argv;
  const all = new Map();
  const n = [0, 0, 0, 0];
  const tot = {};
  let with_ = 0;
  let k = 0;
  for await (const { d, t } of sample(process.env.FLOPS)) {
    if (d.street < 2 || k++ % +step !== +(process.env.FROM || 0)) continue;
    n[d.street]++;
    const l = await said(d, t);
    if (l.some((x) => x.ok !== "true")) with_++;
    for (const x of l) {
      tot[x.ok] = (tot[x.ok] || 0) + 1;
      const g = all.get(`${x.where}: ${x.kind}`) || all.set(`${x.where}: ${x.kind}`, {}).get(`${x.where}: ${x.kind}`);
      g[x.ok] = (g[x.ok] || 0) + 1;
    }
    const bad = l.filter((x) => x.ok !== "true");
    if (see === "all" || (see && bad.length)) console.log(`\n${show(d)}\n${(see === "all" ? l : bad).map((x) => `   ${x.ok.toUpperCase()} ${x.where}, ${x.kind}: ${x.text}`).join("\n")}`);
  }
  console.log(`\n${n[2]} turn and ${n[3]} river decisions, ${with_} with a sentence that is false or empty`, tot);
  for (const [k2, g] of [...all].filter(([, g]) => see || g.false || g.empty || g.unknown).sort()) console.log(k2.padEnd(64), JSON.stringify(g));
  await stop();
}
