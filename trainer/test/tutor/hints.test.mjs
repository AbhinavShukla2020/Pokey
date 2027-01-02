// The hint before an answer (web/js/hints.js) asks and never tells: every fact in it is checked against the table, no percentages, no word on
// what to do, and the very same words when the solver's answer is another one, so nothing about the answer can be read from it.
import "../core/late-on.mjs"; // its subject is every kind of reason, also where no grade is given now
import test, { after } from "node:test";
import assert from "node:assert/strict";
import "./library.mjs";
import { cards as C, drills, load, model as M, stop } from "./app.mjs";
import { BANNED, sentences } from "./plain-claims.mjs";
import { misnamed, oftenIs, quizFault } from "./post-claims.mjs";
import { sample } from "./multi-claims.mjs";
const { hint, quiz } = await load("why.js");
const { forget } = await load("told.js");
after(stop);

const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven"];
const log = (d) => d.view?.log || [];
const ups = (d) => log(d).filter((l) => M.isAggro(l.a));
const me = (d) => d.hero.seat;
const inn = (d) => d.seats.map((_, i) => i).filter((i) => i !== me(d) && !d.seats[i].folded);
const seatOf = (d, n) => d.seats.findIndex((s) => s.name === n);
const quiet = (d) => inn(d).filter((i) => !log(d).some((l) => l.seat === i));
/** Who still acts behind in a pot of three or more, from the actions of this street. */
const behind = (d) => {
  const v = d.multi.node;
  const done = new Set();
  v.path.forEach((i, j) => { const u = v.from.node(v.k, v.path.slice(0, j)); if (M.isAggro(u.acts[i])) done.clear(); done.add(u.p); });
  return v.live.filter((q) => q !== v.p && !done.has(q) && v.stacks[q] > 0.005).map((q) => v.from.names[q]);
};
const split = (t) => t.split(/, | and /).sort().join();
const over = (d) => (d.multi ? !behind(d).length : d.street > 0 || !quiet(d).length) && (d.street === 3 || d.seats.filter((s, i) => !s.folded && (i === me(d) ? s.stack - d.toCall : s.stack) > 0.005).length < 2);
/** The facts a hint may hold. */
const FACTS = [
  [/^The board is .*, and you have (.*)\.$/, (m, d) => !misnamed(m[1], d.hero.cards, d.board)],
  [/^You have (.*) against (\w+) opponents?\.$/, (m, d) => !misnamed(m[1], d.hero.cards, d.board) && NUM.indexOf(m[2]) === d.multi.node.live.length - 1],
  [/^It costs ([\d.]+) bb to win ([\d.]+) bb\.$/, (m, d) => Math.abs(m[1] - Math.min(d.toCall, d.seats[me(d)].stack)) < 0.06 && Math.abs(m[2] - M.price(d).win) < 0.06],
  [/^(.*) can still act behind you\.$/, (m, d) => split(m[1]) === split(behind(d).join(" and "))],
  [/^Somebody bets into (several players|you)\.$/, (m, d) => d.toCall > 0 && (m[1] === "you") === (d.multi.node.live.length === 2)],
  [/^You have to beat every one of them\.$/, (m, d) => d.toCall > 0 && d.multi.node.live.length > 2],
  [/^For a bluff to work, (both|all (\w+)) of them would have to give up\.$|^For a bluff to work, that player would have to give up\.$/, (m, d) => {
    const v = d.multi.node;
    const others = v.live.filter((q) => q !== v.p);
    return others.every((q) => v.stacks[q] > 0.005) && others.length === (m[2] ? NUM.indexOf(m[2]) : m[1] ? 2 : 1);
  }],
  [/^Somebody is all-in already and cannot fold\.$/, (m, d) => d.multi.node.live.some((q) => q !== d.multi.node.p && d.multi.node.stacks[q] <= 0.005)],
  [/^No more betting can follow\.$/, (m, d) => over(d)],
  [/^(\w+) players still have to act behind you\.$/, (m, d) => NUM.indexOf(m[1].toLowerCase()) === quiet(d).length],
  [/^Only (\S+) is left\.$/, (m, d) => quiet(d).length === 1 && d.seats[quiet(d)[0]].name === m[1] && !log(d).some((l) => l.a.t !== "f")],
  [/^(\S+) only limped\.$/, (m, d) => !ups(d).length && log(d).some((l) => l.a.t === "c" && l.seat === seatOf(d, m[1]))],
  [/^(\S+) raised after there was a raise already\.$/, (m, d) => ups(d).length > 1 && ups(d).filter((l) => l.seat !== me(d)).at(-1).seat === seatOf(d, m[1])],
  [/^(\S+) raised with (?:(\w+) players? still to act|nobody left behind)\.$/, (m, d) => {
    const i = log(d).findIndex((l) => M.isAggro(l.a));
    const had = new Set(log(d).slice(0, i + 1).map((l) => l.seat));
    return ups(d).length === 1 && log(d)[i].seat === seatOf(d, m[1]) && d.seats.filter((_, s) => !had.has(s)).length === (m[2] ? NUM.indexOf(m[2]) : 0);
  }],
  [/^After the flop you act (before|after) (\S+)\.$/, (m, d) => (m[1] === "before") === me(d) < seatOf(d, m[2])],
];
/** What a question takes for granted. */
const ASKED = [
  [/\b(\S+) (bet|raise)s? (?:like this|here|worse)|\b(\S+) bets again/, (m, d) => d.toCall > 0],
  [/missed draws/, (m, d) => d.street === 3],
  [/makes? your draw|your draw comes|to your draw|is your draw|next card|next street|has to come|free card/, (m, d) => d.street < 3],
  [/your draw/, (m, d) => C.read(d.hero.cards, d.board).draws.some((x) => x.k !== "backdoor")],
  [/a free card/, (m, d) => !inn(d).some((i) => i > me(d))],
  [/against a raise/, (m, d) => d.acts.some(M.isAggro)],
  [/[Ww]ould both of them/, (m, d) => d.multi.node.live.length === 3],
  [/a random hand/, (m, d) => log(d).every((l) => l.a.t === "f")],
];
const TELLS = /\b(solver|should|best|correct|wrong|good (?:fold|call|bet)|mistake|you (?:must|fold|call|raise|bet|check)\b)|\b(?:folding|calling|raising|betting|checking) (?:is|here)/i;

function faults(d) {
  forget();
  const out = [];
  const seen = new Set();
  for (let n = 0; n < 4; n++) {
    delete d.told;
    const text = hint(d);
    if (seen.has(text)) continue;
    seen.add(text);
    const why = (w) => out.push(`${w}: ${text}\n   ${d.key} ${C.prettyAll(d.hero.cards)}`);
    if (!text.endsWith("?")) why("no question");
    if (BANNED.test(text)) why("a figure or word that does not belong");
    // Asking which hands the player would raise in the other seat is about that seat, not about this decision.
    if (TELLS.test(text.replace(/Which hands would you raise there/, ""))) why("tells what to do");
    if (text.length > 330) why("too long");
    for (const s of sentences(text)) {
      if (s.endsWith("?")) { for (const [re, f] of ASKED) { const m = re.exec(s); if (m && !f(m, d)) why(`takes something for granted (${re})`); } continue; }
      const hit = FACTS.find(([re]) => re.test(s));
      if (!hit) why(`unknown "${s}"`);
      else if (!hit[1](hit[0].exec(s), d)) why(`false "${s}"`);
    }
    // Another answer, other values: the same question.
    const told = d.told;
    const back = (a) => [...a].reverse();
    const other = { ...d, freq: back(d.freq), ev: d.ev && back(d.ev).map((e) => 3 - e), eq: null, meet: null, limits: undefined, exploit: 0.5, told };
    if (hint(other) !== text) why("changes with the answer");
  }
  return out;
}

test("with two players, before and after the flop, a hint asks, holds what is so and gives nothing away", async () => {
  const bad = new Set();
  let n = 0;
  for (const x of drills.DRILLS.filter((y) => !y.multi && y.available !== false && y.id !== "full-hand")) for (let k = 0; k < (Number(process.env.PER) || 4); k++) {
    const d = await x.make({ level: 1 + (k % 3) }).catch(() => null);
    if (d) n++, faults(d).forEach((y) => bad.add(y));
  }
  assert.deepEqual([...bad], []);
  assert.ok(n > 40, `${n} hints`);
});

test("with three and more players too", async () => {
  const bad = new Set();
  let n = 0;
  for await (const d of sample({ per: 40, seed: 9, live: 0 })) n++, faults(d).forEach((y) => bad.add(y));
  assert.deepEqual([...bad], []);
  assert.ok(n > 200, `${n} hints`);
});

test("the question before the flop has one right answer, in words, and what stands under it is so", async () => {
  const HANDS = { "one hand in twenty": 1 / 20, "one hand in seven": 1 / 7, "one hand in four": 1 / 4, "two hands in five": 2 / 5, "three hands in five": 3 / 5, "four hands in five": 4 / 5 };
  const bad = [];
  const kinds = {};
  for (const id of ["bb-defend"]) for (let k = 0; k < 60; k++) { // the only drill that is open with a raise before the flop
    const d = await drills.DRILLS.find((x) => x.id === id).make({ level: 1 + (k % 3) });
    const q = quiz(d);
    if (!q) continue;
    const no = (w) => bad.push(`${w}: ${q.q} ${q.options.join(" | ")} -> ${q.options[q.right]}. ${q.after}  ${d.key}`);
    if (q.options.length !== 3 || new Set(q.options).size !== 3) no("options");
    if (/%/.test([...q.options, q.after].join())) no("a percentage");
    if (/^It costs/.test(q.q)) {
      kinds.price = 1;
      if (quizFault(d, q)) no(quizFault(d, q));
      const { need, win } = M.price(d);
      const m = /^You put in ([\d.]+) bb to win ([\d.]+) bb, so you need to win (.*?)(, before any later betting)?\./.exec(q.after);
      if (!m || !oftenIs(m[3], need) || Math.abs(m[1] - d.toCall) > 0.06 || Math.abs(m[2] - win) > 0.06) no("after");
      continue;
    }
    kinds.count = 1;
    const m = /^(\S+) plays (about|a little more than|a little less than|more than|less than) (.*) this way\.$/.exec(q.after);
    const seat = m && d.view.seats[seatOf(d, m[1])];
    if (!seat || !HANDS[m[3]]) { no("unknown"); continue; }
    const x = [...seat.reach].reduce((s, w, c) => s + w * C.classSize(c), 0) / 1326;
    const y = x / HANDS[m[3]];
    if (!{ about: Math.abs(y - 1) < 0.09, "a little more than": y > 1 && y < 1.21, "a little less than": y < 1 && y > 0.79, "more than": y > 1.19, "less than": y < 0.81 }[m[2]]) no("count");
    const off = q.options.map((o) => Math.abs(HANDS[o[0].toLowerCase() + o.slice(1)] - x));
    if (off.indexOf(Math.min(...off)) !== q.right) no("wrong answer");
  }
  assert.deepEqual(bad, []);
  assert.deepEqual(Object.keys(kinds).sort(), ["count", "price"]);
});

test("the parts of the app load in any order: whichever of these comes first, nothing is used before it is there", async () => {
  const { execFileSync } = await import("node:child_process");
  for (const f of ["multiway.js", "plain-multi.js", "hints.js", "hints-multi.js", "why.js", "drills.js", "tutor-spotcard.js"]) {
    const url = new URL(`../../web/js/${f}`, import.meta.url).href;
    const out = execFileSync(process.execPath, ["-e", `import(${JSON.stringify(url)}).then(() => { console.log("ok"); process.exit(0); }, (e) => { console.log(e.message); process.exit(0); })`]).toString();
    assert.doesNotMatch(out, /before initialization/, f);
  }
});
