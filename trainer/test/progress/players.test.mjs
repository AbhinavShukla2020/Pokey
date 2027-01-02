// Does the app find the real weakness of simulated players, and keep quiet about the ones that are not there?
// The small version of run.mjs: fixed players, spots from pool.jsonl.gz. About a minute.
import "../core/late-on.mjs"; // made-up players with habits on turns and rivers, looked at here with their grades
import test from "node:test";
import assert from "node:assert/strict";
import { stopWorkers } from "../core/shim.mjs";
import { HABITS } from "./players.mjs";
import { follow, poolOf, priced } from "./run.mjs";
import { loadApp } from "./the-app.mjs";
import { compareSets, moods, patterns, traps } from "../../web/js/patterns.js";
import { flatten } from "../../web/js/leaks.js";
import { dealer } from "../../web/js/mix.js";
import { plan as planDay } from "../../web/js/daily.js";
import { gains, nextPlan } from "../../web/js/tutor-plan.js";
import { inOrder, nextCard, putOff } from "../../web/js/review-cards.js";

const pool = await poolOf();
const app = await loadApp();
test.after(stopWorkers);
const some = (name, n, o = {}) => Array.from({ length: n }, (_, i) => follow(name, app, pool, 40 + i * 13, { days: 18, perDay: 45, ...o }));
const last = (r) => r.looks.at(-1);
const share = (l, f) => l.filter(f).length / l.length;

test("every habit that is played here can show in the spots that are dealt", () => {
  // "Folds to small bets" could not: the spots were kept without the price of a call, so its players had no habit, and "0 of 40 are told that it has gone" said nothing about the app.
  for (const [name, x] of Object.entries(HABITS)) {
    const n = pool.all.filter((p) => x.at(p) && x.play(p.x.map(() => 1 / p.x.length), p, 0.5).some((q) => Math.abs(q - 1 / p.x.length) > 0.01)).length;
    // Calling a raise from outside the blinds and the small blind's limp have no grade since 1 January 2027 and are not dealt (poolOf in run.mjs): these two players have nothing to show until they are back.
    if (["cold-calls", "limps"].includes(name)) assert.equal(n, 0, `${name} is dealt again: ask for it like the others`);
    else assert.ok(n >= 25, `${name}: ${n} of ${pool.all.length}`);
  }
});

test("the price of a call is read off the raise, or left unknown", () => {
  const tc = (pot, ...acts) => priced({ a: { s: 1, pot, acts } }).a.tc;
  assert.equal(tc(7.31, "f", "c", "r8.65"), 1.81); // a third of 5.5
  assert.equal(tc(8.25, "f", "c", "r11"), 2.75);
  assert.deepEqual([tc(41.95, "f", "c", "r91.13!"), tc(15.96, "f", "c"), tc(7.31, "f", "c", "r12"), tc(5.5, "x", "b1.81")], [undefined, undefined, undefined, undefined]);
});

test("a real habit is found, named exactly, and becomes the plan", () => {
  // Wide habits show within weeks. Narrow ones are named for only about half the players after 800 answers (run.mjs, 20 players each),
  // because a wrong claim is worse than a late one. Answers a solution cannot tell from right ones do not count (margin in model.js);
  // never bluffing shows all the same, by free choices (LEANS in patterns.js): after 400 answers it was named for 16 of 20 players, after 800 for 19.
  // Here twelve of them play, where it used to be five. "Some sign" (the second number) went from all to 90%: one of the twelve meets only 17 spots
  // in four weeks where a check is wrong and falls for 5, too few to claim anything from, so the app is right to say nothing. The exact name stays at 80%.
  // Since 30 December 2026 fewer checks are wrong (lateLine in model.js): 9 of these twelve are named exactly and 11 show some sign, so the lines are 50% and 80%, by the rule of the next lines.
  // "One bet size" is not asked any more. Since river sizes have no verdict (size-mark.js) a player who always bets the smallest size meets about ten turns in eight weeks where a size can be wrong, and
  // theirs is the wrong one in at most two of them. So the app finds nothing, rightly; the drill "How much to bet" is for that. What was known before that:
  // "One bet size" was asked of five players at 40% and 60%. With 84 players it is named for 51% and shows some sign for 71%, and with EARLY (menu.js) for 46% and 68%:
  // five players miss that by chance alone. So twelve play, and the lines are where such a rate falls under them about once in fifty.
  // "Calls from the blinds" is named for 38 of 40 (39 with the hands before 31 December 2026) and shows some sign for all. All of three was asked, which one in seven sets of hands misses by chance; ten of twelve is missed by one in fifty,
  // and a real fall to 70% passes less often than with three.
  // On 1 January 2027 it looked as if fewer habits were found (calls from the blinds: 13 of 24 fresh players). That was this test: its players still answered 2,724 hands before the flop that
  // have no grade and are not dealt any more. Without them 24 of 24 are named, progress is noticed for 16 of 24 (it was 13) and haste for 22 of 24 (it was 7). No line was lowered.
  for (const [name, clear, seen, n, days] of [["calls from the blinds", 0.8, 1, 12, 18], ["never bluffs", 0.5, 0.8, 12, 28], ["one pair with many in", 0.4, 0.6, 5, 28]]) {
    const l = some(name, n, { days });
    const got = `${name}: ${JSON.stringify(l.map((r) => [last(r).leaks.map((x) => x.title), last(r).signTitles]))}`;
    assert.ok(share(l, (r) => last(r).says.includes(2)) >= clear, got);
    assert.ok(share(l, (r) => [...last(r).says, ...last(r).signs].some((x) => x > 0)) >= seen, got);
  }
});

test("mistakes without a pattern are not called a weakness", () => {
  // About one player in forty is told of one within four weeks (run.mjs). It used to be one in five.
  const l = ["noise, strong", "noise, middling", "noise, weak", "noise, careless"].flatMap((name) => some(name, 4));
  const told = l.filter((r) => r.looks.some((x) => x.leaks.length));
  assert.ok(told.length <= 1, told.map((r) => `${r.name} ${r.seed}: ${r.looks.flatMap((x) => x.leaks.map((k) => k.title))[0]}`).join("; "));
});

test("a usual rate that rests on few answers proves less", () => {
  const fold = { s: 1, k: "btn-bb-Kd8c5h|1", d: "vs-cbet", c: [40, 33], b: [46, 24, 13], p: "BB", acts: ["f", "c", "r12"], f: [2, 95, 3], e: [0, 0.5, 0.4], pot: 10, n: "BB vs BTN, raised pot" };
  const turn = { ...fold, s: 2, d: "turn-defence", b: [46, 24, 13, 2] };
  const run = (n, h, wrong) => Array.from({ length: n }, (_, i) => ({ ...h, a: i % wrong ? 1 : 0, g: i % wrong ? "best" : "mistake", l: i % wrong ? 0 : h.e[1] }));
  // One in five is about where everybody starts, so only the doubt differs.
  const z = (other) => patterns(flatten([{ start: 1, hands: [...run(other, turn, 5), ...run(40, fold, 2)].map((h, i) => ({ ...h, t: i + 1 })) }])).found.find((x) => /^facing-fold/.test(x.id))?.z ?? 0;
  assert.ok(z(200) > z(15) + 0.3, `${z(200)} and ${z(15)}`);
});

test("folding to small bets is named as that, and only where the price is known", () => {
  const at = (o) => ({ s: 1, k: "btn-bb-Kd8c5h|1", d: "vs-cbet", c: [40, 33], b: [46, 24, 13], p: "BB", acts: ["f", "c", "r12"], f: [2, 95, 3], e: [0, 0.4, 0.1], n: "BB vs BTN, raised pot", ...o });
  const small = { pot: 7.3, tc: 1.8 };
  const big = { pot: 10, tc: 4.5 };
  const run = (o, n, wrong) => Array.from({ length: n }, (_, i) => ({ ...at(o), a: i % wrong ? 1 : 0, g: i % wrong ? "best" : "mistake", l: i % wrong ? 0 : 0.4 }));
  const names = (l) => patterns(flatten([{ start: 1, hands: l.map((h, i) => ({ ...h, t: i + 1 })) }])).found.map((x) => x.id);
  assert.equal(names([...run(big, 80, 10), ...run(small, 40, 2)])[0], "facing-fold-small");
  assert.ok(!names([...run(big, 40, 2), ...run(small, 40, 2)]).includes("facing-fold-small"), "folding to every bet is the wider habit");
  assert.ok(!names([...run({ pot: 10 }, 80, 10), ...run({ pot: 7.3 }, 40, 2)]).includes("facing-fold-small"), "older answers do not know the price");
});

test("standing still is not called progress, and real progress is noticed", () => {
  for (const r of [...some("noise, middling", 2), ...some("never changes", 2)]) assert.ok(share(r.looks, (l) => l.dir === "up" || l.dir === "down") < 0.12, `${r.name} ${r.seed}`);
  const l = some("improves after two weeks", 5, { days: 28 }); // four of these five are noticed; the gain is 4 to 7 points
  assert.ok(share(l, (r) => r.looks.some((x) => x.day >= 14 && x.dir === "up")) >= 0.6);
  // Asked every day, a player who stands still may still hear it by chance: 21 of 4,200 days before the limit for few answers was raised.
  const early = l.flatMap((r) => r.looks.filter((x) => x.day < 14));
  assert.ok(share(early, (x) => x.dir === "up") < 0.02);
});

test("a habit that goes is noticed within weeks, one that stays is not praised", () => {
  // Here only that the re-test works at all. The rates, for 40 answers a day over 42 days: of 120 fresh players who stop never bluffing, 86 are told. It was 110 of 120 until
  // answers that lose less than their solution can be off lost their grade (23 December 2026), and about 60% after it: practice then brought 9 to 12 chances a week
  // to show the change, not 22, and many had no re-test in time. Re-tests now come after 10 chances, not 20, and ask for more proof. "17 of 20" stood here; 118 of 190 other players of that same version were told.
  // Told although nothing changed: 4 of 640 with a habit that stays (5 of 640 before) and none of 160 without one. Twenty players are far too few for such rates.
  // Folds to small bets: 32 of 40 fresh players who stop are told, and none of 190 who go on. One bet size: 25 of 80, and none of 200; mostly it is never found, since few bets can show it.
  const told = (l) => l.filter((r) => r.looks.some((x) => x.gains.length)).length;
  // Since 30 December 2026 a seldom check is wrong only from 4% of the pot on turns and 12% on rivers, and few checks cost that much. Of 24 players who stop never bluffing 19 are still
  // named, but 3 are told within 60 days that it has gone; with the old line it was 15 within 40, and hardly anybody after that. More weeks do not help: what was seen before the focus stays little.
  // So nothing is asked of the app here, and it says itself that this one is slow to prove (slowSay in retest.js). 24 who go on never bluffing: none told in 60 days.
  assert.equal(told(some("never bluffs", 3, { days: 30, perDay: 40 })), 0);
  assert.ok(told(some("learns: folds to small bets", 8, { days: 40, perDay: 40 })) >= 5); // 15 of 16 in 40 days, by the lines of today
  assert.equal(told(some("folds to small bets", 3, { days: 30, perDay: 40 })), 0);
});

test("forty answers prove nothing, and the app says so", () => {
  for (const r of [...some("forty answers", 4), ...some("forty answers, no habit", 4)]) {
    assert.equal(last(r).leaks.length, 0);
    assert.equal(last(r).dir, "few");
  }
});

test("haste is told apart from hard spots", () => {
  const l = some("worse when quick", 8, { days: 24 }); // 55 to 70% in run.mjs
  assert.ok(share(l, (r) => last(r).moods.includes("quick")) >= 0.5);
  assert.ok(some("noise, weak", 2).every((r) => r.looks.every((x) => !x.moods.length)));
});

const base = { s: 3, k: "btn-bb-Kd8c5h|0", d: "river-call", c: [40, 33], b: [46, 24, 13, 2, 7], p: "BB", x: [{ t: "f" }, { t: "c" }, { t: "r", to: 9 }], acts: ["f", "c", "r9"], f: [5, 90, 5], e: [0, 2, 0.4], pot: 10, n: "BB vs BTN, raised pot", a: 1, g: "best", kind: "call", lost: 0, l: 0 };
test("traps: the wrong kinds of action, and only those", () => {
  assert.deepEqual(traps(base).map((t) => [t.kind, t.fell]), [["fold", false], ["raise", false]]);
  assert.deepEqual(traps({ ...base, a: 0, kind: "fold", lost: 1 }).filter((t) => t.fell).map((t) => t.kind), ["fold"]);
  assert.deepEqual(traps({ ...base, f: [45, 55, 0], e: [0, 0.01, -3] }).map((t) => t.kind), ["raise"], "a close call is nobody's mistake");
  assert.equal(traps({ ...base, f: [45, 55, 0], e: [0, 0.01, -3] }, true).filter((t) => t.free).length, 2);
  assert.doesNotThrow(() => traps({ ...base, e: null, hd: undefined }));
});
test("a chance counts only where going wrong would have counted", () => {
  // From CO against BB a seldom play on the flop is wrong from 6% of the pot (EARLY in menu.js), on turns and rivers from lateLine() in model.js.
  const at = (o, loss) => traps({ ...base, f: [2, 95, 3], e: [0, loss * 10, loss * 10 - 3], ...o }).some((t) => t.kind === "fold");
  const flop = { s: 1, b: [46, 24, 13] };
  assert.deepEqual([0.04, 0.07].map((x) => at({ ...flop, k: "co-bb-Kd8c5h|0" }, x)), [false, true]);
  assert.deepEqual([0.04, 0.07].map((x) => at({ ...flop, k: "btn-bb-Kd8c5h|0" }, x)), [true, true]);
  assert.deepEqual([0.03, 0.15].map((x) => at({}, x)), [false, true], "also in answers from before that line");
});
test("an equal record compares as equal", () => {
  const l = Array.from({ length: 60 }, (_, i) => (i % 3 ? base : { ...base, a: 0, kind: "fold", lost: 1 }));
  const c = compareSets(l, l);
  assert.equal(c.z, 0);
  assert.equal(Math.round(c.now), Math.round(c.before));
  assert.deepEqual(moods(l.map((h, i) => ({ ...h, t: i, ms: i % 2 ? 3000 : 20000 }))), []);
});

const missed = (o) => ({ ...base, a: 0, g: "mistake", l: 1, ...o });
test("a missed idea comes back later each time, and starts over when it is missed again", () => {
  const day = 864e5;
  let { card: c, say } = nextCard(null, missed(), 25, 0);
  assert.equal(say, "missed");
  const gaps = [];
  for (let i = 0; i < 4; i++) {
    const at = c.due;
    c = nextCard(c, base, 100, at).card;
    gaps.push(Math.round((c.due - at) / day));
  }
  assert.deepEqual(gaps, [3, 7, 16, 35]);
  assert.equal(nextCard(c, missed(), 25, c.due).card.box, 0);
  assert.equal(nextCard(c, base, 100, c.due).say, "learned");
  assert.equal(nextCard(undefined, base, 100, 0).card, undefined);
});
test("ideas that belong to a weakness come back first, then costly ones", () => {
  const cards = [{ id: "small", due: 0, attempt: missed({ g: "inaccuracy", l: 0.1, a: 2 }) }, { id: "dear", due: 5, attempt: missed({ g: "blunder", l: 6, a: 2 }) }, { id: "habit", due: 9, attempt: missed() }];
  assert.deepEqual(inOrder(cards, 10).map((c) => c.id), ["dear", "habit", "small"]);
  assert.deepEqual(inOrder(cards, 10, { leaks: [{ id: "facing-fold-river" }], signs: [] }).map((c) => c.id), ["habit", "dear", "small"]);
});

const shares = (pr, n = 600) => {
  const { DRILLS } = app();
  const x = dealer();
  const [pre, post] = [DRILLS.filter((d) => !d.street), DRILLS.filter((d) => d.street)];
  const l = Array.from({ length: n }, () => {
    const d = x.wantsPost(pr) ? x.after(pr, post) : x.before(pr, pre);
    x.note(d);
    return d;
  });
  const after = l.filter((d) => d.street);
  return { post: after.length / n, of: (f) => after.filter(f).length / after.length };
};
test("Endless: rivers and pots with several players have their share, and a sign gets more of its own spots", () => {
  const pr = { ...app().profile([], null), online: false };
  const all = shares(pr);
  assert.ok(all.post > 0.54 && all.post < 0.7, String(all.post));
  assert.ok(all.of((d) => d.street === 3) >= 0.15 && all.of((d) => d.multi) >= 0.15);
  // A floor of 22% since January 1, 2027, which fills up what is missing (CONTRACT.md): 21.6% of 20,000. It was asked for at 30% before, and came to 31%.
  const faced = shares(pr, 4000).of((d) => d.id === "river-call");
  assert.ok(faced >= 0.19 && faced < 0.25 && all.of((d) => d.id === "mw-bet") >= 0.07, `bets on the river, and nobody has bet yet with several in: ${faced}`);
  // "Betting into a crowd" counted as a flop until those were not graded any more. It has the same share, on turns and rivers. The flops of
  // pots with two players have a fifth, as they had before (20.2% of 20,000 dealt, both times).
  const two = shares(pr, 4000).of((d) => d.street === 1 && !d.multi);
  assert.ok(two > 0.17 && all.of((d) => d.street === 2) > 0.06, `flops and turns keep their place: ${two}`);
  assert.equal(all.of((d) => d.street === 1 && d.multi && !d.marked), 0, "none with several players");
  assert.ok(all.of((d) => d.marked) < 0.03, "with every kind of spot, now and then one where only big mistakes are marked");
  const river = shares({ ...pr, wanted: [["river-call"]] });
  const pulled = shares({ ...pr, wanted: [["river-call"]] }, 4000).of((d) => d.id === "river-call");
  assert.ok(pulled >= 0.28 && pulled > 1.25 * faced, `a sign there brings more of them: ${faced} -> ${pulled}`);
  assert.ok(river.of((d) => d.street === 1) > 0.12, "and the rest does not disappear");
});
test("every day has a river, and what an early sign points to", () => {
  const A = app();
  const pr = { ...A.profile([], null), online: false };
  const ids = (p) => planDay(p, [], A.DRILLS, []).todo.map((x) => x.id);
  assert.ok(ids(pr).some((id) => /^river/.test(id)));
  assert.ok(ids({ ...pr, focus: "open", wanted: [["turn-defence"]] }).filter((id) => id === "turn-defence").length >= 2);
  const three = { ...pr, focus: "open", wanted: [["turn-defence"], ["mw-face"], ["3bet-pots"]] };
  assert.ok(ids(three).includes("3bet-pots"), "a sign in 3-bet pots is not lost behind two others");
  assert.ok(shares(three).of((d) => d.id === "3bet-pots") >= 0.1);
  const leak = (id, drill, street) => ({ id, sure: "early", drill, drills: [drill], focus: { street } });
  assert.deepEqual(A.profile([], { leaks: [leak("a", "river-call", 3), leak("b", "mw-face", 1)], signs: [leak("area-3bet", "3bet-pots", "any")] }).wanted.map((l) => l[0]), ["river-call", "mw-face", "3bet-pots"]);
});

test("a focus that has become rarer is said so, one that has not is not", () => {
  const fold = { ...base, a: 0, g: "blunder", l: 2 };
  const old = Array.from({ length: 60 }, (_, i) => ({ ...(i % 2 ? base : fold), t: 1000 + i }));
  const since = (bad) => Array.from({ length: 40 }, (_, i) => ({ ...(i % 10 < bad ? fold : base), t: 5000 + i }));
  const analysis = { leaks: [{ id: "facing-fold-river", title: "Folding too much to bets on the river", detail: "", topic: "river-call", drill: "river-call", focus: {} }], signs: [], hands: 60 };
  const plan = nextPlan(null, { analysis, sessions: [{ start: 1, hands: old }], now: 2000 });
  const told = (bad) => gains(plan, { analysis, sessions: [{ start: 1, hands: [...old, ...since(bad)] }] });
  assert.match(told(1)[0].text, /30 times in 60 chances, lately 4 in 40/);
  assert.equal(told(5).length, 0);
  assert.equal(gains(plan, { sessions: [{ start: 1, hands: old }] }).length, 0);
  // Plans stored before this was kept, and nonsense, do no harm.
  assert.equal(gains({ ...plan, focuses: undefined }, { analysis, sessions: [{ start: 1, hands: [...old, ...since(1)] }] }).length, 1);
  assert.equal(gains({ ...plan, focuses: [null, { id: 3 }] }, { sessions: [] }).length, 0);
  const next = nextPlan(plan, { analysis: { leaks: [], signs: [], hands: 100 }, sessions: [], now: 9e8 });
  assert.equal(next.focuses.length, 1, "it is remembered when the plan moves on");
});

test("a due idea answered without a grade comes back later, neither better nor worse known", () => {
  const DAY = 864e5;
  const was = { attempt: { k: "x" }, box: 0, due: 5, seen: 2 };
  const c = putOff(was, 10);
  assert.deepEqual({ ...c, due: 0 }, { ...was, due: 0 });
  assert.ok(c.due > 10 + 2 * DAY && c.due <= 10 + 3 * DAY, "not every day");
  assert.ok(putOff({ ...was, box: 4 }, 10).due <= 10 + 35 * DAY);
  assert.equal(putOff({ ...was, due: 11 }, 10), undefined, "one looked at early keeps its day");
  assert.equal(putOff(undefined, 10), undefined);
});
