// Is what the app says about pots with three and more players true? Every sentence under an answer there is matched to a kind of
// claim and held against the stored solution, or against one solved here for turns and rivers. Equity is dealt out anew.
//   node trainer/test/tutor/multi-claims.mjs [hands per pot] [seed] [streets to solve here]
// Nothing is taken from the code that writes the sentences (multiway.js): who acts behind, what a price is, what each kind of hand
// does and how far a value can be trusted are all worked out again. A sentence of no known kind counts as unknown, which fails.
import { pathToFileURL } from "node:url";
import { cards as C, load, model as M, stop } from "./app.mjs";

const L = await load("multiway-lib.js");
L.TURNS.shown = true; // turns solved on the device are not shown for now (hidden-turns.test.mjs); this is about how they are solved
const { DOUBT } = L;
const MW = await load("multiway.js");
const { alone } = await load("third-man.js");
const S = await load("multiway-solve.js");
const { plainMultiVerdicts } = await import("./plain-multi-claims.mjs");
const { why } = await load("why.js");
const { strength } = await load("dealer.js");
const sum = (l) => l.reduce((a, b) => a + b, 0);
export const dice = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0), seed / 2 ** 32);
const near = (a, b, tol = 0.0125) => a !== null && b !== null && Math.abs(a - b) <= tol;
const says = (a) => (M.isAggro(a) ? "raise" : { f: "fold", x: "check", c: "call" }[a.t]);

/** The hand's share of the pot against everybody's range at once, by dealing: [share, standard error]. */
function dealt(v, hole, rnd, times = 4000) {
  const foes = v.live.filter((q) => q !== v.p).map((q) => {
    const l = [];
    let t = 0;
    v.reach[q].forEach((w, c) => w > 0.0005 && !C.COMBOS[c].some((x) => hole.includes(x) || v.board.includes(x)) && l.push([c, (t += w)]));
    return { l, t };
  });
  let [won, sq, n] = [0, 0, 0];
  for (let go = 0; go < times * 12 && n < times; go++) {
    const dead = new Set([...hole, ...v.board]);
    const hands = foes.map(({ l, t }) => {
      const x = rnd() * t;
      let [a, b] = [0, l.length - 1];
      while (a < b) { const m = (a + b) >> 1; l[m][1] < x ? (a = m + 1) : (b = m); }
      return C.COMBOS[l[a][0]];
    });
    if (hands.some((h) => h.some((c) => dead.has(c) || !dead.add(c)))) continue; // two players cannot hold one card
    const board = [...v.board];
    while (board.length < 5) { const c = Math.floor(rnd() * 52); if (!dead.has(c)) dead.add(c), board.push(c); }
    const me = strength([...hole, ...board]);
    const all = hands.map((h) => strength([...h, ...board]));
    const x = all.some((y) => y > me) ? 0 : 1 / (1 + all.filter((y) => y === me).length);
    won += x, sq += x * x, n++;
  }
  const m = won / n;
  return [m, Math.sqrt(Math.max(0, sq / n - m * m) / n)];
}

const KIND = (c, board) => {
  const r = C.read(C.COMBOS[c], board);
  return r.group >= 5 ? "strong" : r.group === 4 ? "top" : r.draws.some((x) => x.k !== "backdoor") ? "draw" : r.group >= 2 ? "pair" : "air";
};
const memo = new WeakMap();
/** What every kind of hand does at a decision, and the whole range as "all". */
function doing(v) {
  if (memo.has(v)) return memo.get(v);
  const out = {};
  for (const [c, x] of v.hands) for (const k of [KIND(c, v.board), "all"]) {
    const w = v.reach[v.p][c];
    const e = (out[k] ??= { w: 0, raise: 0, fold: 0, call: 0, check: 0 });
    e.w += w;
    x.freq.forEach((f, i) => (e[says(v.acts[i])] += w * f));
  }
  for (const e of Object.values(out)) for (const k of ["raise", "fold", "call", "check"]) e[k] /= e.w;
  memo.set(v, out);
  return out;
}

/** What is so at one decision, worked out from the pot alone. */
export function truth(d, rnd = dice(1)) {
  const v = d.multi.node;
  const x = v.at(C.combo(...d.hero.cards));
  const pot = v.from;
  // Who still has to act once the player calls: everybody with chips who has not answered the last bet.
  const did = new Set();
  let called = 0;
  let bet = false;
  v.path.forEach((i, j) => {
    const u = pot.node(v.k, v.path.slice(0, j));
    if (M.isAggro(u.acts[i])) did.clear(), (called = 0), (bet = true);
    else if (u.acts[i].t === "c" && bet) called++;
    did.add(u.p);
  });
  const foes = v.in.map((on, q) => (on && q !== v.p ? q : -1)).filter((q) => q >= 0);
  const behind = foes.filter((q) => v.stacks[q] > 0.005 && !did.has(q));
  const mine = v.stacks[v.p];
  // Of those, who has chips beyond the highest bet: the others can call or fold, never raise.
  const able = behind.filter((q) => v.stacks[q] > Math.max(...v.bets) - v.bets[q] + 0.005);
  const pay = Math.min(v.toCall, mine);
  const reach = v.bets[v.p] + pay; // chips above this are not the player's to win
  const win = v.pot - sum(v.bets.map((b) => Math.max(0, b - reach)));
  const rich = foes.filter((q) => v.stacks[q] > 0.005).length + (mine - pay > 0.005 ? 1 : 0);
  const many = v.data.nodes[0].in.filter(Boolean).length;
  // The river of this pot has a wider line of its own; written out here, so that a slip in the app's table is seen.
  const wider = !v.solvedHere && v.from.id === "btn-sb-bb-9s8s6d" && v.board.length === 5 ? 0.06 : 0;
  const table = v.board.length === 3 && many > 2 ? null : DOUBT[v.solvedHere ? "device" : "stored"][v.board.length - 2][Math.min(many, 4)];
  const line = table && Math.max(table, wider); // no flop with several players is graded
  const gain = Math.max(v.gain, line / 2) * v.data.pot;
  return {
    v, x, foes, behind, able, called, pay, win, need: pay > 0 ? pay / (win + pay) : null, over: !behind.length && (v.board.length === 5 || rich < 2),
    many, rough: line === null, limits: x.noise.map((z) => (line === null ? Infinity : Math.max(0.05, 2 * gain + 2 * z))), kind: KIND(C.combo(...d.hero.cards), v.board), does: doing(v), eq: dealt(v, d.hero.cards, rnd),
    rnd, names: (l) => l.map((q) => pot.names[q]).join(", ").replace(/, ([^,]*)$/, " and $1"),
  };
}

const num = (t) => Number(t.replace("\u2212", "-"));
const figs = (t) => [...t.matchAll(/(\d+)%/g)].map((m) => +m[1] / 100);
const WORD = { strong: "hands of two pair or better", top: "good top pairs and overpairs", pair: "smaller pairs and weaker top pairs", draw: "straight and flush draws", air: "hands with nothing" };
const which = (t) => Object.keys(WORD).filter((k) => t.includes(WORD[k]));
const label = (d, i) => { const t = M.actLabel(d.acts[i], { pot: d.pot }); return t[0].toLowerCase() + t.slice(1); };
const ING = { f: "folding", x: "checking", c: "calling", b: "betting", r: "raising" };
/** The dearest action a word stands for. */
const worth = (d, w) => Math.max(...d.acts.map((a, i) => (label(d, i) === w.toLowerCase() || ING[a.t] === w.toLowerCase() ? d.ev[i] : -Infinity)));
const top = (d) => Math.max(...d.ev);
const COUNT = ["", "", "two", "three", "four", "five", "six", "seven", "eight"];
const ROUND = ["flop", "turn", "river"];
/** [kind, pattern, (match, truth, decision, the action explained) -> is it so?] */
const LINES = [
  ["a real gap", /^(.+) is worth (\S+) bb, (.+) (\S+)\. This solution can tell actions apart from about (\S+) bb, so (the gap is real|the gap is very likely real, though not for certain|this is very likely a mistake, though not a certain one|this is probably a mistake; raises are the least certain here)\.$/, (m, t, d, i) =>
    /^this is probably/.test(m[6]) === (d.street === 1 && d.acts[i].t === "r") &&
    near(num(m[2]), top(d), 0.006) && near(worth(d, m[1]), top(d), 1e-9) && m[3] === label(d, i) && near(num(m[4]), t.x.ev[i], 0.006) && near(num(m[5]), t.limits[i], 0.006) && top(d) - t.x.ev[i] > t.limits[i]
    // Only a loss far over the limit is called real: some of those just over it are none by a longer solve.
    && (/^the gap is real/.test(m[6]) ? d.street > 1 && top(d) - t.x.ev[i] > 2 * t.limits[i] : /^the gap/.test(m[6]) === d.street > 1)],
  ["solved again", /^Solved again for longer, this hand came out differently, so (\w+) has no grade\.$/, (m, t, d) => d.acts.some((x, i) => ING[x.t] === m[1] && t.x.wide?.some((j) => d.acts[j].t === x.t) && !M.counts(M.grade(d, i)))],
  ["too close", /^Too close to call: (\w+) is worth (\S+) bb and (\w+) (\S+)\. With (\w+) players on the (\w+), this solution cannot tell (?:differences under (\S+) bb|such choices apart)\.$/, (m, t, d) => {
    const [a, b] = [worth(d, m[1]), worth(d, m[3])];
    if (t.rough || COUNT[t.many] !== m[5] || ROUND[t.v.board.length - 3] !== m[6]) return false;
    return near(num(m[2]), a, 0.006) && near(num(m[4]), b, 0.006) && near(a, top(d), 1e-9) && d.acts.some((x, i) => ING[x.t] === m[3] && t.x.ev[i] === b && a - b <= t.limits[i] + 1e-6 && (m[7] ? near(num(m[7]), t.limits[i], 0.006) : t.limits[i] >= 1e3));
  }],
  ["hardly looked at", /^This solution hardly looked at (\w+), so it cannot be judged\. Its rough estimate is (\S+) bb, against (\S+) for (\w+)\.$/, (m, t, d) =>
    near(num(m[2]), worth(d, m[1]), 0.006) && near(num(m[3]), top(d), 0.006) && near(worth(d, m[4]), top(d), 1e-9) && !t.rough && d.acts.some((x, i) => ING[x.t] === m[1] && !Number.isFinite(t.limits[i]))],
  ["too rough", /^Uncertain: with (\w+) players on the (\w+), our solution is too rough to say which choice is right\. It would (\w+) (\d+)% of the time\.$/, (m, t, d) => {
    const does = sum(d.acts.map((a, i) => (says(a) === (m[3] === "bet" ? "raise" : m[3]) ? t.x.freq[i] : 0)));
    return near(+m[4] / 100, does) && !(m[3] === "bet" && t.pay) && t.rough && COUNT[t.many] === m[1] && ROUND[t.v.board.length - 3] === m[2];
  }],
  ["two values", /^(\w+) is worth (\S+) bb, (\w+) (\S+)\.$/, (m, t, d) => near(num(m[2]), worth(d, m[1]), 0.006) && near(num(m[4]), worth(d, m[3]), 0.006) && near(worth(d, m[1]), top(d), 1e-9) && m[1].toLowerCase() !== m[3]],
  ["equity against all", /^You have (.+)\. Dealt out against (.+?)( together)? it wins about (\d+)% of the time(?:, and the price alone asks for (\d+)%(, which is about the same)?|; an equal share would be (\d+)%)\.$/, ([m0, ...g], t, d) => { const same = g.splice(5, 1)[0]; const m = [m0, ...g]; const exact = d.board.length === 5 && t.foes.length < 3; return (!m[5] || !same === Math.abs(d.multi.hand.eq - t.need) > (exact ? 0.01 : 0.02)) &&
    m[1] === C.read(d.hero.cards, d.board).label && m[2] === t.names(t.foes) && !!m[3] === t.foes.length > 1 && near(+m[4] / 100, t.eq[0], 0.03 + 4 * t.eq[1] + (d.key.includes("~") ? 0.02 : 0))
    && (m[5] ? near(+m[5] / 100, t.need, 0.006) : t.need === null && near(+m[6] / 100, 1 / (t.foes.length + 1), 0.006)); }],
  ["others behind", /^(.+) can still act behind you, so a call does not close the betting\.$/, (m, t) => t.pay > 0 && t.behind.length > 0 && m[1].split(/, | and /).sort().join() === t.behind.map((q) => t.v.from.names[q]).sort().join()],
  ["exact price", /^Your call ends the betting, so you get exactly the price you see\.$/, (m, t) => t.pay > 0 && t.over],
  ["price as a guide", /^Your call closes this street, but more bets can follow on the next one/, (m, t) => t.pay > 0 && !t.behind.length && !t.over && t.v.board.length < 5],
  ["a call against the price", /^So a call (loses|earns) (\S+) bb here, although the hand wins (more|less) often than the price asks\.$/, (m, t, d) => {
    const ev = t.x.ev[d.acts.findIndex((a) => a.t === "c")];
    const up = m[1] === "earns";
    return !t.over && up === (m[3] === "less") && near(num(m[2]), up ? ev : -ev, 0.006) && (up ? t.eq[0] < t.need : t.eq[0] > t.need);
  }],
  ["the range bets", /^(?:A bet goes into (\d+) opponents? here\. )?Your whole range bets (\d+)% of the time(?: here)?\.$/, (m, t) => !t.pay && (!m[1] || +m[1] === t.foes.length) && near(+m[2] / 100, t.does.all.raise, 0.02)],
];
const TIPS = [
  ["rule: the price is the least", /^While others can still bet, the price is only the least a call needs/, (m, t, d) => t.pay > 0 && !t.over && t.eq[0] > t.need && t.x.ev[d.acts.findIndex((a) => a.t === "c")] < 0],
  ["rule: strong hands raise", /^With several players in, strong hands raise more/, (m, t) => t.pay > 0 && t.foes.length > 1 && t.kind === "strong" && t.does.strong.raise > t.does.all.raise + 0.09 && near(figs(m.input)[0], t.does.strong.raise) && near(figs(m.input)[1], t.does.all.raise)],
  ["rule: strong hands call", /^A strong hand does not have to raise/, (m, t) => t.pay > 0 && t.kind === "strong" && near(figs(m.input)[0], t.does.strong.call) && t.does.strong.call > 0.49],
  ["rule: weak hands fold", /^A bet into several players is a warning/, (m, t) => t.pay > 0 && which(m.input)[0] === t.kind && ["pair", "air"].includes(t.kind) && near(figs(m.input)[0], t.does[t.kind].fold) && t.does[t.kind].fold > 0.59],
  ["rule: draws go on", /^Draws can go on where smaller pairs and weaker top pairs cannot/, (m, t) => t.pay > 0 && t.v.board.length < 5 && near(figs(m.input)[0], t.does.draw.fold) && near(figs(m.input)[1], t.does.pair.fold) && t.does.pair.fold > t.does.draw.fold + 0.09],
  ["rule: exact price", /^When your call ends the betting, the price is exact\. Call when you win at least (\d+)%/, (m, t) => t.pay > 0 && t.over && near(+m[1] / 100, t.need, 0.006)],
  ["rule: players behind", /^With players left behind you, a call can still be raised.* count (your outs|the hands you beat)\.$/, (m, t) => t.pay > 0 && t.able.length > 0 && (m[1] === "your outs") === t.v.board.length < 5],
  ["rule: beat them all", /^You have to beat every hand still in/, (m, t) => t.pay > 0 && t.foes.length > 1],
  ["rule: calls before yours", /^Each call before yours .* pay ([\d.]+) bb for a final pot of ([\d.]+) bb\.$/, (m, t) => t.called > 0 && near(+m[1], t.pay, 0.06) && near(+m[2], t.win + t.pay, 0.06)],
  ["rule: strong hands bet", /^Into several players, bet your strong hands first/, (m, t) => !t.pay && ["strong", "top"].includes(t.kind) && which(m.input)[0] === t.kind && near(figs(m.input)[0], t.does[t.kind].raise) && near(figs(m.input)[1], t.does.all.raise) && t.does[t.kind].raise > t.does.all.raise + 0.09],
  ["rule: strong hands check", /^Even good hands often check/, (m, t) => !t.pay && which(m.input)[0] === t.kind && ["strong", "top"].includes(t.kind) && near(figs(m.input)[0], t.does[t.kind].check) && t.does[t.kind].check > 0.49],
  ["rule: bluff with draws", /^When you bet without a made hand, prefer a draw/, (m, t) => !t.pay && t.v.board.length < 5 && near(figs(m.input)[0], t.does.draw.raise) && near(figs(m.input)[1], t.does.air.raise) && t.does.draw.raise > t.does.air.raise + 0.07],
  ["rule: weak hands check", /^Into several players, most weak hands just check/, (m, t) => !t.pay && which(m.input)[0] === t.kind && ["pair", "air"].includes(t.kind) && near(figs(m.input)[0], t.does[t.kind].check) && t.does[t.kind].check > 0.69],
  ["rule: all have to fold", /^A bluff needs everybody to fold\. If each of (\d) opponents folds 60% .* only (\d+)%/, (m, t) => !t.pay && +m[1] === t.foes.length && t.foes.every((q) => t.v.stacks[q] > 0.005) && near(+m[2] / 100, 0.6 ** t.foes.length, 0.006)],
  ["rule: an equal share", /^Compare your hand with an equal share.* Against (\d) opponents that is (\d+)%\.$/, (m, t) => !t.pay && +m[1] === t.foes.length && near(+m[2] / 100, 1 / (t.foes.length + 1), 0.006)],
];
const judge = (text, list, t, d, i) => {
  for (const [kind, re, f] of list) {
    const m = re.exec(text);
    if (m) return { kind, ok: !!f(m, t, d, i) && !(t.rough && /^rule/.test(kind) && /\bHere .* of the time/.test(text)), text };
  }
  return { kind: "unknown", ok: false, text };
};
/** Before all betting is over, a call may lose although its equity is above the price. Is that said, wherever it is so? */
export const priceTrap = (d, t) => {
  const c = d.acts.findIndex((a) => a.t === "c");
  return c >= 0 && t.pay > 0 && !t.over && t.x.eq > t.need + 0.03 && t.x.ev[c] < -t.limits[c];
};
/** Everything said after each answer to a decision: [{kind, ok, text}]. */
export function verdicts(d, t) {
  const out = d.acts.flatMap((_, i) => {
    const w = why(d, i);
    // Read again and again, the words change: every one of them has to hold, not only the first.
    const words = new Map([[w.plain.text, w.plain]]);
    for (let n = 0; n < 5; n++) {
      delete d.told;
      const { plain } = why(d, i);
      words.set(plain.text, plain);
    }
    return [...[...words.values()].flatMap((p) => plainMultiVerdicts(p, d, i, t, t.rnd)), ...w.lines.map((x) => judge(x, LINES, t, d, i)), ...(w.tip && i === 0 ? [judge(w.tip, TIPS, t, d, i)] : [])];
  });
  return out;
}
/** Every rule that could be given for a decision, not only the one that is. */
export async function everyRule(d, t) {
  const { forget } = await load("told.js");
  forget();
  const out = new Map();
  for (let n = 0; n < 12; n++) {
    delete d.told;
    const { tip } = why(d, 0);
    if (!tip || out.has(tip)) break;
    out.set(tip, judge(tip, TIPS, t, d, 0));
  }
  delete d.told;
  return [...out.values()];
}
export const show = (d) => `${d.key} ${C.prettyAll(d.hero.cards)} on ${C.prettyAll(d.board)}, pot ${d.pot}, to call ${d.toCall}, ${d.acts.map((a, i) => `${M.actLabel(a)} ${Math.round(d.freq[i] * 100)}% ${d.ev[i].toFixed(2)}`).join(" | ")}`;

async function* hands(pot, streets, most, rnd) {
  const list = streets.flatMap((s) => s.nodes.map((x) => [s.k, x.s])).filter(([k, p]) => { const v = pot.node(k, p); return v && v.live.length > 2 && v.acts.length > 1 && v.odds > 0.005; });
  for (let n = 0; n < most; n++) {
    const [k, p] = list[Math.floor(rnd() * list.length)];
    const v = pot.node(k, p);
    const l = [...v.hands].filter(([c, x]) => v.reach[v.p][c] > 0.03 && (v.doubt === null || MW.sound(v, x))); // where nothing is graded, words are shown all the same
    if (l.length) { const d = MW.decision(v, [...C.COMBOS[l[Math.floor(rnd() * l.length)][0]]].reverse()); await alone(d); yield d; }
  }
}
/** Decisions of every stored pot with three and more players, then of streets solved here. */
export async function* sample({ per = 20, seed = 1, live = 2, ms, rounds } = {}) {
  const rnd = dice(seed);
  const pots = (await L.multiIndex()).filter((x) => x.live > 2 && !x.marks); // without values: marked.test.mjs
  for await (const e of pots) for await (const d of hands(await L.openPot(e.id), (await L.openPot(e.id)).streets.filter((s) => !s.live), per, rnd)) yield d;
  for (let n = 0; n < live; n++) {
    // Turns and rivers by turns, after the likeliest line of a flop or turn that keeps three players in.
    const cards = n % 2 ? 3 : 4;
    const from = [];
    for (const e of pots) {
      const pot = await L.openPot(e.id);
      for (const s of pot.streets) if (s.cards.length === cards) for (const x of s.nodes) for (const i of x.acts.keys()) {
        const end = x.odds * x.mix[i] > 0.03 && pot.ending(s.k, [...x.s, i]);
        if (end && end.who.length > 2 && end.who.filter((q) => end.stacks[q] > 0.005).length > 2) from.push([pot, s.k, [...x.s, i]]);
      }
    }
    if (!from.length) continue;
    const [pot, k, path] = from[Math.floor(rnd() * from.length)];
    const deck = C.deckWithout(pot.streets[k].cards);
    const at = await S.solveStreet(pot, k, path, deck[Math.floor(rnd() * deck.length)], { ...(ms && { ms }), ...(rounds && { rounds }) });
    if (pot.streets[at].settled) yield* hands(pot, [pot.streets[at]], per, rnd);
    else console.error(`${pot.id}: a street that did not settle in time is not graded, so it is left out`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const [per = 40, seed = 1, live = 4] = process.argv.slice(2).map(Number);
  const rnd = dice(seed + 99);
  const seen = new Map();
  let n = 0;
  let own = 0;
  for await (const d of sample({ per, seed, live })) {
    const t = truth(d, rnd);
    n++, (own += d.key.includes("~"));
    for (const x of [...verdicts(d, t), ...(await everyRule(d, t))]) {
      const e = seen.get(x.kind) || [0, 0];
      e[0]++;
      if (!x.ok && ++e[1] <= 3) console.log(`${x.kind}: ${x.text}\n   ${show(d)}\n   dealt out ${t.eq.map((y) => y.toFixed(3))}, behind ${t.names(t.behind) || "nobody"}`);
      seen.set(x.kind, e);
    }
  }
  console.log(`${n} decisions, ${own} of them on streets solved here`);
  for (const [k, [a, b]] of [...seen].sort((x, y) => y[1][0] - x[1][0])) console.log(`${String(a).padStart(6)}  ${b ? b + " false" : "all hold"}  ${k}`);
  await stop();
}
