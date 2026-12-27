// What Study says by itself about a whole range has to be true: every sentence is worked out anew from the solution. A sentence that
// no rule here knows fails too. What it says about one hand is Practice's own text, checked in test/tutor; here only that it is that text.
//   node --test trainer/test/study/says.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
process.env.FLOPS = dir;
const { sample } = await import("../tutor/claims.mjs");
const { cards: C, load, stop, model, engine } = await import("../tutor/app.mjs");
const S = await load("study-say.js");
const seats = await load("seats.js");
const multi = await load("multiway-lib.js");
const { times } = await load("plain.js");
const { manners } = await load("tutor-check.js");
after(stop);

const MOST = [["nearly everything", 0.85, 1.01], ["most hands", 0.6, 0.85], ["about half of your hands", 0.4, 0.6], ["nearly as many", 0.4, 0.6], ["some", 0.15, 0.4], ["a few", 0.02, 0.15], ["the rest", 0.15, 0.5]];
const DO = { fold: "fold", check: "check", call: "call", raise: "raise", reraise: "raise", bet: "raise" };
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const kinds = (acts, f) => acts.reduce((o, a, i) => ((o[model.kindOf(a)] = (o[model.kindOf(a)] || 0) + f[i]), o), {});
const live = (reach, board) => [...reach].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((x) => board.includes(x)));
const W = (l) => l.reduce((t, x) => t + x[1], 0);
const part = (l, ok) => W(l.filter(([c]) => ok(c))) / (W(l) || 1);

/** Everything the sentences can be about, from the solution alone. */
async function truth(at) {
  const v = at.v || at.multi || at.pf;
  const t = { v, acts: v.acts };
  if (at.pf) {
    const pf = at.pf;
    const w = (r) => [...r].reduce((x, y, k) => x + y * C.classSize(k), 0);
    const me = pf.seats[pf.seat].reach;
    const sums = pf.acts.map((_, i) => (pf.chart || pf.grid).reduce((x, q, k) => x + (q ? q[i] * me[k] * C.classSize(k) : 0), 0));
    const all = sums.reduce((a, b) => a + b, 0);
    t.mix = sums.map((x) => x / all);
    t.names = model.SEATS[pf.seats.length];
    t.me = pf.seat;
    t.left = pf.seats.map((_, i) => i).filter((i) => i !== pf.seat && !pf.seats[i].folded);
    t.up = pf.log.filter((l) => model.isAggro(l.a)).at(-1)?.seat;
    t.share = (i) => w(pf.seats[i].reach) / 1326;
    t.toCall = pf.toCall;
    t.win = pf.pot - pf.seats.reduce((x, s) => x + Math.max(0, s.bet - pf.seats[pf.seat].bet - pf.toCall), 0);
    return t;
  }
  t.mix = v.mix;
  if (at.multi) {
    t.me = v.p;
    t.n = v.live.length - 1;
    t.toCall = v.toCall;
    t.mine = live(v.reach[v.p], v.board).filter(([c]) => v.at(c));
    return t;
  }
  const p = v.player;
  Object.assign(t, { names: at.names, me: p, foe: at.names[1 - p], mine: live(v.reach[p], v.board), theirs: live(v.reach[1 - p], v.board), toCall: Math.min(v.toCall, v.stacks[p]) });
  t.win = v.pot - Math.max(0, v.bets[1 - p] - v.bets[p] - t.toCall);
  const listOf = (l) => { const top = Math.max(...l.map((x) => x[1])); return l.filter((x) => x[1] > top * 0.002).map(([c, w]) => [c, Math.max(0.002, w / top)]); };
  t.eq = async () => (t.e ??= (await engine.equity({ a: listOf(t.mine), b: listOf(t.theirs), board: C.names(v.board) })).equity);
  t.next = async (ok) => { const i = v.acts.reduce((m, a, j) => (ok(a) && (m < 0 || v.mix[j] > v.mix[m]) ? j : m), -1); return { i, n: await at.tree.node([...at.steps, i]) }; };
  return t;
}
const group = (c, t) => C.read(C.COMBOS[c], t.v.board).group;
const big = (t) => [part(t.mine, (c) => group(c, t) >= 5), part(t.theirs, (c) => group(c, t) >= 5)];
// With several players the kinds are those of the Breakdown there, where a pair with a draw can count as a draw.
const FAMILY = (t, at) => (at.multi ? Object.fromEntries([["strong hands", "strong"], ["good top pairs", "top"], ["smaller pairs", "pair"], ["draws", "draw"], ["hands with nothing", "air"]].map(([n, k]) => [n, (c) => multi.kindOf(c, t.v.board) === k && (k !== "strong" || group(c, t) >= 5)])) : {
  "strong hands": (c) => group(c, t) >= 4,
  "smaller pairs": (c) => group(c, t) >= 2 && group(c, t) < 4,
  draws: (c) => group(c, t) < 2 && C.read(C.COMBOS[c], t.v.board).draws.some((x) => x.k !== "backdoor"),
  "hands with nothing": (c) => group(c, t) < 2 && !C.read(C.COMBOS[c], t.v.board).draws.some((x) => x.k !== "backdoor"),
});
const priced = (t, m) => near(+m[1], t.toCall, 0.051) && near(+m[2], t.win, 0.051) && m[3] === times(t.toCall / (t.win + t.toCall));

/** [what it reads like, what has to hold]. */
const RULES = [
  [/^((?:Fold|Check|Call with|Bet (?:small |big )?with|Raise with|Reraise with) [^:.]+)(?:: (.+))?\.$/, async (m, t, at) => {
    const by = kinds(t.acts, t.mix);
    const said = m[1].split(/, | and /).map((x) => /^(\w+)(?: (small|big))?(?: with)? (.+)$/.exec(x));
    for (const [, act, size, much] of said) {
      const [, lo, hi] = MOST.find((y) => y[0] === much) || [];
      const x = by[DO[act.toLowerCase()]];
      if (lo === undefined || !(x >= lo - 1e-9 && x <= hi + 1e-9)) return false;
      if (size) {
        const ups = t.acts.map((a, i) => [a, t.mix[i]]).filter(([a]) => model.isAggro(a));
        const all = ups.reduce((s, y) => s + y[1], 0);
        if (ups.filter(([a]) => (size === "small" ? a.to / t.v.pot <= 0.4 : a.to / t.v.pot >= 0.75)).reduce((s, y) => s + y[1], 0) < 0.7 * all) return false;
      }
    }
    // Whatever is left out is seldom.
    if (by[DO[said[0][1].toLowerCase()]] < 0.85 && Object.entries(by).some(([k, x]) => x >= 0.02 && !said.some((y) => DO[y[1].toLowerCase()] === k))) return false;
    for (const why of m[2] ? m[2].split(/ and (?=your|you |\S+ has|\S+'s)/) : []) if (!(await reason(why, t))) return false;
    return true;
  }],
  [/^This is not strength overall: (.+)\.$/, (m, t) => reason(m[1], t)],
  [/^That is not for weakness: (.+)\. No single reason stands out in the numbers\.$/, async (m, t) => { for (const x of m[1].split(/ and (?=your)/)) if (!(await reason(x, t))) return false; return true; }],
  [/^Neither side is clearly stronger here, so (?:it comes down to the single hand|there is no lead to press with a bet)\.$/, async (m, t) => { const [a, b] = big(t); const e = await t.eq(); return e > 0.459 && e < 0.541 && !(Math.abs(a - b) >= 0.04 && Math.max(a, b) >= 1.5 * Math.min(a, b)); }],
  [/^(\S+) folds so often that this bet makes money even with a hand that can never win\.$/, async (m, t) => {
    const { i, n } = await t.next(model.isAggro);
    const risk = t.acts[i].to;
    const f = n.mix[n.acts.findIndex((a) => a.t === "f")];
    return m[1] === t.foe && f * t.v.pot - (1 - f) * risk > 0;
  }],
  [/^(\S+) often bets after your check, so a good hand still gets chips in\.$/, async (m, t) => { const { n } = await t.next((a) => a.t === "x"); return m[1] === t.foe && n.player !== t.me && kinds(n.acts, n.mix).raise >= 0.5; }],
  [/^(\S+) (bet|raise)s mostly with (two|top) pair or better here\.$/, (m, t) => m[1] === t.foe && (m[2] === "raise") === t.v.bets[t.me] > 0.01 && part(t.theirs, (c) => group(c, t) >= (m[3] === "two" ? 5 : 4)) >= (m[3] === "two" ? 0.5 : 0.6) - 1e-9],
  [/^More than half of the hands (\S+) (?:bet|raise)s here have no pair( yet)?\.$/, (m, t) => m[1] === t.foe && !!m[2] === t.v.street < 3 && part(t.theirs, (c) => group(c, t) < 2) >= 0.5],
  [/^(\S+) (?:bet|raise)s with good hands here, but also with plenty that have no pair( yet)?\.$/, (m, t) => m[1] === t.foe && !!m[2] === t.v.street < 3 && part(t.theirs, (c) => group(c, t) < 2) >= 0.25 && part(t.theirs, (c) => group(c, t) >= 4) > 0.1],
  [/^(\S+) mostly has a pair or better for this (?:bet|raise)\.$/, (m, t) => m[1] === t.foe && part(t.theirs, (c) => group(c, t) >= 2) >= 0.75],
  [/^For ([\d.]+) bb you can win ([\d.]+) bb, so a call has to win (.+?)(, before any later bets)?\.$/, (m, t, at) => at.v && priced(t, m) && !!m[4] === (t.v.street < 3 && t.v.stacks[1 - t.me] > 0.01 && t.v.stacks[t.me] - t.toCall > 0.01)],
  [/^For ([\d.]+) bb you can win ([\d.]+) bb, so a call has to win (.+?)(?:, and you act (before|after) (\S+) on every later street)?\.$/, (m, t) => priced(t, m) && (!m[4] || (m[5] === t.names[t.up] && (m[4] === "before") === t.up > t.me))],
  [/^Your (.+) mostly (bet|raise|call|check|fold)\.$/, (m, t, at) => {
    const of = FAMILY(t, at);
    return m[1].split(/, | and /).every((x) => {
      const l = t.mine.filter(([c]) => of[x](c) && t.v.at(c));
      return W(l) / W(t.mine) > 0.05 && l.reduce((s, [c, w]) => s + w * (kinds(t.acts, t.v.at(c).freq)[DO[m[2]]] || 0), 0) / W(l) >= 0.59;
    });
  }],
  // Rare or rough
  [/^The solver seldom takes the line that led here, so what (\S+) holds is partly a guess\.$/, (m, t) => m[1] === t.foe && t.v.rare < 0.05],
  [/^There is no rule in this spot to learn\.$/, (m, t) => t.v.rare < 0.05],
  [/^Training seldom got here, so parts of this chart contradict each other\.$|^Take the broad picture from it and no rule for a single hand\.$/, (m, t) => !t.v.known || model.disorder(t.v) > model.ROUGH],
  // Before the flop
  [/^(Raise|Play) (.+?)( and fold the rest)?(?:: (.+))?\.$/, (m, t) => {
    const by = kinds(t.acts, t.mix);
    const x = 1 - (by.fold || 0);
    const n = { "nearly every hand": [0.9, 1.01], "most hands": [0.8, 0.9], "about three hands in four": [0.7, 0.8], "about two hands in three": [0.63, 0.71], "about three hands in five": [0.54, 0.64], "about half of all hands": [0.44, 0.55], "about two hands in five": [0.36, 0.45], "about one hand in three": [0.28, 0.37], "about one hand in four": [0.22, 0.29], "about one hand in five": [0.18, 0.225], "about one hand in six": [0.143, 0.183], "about one hand in eight": [0.11, 0.145] }[m[2]];
    return n && x >= n[0] && x <= n[1] && (m[1] === "Raise" ? (by.call || 0) < 0.05 : by.call >= 0.05 && (/^mostly/.test(m[4]) ? by.raise >= by.call : by.call > by.raise));
  }],
  [/^(\w+) players are still to act, and any of them can wake up with a strong hand\.$/, (m, t) => NUM[t.left.length] === m[1].toLowerCase()],
  [/^(\w+) of them would also act after you on every later street\.$/, (m, t) => NUM[t.left.filter((i) => i > t.me).length] === m[1].toLowerCase()],
  [/^So (?:stay with the better hands|you still have to be choosy)\.$/, (m, t) => 1 - kinds(t.acts, t.mix).fold < 0.35],
  [/^Only the blinds are left to get past, and you act after both of them on every later street\.$/, (m, t) => t.left.length === 2 && t.left.every((i) => i < t.me)],
  [/^That lets many weaker hands in\.$/, (m, t) => 1 - (kinds(t.acts, t.mix).fold || 0) >= 0.35],
  [/^Only (\S+) is left to get past, (?:and you act last on every later street|which lets weaker hands in)\.$/, (m, t) => t.left.length === 1 && m[1] === t.names[t.left[0]] && /act last/.test(m[0]) === t.me > t.left[0]],
  [/^But you act first on every later street, which is a real drawback\.$/, (m, t) => t.left.every((i) => i > t.me)],
  [/^(.+) only called, so nobody has raised yet(, and you act last on every later street)?\.$/, (m, t) => t.up === undefined && (!m[2] || t.left.every((i) => i < t.me))],
  [/^(\S+) comes this far with (.+?)(?:, so (.+))?\.$/, (m, t) => {
    const x = t.share(t.up);
    return m[1] === t.names[t.up] && m[2] === S.partOf(x) && (!m[3] || (/strong range/.test(m[3]) ? x <= 0.09 : x >= 0.35));
  }],
  [/^Somebody behind you can still raise\.$/, (m, t) => t.left.some((i) => i !== t.up && !t.v.log.some((x) => x.seat === i))],
  [/^Not only big hands like (\S+) and (\S+) reraise, some weaker ones like (\S+) do too\.$|^The reraises are hands like (\S+) and (\S+)\.$/, (m, t) => m.slice(1).filter(Boolean).every((x) => { const k = C.classFrom(x); return kinds(t.acts, t.v.grid[k]).raise >= 0.7 && t.v.seats[t.me].reach[k] >= 0.5; })],
  // With several opponents
  [/^(\w+) opponents are still in, and a call has to beat every one of them\.$/, (m, t) => NUM[t.n] === m[1].toLowerCase() && t.toCall > 0],
  [/^A bet has to get past (\w+) opponents, and one good hand among them is enough to spoil a bluff\.$/, (m, t) => NUM[t.n] === m[1] && t.n > 1 && !(t.toCall > 0.001)],
  [/^Your hands win (more|less) than an equal share of the pot on average\.$/, (m, t) => (m[1] === "more") === t.v.eq[t.me] > 1 / (t.n + 1) && Math.abs(t.v.eq[t.me] - 1 / (t.n + 1)) > 0.03],
  [/^(\w+) players? can still raise behind you\.$/, (m, t) => NUM[t.v.behind.length] === m[1].toLowerCase()],
];
async function reason(x, t) {
  const [a, b] = big(t);
  const more = (p, q) => p - q >= 0.039 && p >= 1.49 * q;
  if (/^you have more of the very strong hands \(two pair or better\) than \S+$/.test(x)) return more(a, b);
  if (/^\S+ has more of the very strong hands \(two pair or better\) than you$/.test(x)) return more(b, a);
  if (/^your hands are ahead of \S+ overall$/.test(x)) return (await t.eq()) > 0.53;
  if (/^\S+'s hands are ahead of yours overall$/.test(x)) return (await t.eq()) < 0.47;
  return false;
}
const lines = (text) => text.split(/(?<=[.!?])\s+(?=[A-Z])/).reduce((l, x) => (x.startsWith("No single reason") ? [...l.slice(0, -1), `${l.at(-1)} ${x}`] : [...l, x]), []);
async function wrong(text, at) {
  const t = await truth(at);
  const out = [];
  for (const x of lines(text)) {
    let ok = null;
    for (const [re, f] of RULES) {
      const m = re.exec(x);
      if (m && ((ok = await f(m, t, at)), ok)) break;
    }
    if (!ok) out.push(`${ok === null ? "unknown" : "false"}: ${x}`);
  }
  return out;
}

const seen = { n: 0, street: [0, 0, 0, 0], multi: 0, bad: [], long: [], hands: 0, words: [] };
const take = async (at, street, what) => {
  const x = await S.sayRange(at);
  if (!x) return;
  seen.n++;
  at.multi ? seen.multi++ : seen.street[street]++;
  seen.words.push(x.text.split(" ").length);
  for (const y of await wrong(x.text, at)) seen.bad.push(`${what}\n  ${y}\n  ${x.text}`);
  if (manners(`${x.text} ${x.note || ""}`, { most: 85 }).length) seen.long.push(`${what}: ${manners(x.text, { most: 85 })} ${x.text}`);
};
const kept = [];
let step = 0;
for await (const { a, d } of sample(dir, 2)) {
  const names = d.entry.seats.map((s) => model.seatsOf(d.entry)[s]);
  const at = { v: d.view, tree: d.tree, steps: d.steps, names, history: d.history };
  await take(at, d.street, a.k);
  if (step++ % 6 === 0) kept.push({ at, d });
}
const T = { r: "r2.5" };
for (const n of [6, 8]) for (const l of ["", "f", "f f", "f f f", "f f f f", "r", "f r", "f f r", "f f f r", "f f f r f", "f f f f r", "f f f f c", "f f r f", "f f r f f", "r f f f f", "f r f f f", "f f f r f r11", "f f f r r11 f", "f f r r8 f f", "r r8 f f f f", "f f f f r r8", "f f f r c", "c", "f c f"]) {
  const line = [...Array(n - 6).fill("f"), ...l.split(" ").filter(Boolean).map((t) => T[t] || t)];
  const pf = await seats.openingChart(line, seats.preOpt(100, n));
  await take({ pf, line, stack: 100, players: n }, 0, `${n}: ${l}`);
  if (l === "f f f" || l === "f f f r f") kept.push({ at: { pf, line, stack: 100, players: n }, k: C.classFrom("K9s") });
}
for (const x of (await multi.multiIndex()).slice(0, 12)) {
  const pot = await multi.openPot(x.id);
  const open = pot.streets.map((_, k) => pot.node(k)).filter(Boolean).slice(0, 4);
  for (let n = 0; open.length && n < 14; n++) {
    const v = open.shift();
    await take({ multi: v }, v.street, `${x.id} ${v.key}`);
    v.acts.forEach((_, i) => { const to = v.mix[i] >= 0.05 && v.next(i)?.node; const y = to && pot.node(v.k, to); if (y) open.push(y); });
  }
}

test("no sentence about a range is false or unknown", () => assert.deepEqual(seen.bad.slice(0, 12), []));
test("they cover every street and pots with several players", () => {
  console.log(`${seen.n} ranges: before the flop ${seen.street[0]}, flop ${seen.street[1]}, turn ${seen.street[2]}, river ${seen.street[3]}, several players ${seen.multi}. ${(seen.words.reduce((a, b) => a + b, 0) / seen.n).toFixed(0)} words on average, ${Math.max(...seen.words)} at most`);
  assert.ok(seen.n >= 200 && seen.street.every((x) => x >= 25) && seen.multi >= 25, JSON.stringify(seen.street));
});
test("short, without dashes or emoji", () => assert.deepEqual(seen.long, []));
test("a false sentence is found", async () => {
  const { at } = kept.find((x) => x.at.v && !(x.at.v.toCall > 0));
  for (const x of ["Bet big with a few.", "Your draws mostly fold.", "The dealer likes you.", "Nobody folds so often that this bet makes money even with a hand that can never win."]) assert.equal((await wrong(x, at)).length, 1, x);
});

test("a hand gets Practice's own reason", async () => {
  const { plain } = await load("plain.js");
  let n = 0;
  for (const { at, d, k } of kept) {
    const c = d && C.combo(...d.hero.cards);
    const x = await S.sayHand(at, k ?? C.CLASS[c], c ?? null);
    if (!x) continue;
    n++;
    assert.ok(x.text && x.title, "text");
    assert.doesNotMatch([x.title, x.text, x.change, x.low, x.note].join(" "), /undefined|NaN|\u2014/);
    if (x.uncertain) assert.ok(!x.low && !x.change, "nothing more is made of an answer in doubt");
    if (!d) continue;
    const y = plain(x.d, model.mainOf(x.d));
    assert.equal(x.text, y?.text ?? x.text);
    assert.deepEqual(x.d.ev, d.ev, "the very same decision");
  }
  assert.ok(n > 15, String(n));
});

test("what may be said is read off the solution in one place", async () => {
  const { at, d } = kept.find((x) => x.at.v?.street === 1 && !(x.at.v.rare < 0.05));
  const k = C.classOf(...d.hero.cards);
  const as = (o) => ({ ...at, v: Object.assign(Object.create(at.v), o) });
  assert.equal(S.limitOf(at.v, at.tree), "");
  assert.equal(await S.say(as({ source: "live" }), k), null, "a flop solved on the device: nothing");
  assert.equal(await S.sayRange(as({ source: "live" })), null);
  for (const o of [{ ungraded: true }, { graded: false }, { source: "live", ungraded: true }]) {
    const x = await S.say(as(o), k);
    assert.equal(x.mark, S.NOT_GRADED);
    assert.doesNotMatch(x.text, /\d|cost|EV|mistake|earn|money/, "no costs and no figures");
    assert.ok(!x.low && !x.change);
    const r = await S.sayRange(as(o));
    assert.equal(r.mark, S.NOT_GRADED);
    assert.doesNotMatch(r.text, /makes money/);
  }
  assert.equal((await S.say(as({ unpriced: true }), k)).kind, "set");
});

test("a flop solved with one river size: that a range bets is said, not how much", async () => {
  let [flops, sized] = [0, 0];
  for (const { at } of kept.filter(({ at }) => at.v?.street === 1 && at.v.acts.some((a) => a.t === "b"))) {
    const as = (close) => ({ ...at, v: Object.create(at.v, { close: { value: close } }) });
    const [two, one] = [await S.rangeFacts(as(undefined)), await S.rangeFacts(as(0.01))];
    flops++;
    sized += !!(two.small || two.big);
    assert.ok(!one.small && !one.big);
    assert.doesNotMatch((await S.sayRange(as(0.01)))?.text || "", /\bbet (small|big)\b/i);
  }
  assert.ok(flops > 0, "no flop looked at");
  console.log(`${flops} flops, on ${sized} of them a size would have been named`);
});
