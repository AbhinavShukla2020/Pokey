// node --test trainer/test/home/hand-filter.test.mjs   Finding hands again: what fits, in which order, in which words, and that old hands still fit.
import test from "node:test";
import assert from "node:assert/strict";
import "../core/shim.mjs";
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const store = await load("store.js");
store.status.state = "local";
const F = await load("hand-filter.js");
const T = await load("hand-tags.js");
const { blank, toHistory } = await load("hand.js");
const { parse, classFrom } = await load("cards.js");
const { flatten } = await load("leaks.js");
const { GRADES } = await load("model.js");
const { many } = await import("./many-hands.mjs");

const NOW = new Date(2026, 11, 26, 20).getTime();
const DAY = 864e5;
const hand = (id, o, when = NOW - DAY) => toHistory(blank({ n: 8, hero: 1, cards: parse("KhQd"), board: parse("Kc8d5s"), acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b5", "f"], live: true, sb: 1, bb: 2, cur: "$", ...o }), { id, when });
const d = (street, grade, loss = null, at = street * 4 + 7) => ({ at, street, grade, loss });
const entry = (x, list, tags) => ({ ...F.entryOf(x, tags), list });
const keys = (found) => found.map((r) => r.e.x.id);

test("the seat, the pot and what the player did are read off the hand", () => {
  const e = F.entryOf(hand("a", {}));
  assert.deepEqual([e.seat, e.pot, e.did, e.saw, e.reached, e.table, e.from], ["BB", "raised", ["call"], 2, 1, "7-8", "entered"]);
  assert.deepEqual(e.flop, ["rainbow", "unpaired", "K"]);
  assert.ok(Math.abs(e.size - 10.5) < 0.01, `5 + 5 + the small blind, and the bet nobody called goes back: ${e.size}`);
  const limped = F.entryOf(hand("b", { hero: 1, acts: ["f", "c", "f", "c", "f", "f", "c", "x"], board: parse("9h9d8d") }));
  assert.deepEqual([limped.pot, limped.did, limped.saw, limped.flop], ["limped", ["check"], 4, ["two", "paired", "low"]]);
  const three = F.entryOf(hand("c", { hero: 7, acts: ["f", "f", "f", "f", "f", "r5", "r18", "f", "c"], board: [], cards: parse("AsKs") }));
  assert.deepEqual([three.pot, three.seat], ["3bet", "BTN"]);
  const walk = F.entryOf(hand("d", { acts: ["f", "f", "f", "f", "f", "f", "f"], board: [] }));
  assert.deepEqual([walk.pot, walk.did, walk.saw, walk.reached], [null, [], 0, 0]);
  const folded = F.entryOf(hand("e", { hero: 2 }));
  assert.deepEqual([folded.did, folded.reached, folded.saw], [["fold"], 0, 2]);
});

test("big blind calls, single raised, wrong on the flop, costliest first", () => {
  const own = [
    entry(hand("cheap", {}), [d(0, "best"), d(1, "mistake", 0.6)]),
    entry(hand("dear", {}), [d(0, "best"), d(1, "blunder", 2.5)]),
    entry(hand("turn", {}), [d(0, "best"), d(1, "good", 0), d(2, "blunder", 9)]),
    entry(hand("button", { hero: 6 }), [d(1, "blunder", 4)]),
    entry(hand("unpriced", {}), [d(1, "blunder")]),
    entry(hand("right", {}), [d(0, "best"), d(1, "best", 0)]),
  ];
  const f = { seat: ["BB"], did: ["call"], pot: ["raised"], grade: F.WRONG, wrong: [1] };
  const found = F.find(own, f, "cost", NOW);
  assert.deepEqual(keys(found), ["dear", "cheap", "unpriced"]);
  assert.deepEqual(found.map((r) => r.hit.street), [1, 1, 1]);
  assert.equal(F.said(f).map((x) => x.text).join(", "), "Big blind, You called a raise, Single raised pot, Any mistake, Wrong on the flop");
  // A street and a grade have to meet in one decision: a mistake on the flop and a blunder on the turn is no blunder on the flop.
  const both = [entry(hand("x", {}), [d(1, "mistake", 1), d(2, "blunder", 5)])];
  assert.equal(F.find(both, { grade: ["blunder"], wrong: [1] }, "new", NOW).length, 0);
  assert.equal(F.find(both, { grade: ["blunder"], wrong: [2] }, "new", NOW).length, 1);
  assert.equal(F.find(both, { grade: ["mistake"] }, "new", NOW)[0].hit.street, 1, "shown with the decision it was found for");
});

test("close, uncertain and ungraded decisions are never mistakes", () => {
  const own = [
    entry(hand("close", {}), [{ ...d(0, "unsure"), tied: true }]), entry(hand("doubt", {}), [d(1, "unsure", 3)]), entry(hand("none", {}), []),
    entry(hand("fine", {}), [d(0, "best"), d(1, "unsure", 3)]), entry(hand("later", {}), null),
  ];
  for (const f of [{ grade: F.WRONG }, { wrong: [0, 1, 2, 3] }, { grade: ["inaccuracy"] }, { grade: F.WRONG, wrong: [1] }]) assert.deepEqual(keys(F.find(own, f, "cost", NOW)), [], JSON.stringify(f));
  assert.deepEqual(keys(F.find(own, { grade: ["close"] }, "new", NOW)), ["close", "doubt"]);
  assert.deepEqual(keys(F.find(own, { grade: ["none"] }, "new", NOW)), ["none"], "a hand still being compared is not called ungraded");
  assert.deepEqual(keys(F.find(own, { grade: ["right"] }, "new", NOW)), ["fine"]);
  assert.deepEqual(F.WRONG.map((g) => GRADES[g].score < 100), [true, true, true]);
  assert.deepEqual(Object.keys(GRADES).filter((g) => GRADES[g].score < 100).sort(), [...F.WRONG].sort(), "a new grade has to be sorted in here");
  const order = F.find(own, {}, "cost", NOW);
  assert.equal(order.length, 5);
  assert.ok(order.every((r) => !F.WRONG.includes(r.hit?.grade)));
});

test("starting hands as people write them", () => {
  const set = (...l) => l.map(classFrom).sort((a, b) => a - b);
  const got = (t) => { const s = F.handsIn(t); return s && [...s].sort((a, b) => a - b); };
  assert.deepEqual(got("AK"), set("AKs", "AKo"));
  assert.deepEqual(got("aks, 77"), set("AKs", "77"));
  assert.deepEqual(got("10 10"), null);
  assert.deepEqual(got("1010"), set("TT"));
  assert.deepEqual(got("A10 suited"), set("ATs"));
  assert.deepEqual(got("QQ+"), set("QQ", "KK", "AA"));
  assert.deepEqual(got("ATs+"), set("ATs", "AJs", "AQs", "AKs"));
  assert.deepEqual(got("A5s-A2s"), set("A5s", "A4s", "A3s", "A2s"));
  assert.deepEqual(got("66-88"), set("66", "77", "88"));
  assert.deepEqual(got("76s-98s"), set("76s", "87s", "98s"));
  for (const bad of ["", "A", "hello", "AKx", "77s", "AK-", "A5s-A2o", "A5s-K2s"]) assert.equal(F.handsIn(bad), null, bad);
  assert.deepEqual(keys(F.find([F.entryOf(hand("kq", {})), F.entryOf(hand("aa", { cards: parse("AhAd") }))], { hands: "AA, AK" }, "new", NOW)), ["aa"]);
});

test("flops, dates, tags and where a hand is from", () => {
  const own = [
    F.entryOf(hand("today", {}, NOW - 1000), ["Tough spot"]), F.entryOf(hand("old", { board: parse("9h8h7h") }, NOW - 40 * DAY)), F.entryOf(hand("undated", { board: parse("AhAd5h") }, null), ["tilted"]),
    F.entryOf({ ...hand("site", {}), site: "PokerStars" }),
  ];
  const ids = (f, sort) => keys(F.find(own, f, sort, NOW));
  assert.deepEqual(ids({ flop: ["one", "linked"] }), ["old"]);
  assert.deepEqual(ids({ flop: ["one", "paired"] }), [], "suits and pairs are two questions");
  assert.deepEqual(ids({ flop: ["one", "two"] }).sort(), ["old", "undated"], "two kinds of suits are one");
  assert.deepEqual(ids({ days: 7 }), ["today", "site"]);
  assert.deepEqual(ids({ after: "2026-12-26" }), ["today"], "the day itself counts");
  assert.deepEqual(ids({ before: "2026-11-30" }), ["old"], "a hand without a date is in no span of time");
  assert.deepEqual(ids({ tags: ["TILTED", "Tough spot"] }), ["today", "undated"]);
  assert.deepEqual(ids({ from: ["uploaded"] }), ["site"]);
  assert.deepEqual(ids({}, "old"), ["old", "site", "today", "undated"]);
  let f = { seat: ["BB", "SB"], hands: "KQ", days: 30, tags: ["a"] };
  while (F.said(f).length) f = F.without(f, F.said(f)[0]);
  assert.ok(F.isEmpty(f) && !Object.keys(f).length);
  assert.deepEqual(F.flip(F.flip({}, "wrong", 0), "wrong", 0), {});
});

test("hands from the first versions open and fit, and are left as they were", () => {
  const { live, notes, posts, shown, ...old } = hand("9", {});
  const bare = { ...old, site: "PokerStars", when: undefined, net: undefined };
  const was = JSON.stringify(bare);
  const e = F.entryOf(bare);
  assert.deepEqual([e.key, e.seat, e.pot, e.when, e.net, e.from], ["PokerStars9", "BB", "raised", 0, null, "uploaded"]);
  for (const [sort] of F.SORTS) assert.equal(F.find([e], {}, sort, NOW).length, 1);
  assert.equal(JSON.stringify(bare), was);
  assert.doesNotThrow(() => F.find([F.entryOf({ site: "?", id: 1, n: 6, hero: 0 })], { seat: ["SB"], flop: ["A"] }, "pot", NOW));
});

test("answers from practice only when asked for", () => {
  const a = (o) => ({ t: NOW - 5000, k: "x|1", s: 1, c: parse("KhQd"), b: parse("Kc8d5s"), p: "BB", a: 0, acts: ["f", "c", "r12"], f: [3, 90, 7], e: [0, 2, 1], g: "blunder", l: 2, pot: 9, n: "BB vs CO, raised pot", d: "vs-cbet", off: 0.001, ...o });
  const l = flatten([{ start: 1, drill: "x", hands: [a({}), a({ g: "unsure", t: NOW - 4000 }), a({ s: 0, k: "pf|f f r2.5 f f", b: [], acts: ["f", "c", "r11"], a: 1, g: "best", d: "bb-defend", l: null, n: "BB facing a raise from CO", t: NOW - 3000 })] }], { all: true });
  const es = l.map((m) => F.practisedOf(m));
  assert.equal(F.find(es, {}, "new", NOW).length, 0);
  assert.equal(F.find(es, { from: ["practised"] }, "new", NOW).length, 3);
  assert.equal(F.find(es, { from: ["practised"], grade: F.WRONG }, "new", NOW).length, 1);
  assert.deepEqual(F.find(es, { from: ["practised"], did: ["call"], pot: ["raised"], seat: ["BB"] }, "new", NOW).map((r) => r.e.m.d), ["bb-defend"]);
  assert.equal(F.find(es, { from: ["practised"], pot: ["raised"], saw: [2], wrong: [1] }, "cost", NOW).length, 1);
});

test("drills of like spots", () => {
  const at = (x, i) => F.drillsOf(F.entryOf(x), { at: i });
  const x = hand("a", { board: parse("Kc8d5s2h"), acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b5", "c", "x", "b14", "f"] });
  assert.deepEqual([at(x, 7), at(x, 8), at(x, 10), at(x, 13)], [["bb-defend"], [], ["vs-cbet"], ["turn-defence"]]);
  const y = { ...x, hero: 6 };
  assert.deepEqual([at(y, 4), at(y, 9), at(y, 12)], [["open"], ["cbet-ip"], ["turn-barrel"]]);
  assert.equal(F.drillsFor([{ e: F.entryOf(x), hit: { at: 10 } }, { e: F.entryOf(x), hit: { at: 10 } }, { e: F.entryOf(x), hit: { at: 13 } }])[0], "vs-cbet");
});

test("tags: a document each, tidy, and gone with the last one", () => {
  const x = hand("t.1", {});
  const key = x.site + x.id;
  store.put("meta", "hh-old", { kind: "hands", created: 1, hands: [x] });
  const was = JSON.stringify(store.get("meta", "hh-old"));
  assert.deepEqual(T.tagsOf(key), []);
  assert.deepEqual(T.setTags(key, ["  Tough   spot ", "tough spot", "", null, "<b>x</b>", "y".repeat(90)]), ["Tough spot", "<b>x</b>", "y".repeat(24)]);
  const doc = store.all("meta").find((q) => q.kind === "tags");
  assert.match(doc.id, /^ht-[\w-]+$/);
  assert.equal(doc.of, key);
  assert.equal(JSON.stringify(store.get("meta", "hh-old")), was, "the hand itself is not touched");
  store.put("meta", doc.id, { ...store.get("meta", doc.id), later: 1 });
  T.setTags(key, ["Bluff"]);
  assert.equal(store.get("meta", doc.id).later, 1, "a field of a newer version stays");
  T.setTags("other", ["bluff", "Mine"]);
  assert.deepEqual(T.usedTags(), ["Bluff", "Mine"]);
  assert.equal(T.setTags("many", Array.from({ length: 20 }, (_, i) => "t" + i)).length, F.TAGS_MOST);
  store.put("meta", "ht-bad", { kind: "tags", of: "bad", tags: "nonsense" });
  assert.ok(!T.allTags().has("bad"));
  T.setTags(key, []);
  assert.equal(store.get("meta", doc.id), undefined);
});

test("5,000 hands are searched at once (measured: many-hands.cjs)", () => {
  const all = many(5000, { now: NOW });
  const t = performance.now();
  const es = all.map((x, i) => entry(x, [d(0, "best"), d(1, ["best", "mistake", "unsure"][i % 3], i % 7)]));
  const made = performance.now() - t;
  const t2 = performance.now();
  const found = F.find(es, { seat: ["BB"], did: ["call"], pot: ["raised"], wrong: [1] }, "cost", NOW);
  const took = performance.now() - t2;
  assert.ok(found.length > 10);
  assert.ok(found.every((r, i) => !i || found[i - 1].hit.loss >= r.hit.loss));
  assert.ok(made < 6000 && took < 1500, `${made} ${took}`);
});

test("a right bet whose size nobody can judge is found as a right play", () => {
  const open = { ...d(2, "unsure"), anySize: true };
  const own = [entry(hand("open", {}), [open]), entry(hand("near", {}), [{ ...d(1, "unsure"), tied: true }]), entry(hand("both", {}), [open, d(3, "mistake", 1)])];
  assert.deepEqual(keys(F.find(own, { grade: ["right"] }, "new", NOW)), ["open"]);
  assert.deepEqual(keys(F.find(own, { grade: ["close"] }, "new", NOW)), ["near"]);
  assert.deepEqual(keys(F.find(own, { grade: F.WRONG }, "new", NOW)), ["both"]);
});
