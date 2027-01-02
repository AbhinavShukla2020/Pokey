// The form of turns and rivers in the hosted copy, where only what a hand is asked about says what its plays are worth (askedStreet in js/late-ready.js).
//   node --test trainer/test/practice/late-short.test.mjs        every decision of the list: late-short.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compare, stop } from "./late-short.mjs";
import { load } from "../tutor/app.mjs";
import { askedText, usesOf } from "../../pack.mjs";
import { batchStreets, foreignStreets } from "../../foreign.mjs";
const [D, C, R, F, M, B, A] = await Promise.all(["drills", "cards", "late-ready", "flop-pool", "model", "because", "late-tree"].map((f) => load(`${f}.js`)));
after(stop);
const data = (f) => JSON.parse(fs.readFileSync(new URL(`../../web/data/late/${f}.json`, import.meta.url), "utf8"));
const list = R.openList(data("index"));
const json = (x) => JSON.parse(JSON.stringify(x));
const boardOf = (x, i) => x.f.split("-").at(-1) + data(x.n)[i].k.split(".").filter((s) => /[cdhs]$/.test(s)).join("");
const fresh = async (f) => { const t = await F.openBook(D.flops().find((e) => e.id === f)); t.cache.clear(); t.given = t.beside = undefined; return t; };
const clear = (t) => { t.cache.clear(); t.given = t.beside = undefined; };
/** A turn hand whose decision has one before it on the street and one after it. */
const deep = list.find((x) => x.at.length === 1 && x.steps.length - data(x.n)[x.at[0]].k.split(".").length >= 1 && x.steps.at(-1) === 0);
const shortOf = (x) => json(R.askedStreet(data(x.n)[x.at[0]], boardOf(x, x.at[0]), { asked: [x.steps.slice(x.steps.findLastIndex((s) => typeof s === "string") + 1).join(".")] }));

test("some decisions of the list: the same grades and words from both forms, further on in the street and in other suits too", async () => {
  const said = [];
  const sum = await compare(130, 1, 0, null, { rivers: 1, print: (...a) => said.push(a.join(" ")) });
  assert.equal(sum.other, 0, said.join("\n").slice(0, 2000));
  assert.ok(sum.decisions >= 8 && sum.plays > 30 && sum.later > 5 && sum.turned > 0, JSON.stringify(sum));
});
test("a decision without values never goes out as if it had some: it is solved here, beside the stored street", async () => {
  const tree = await fresh(deep.f);
  R.give(tree, [R.readStreet(shortOf(deep))], [0, 1, 2, 3]);
  const asked = await tree.node(deep.steps);
  assert.ok(!asked.bare && [...asked.hands.values()].every((h) => h.ev.every(Number.isFinite)));
  const up = deep.steps.slice(0, -1);
  const look = await tree.peek(up);
  assert.ok(look.bare && look.mix.every(Number.isFinite) && [...look.hands.values()].every((h) => h.ev.every(Number.isNaN)));
  assert.equal(await B.seen(tree, up), look);
  const v = await tree.node(up);
  assert.ok(!v.bare && Number.isFinite(v.ev) && [...v.hands.values()].every((h) => h.ev.every(Number.isFinite)));
  assert.ok(v.solvedAs && v.mix.every((x, i) => Math.abs(x - look.mix[i]) < 0.1), "much the same play");
  assert.equal(await tree.node(deep.steps), asked, "what was asked stays as it was");
  assert.equal(await tree.peek(up), look);
  clear(tree);
});
test("two records of one street: the one that says more wins, whichever came first", async () => {
  const x = data(deep.n)[deep.at[0]];
  const [full, short] = [R.readStreet(x), R.readStreet(shortOf(deep))];
  const up = deep.steps.slice(0, -1);
  for (const order of [[full, short], [short, full]]) {
    const tree = await fresh(deep.f);
    for (const s of order) { R.give(tree, [s], [0, 1, 2, 3]); await tree.peek(deep.steps); }
    assert.ok(!(await tree.peek(up)).bare);
    assert.ok(!(await tree.peek(deep.steps)).bare);
    clear(tree);
  }
});
test("what is damaged is noticed, and a decision that is not in its street cannot be written", () => {
  const s = shortOf(deep);
  assert.throws(() => R.openStreet({ ...s, r: s.r.map((r) => r.slice(1)) }), /not whole/);
  assert.throws(() => R.openStreet({ ...s, h: [s.h[0].slice(1), s.h[1]] }), /not whole/);
  assert.throws(() => R.askedStreet(data(deep.n)[deep.at[0]], boardOf(deep, deep.at[0]), { asked: ["7.7"] }), /not in its street/);
});
test("the short list says the same hands, with the same names, and is small", () => {
  const text = R.shortList(list);
  const back = R.openList(JSON.parse(text));
  const line = (x) => JSON.stringify([x.name, x.ids, x.f, x.p, x.steps, x.c, x.hard, x.plain, x.best, !!x.easy, !!x.rare, x.n, x.at, x.slot]);
  assert.deepEqual(back.map(line).sort(), list.map(line).sort());
  assert.ok(text.length < 45 * list.length, `${text.length / list.length} bytes a hand`);
  const some = list.slice(0, 3).map((x, slot) => ({ ...x, slot }));
  assert.deepEqual(R.openList(JSON.parse(R.shortList(some))).map((x) => x.slot).sort(), [0, 1, 2]);
});
test("a file leaves out streets that no hand needs and keeps the places of the others", () => {
  const n = list[0].n;
  const some = list.filter((x) => x.n === n).slice(0, 1);
  const uses = usesOf(some, data);
  const { streets } = JSON.parse(askedText(data(n), R, data(n).map((_, i) => uses.get(`${n}.${i}`))));
  assert.equal(streets.length, data(n).length);
  assert.deepEqual(streets.flatMap((s, i) => (s ? [i] : [])), [...some[0].at].sort((a, b) => a - b));
});
test("a street of another solver comes with ranges of its own, whole, and a hand that only those have is dealt from it", async () => {
  const x = list.find((y) => /^btn-bb-/.test(y.f) && y.at.length === 1 && y.steps.at(-1) === 0);
  const tree = await fresh(x.f);
  const cut = x.steps.findIndex((s) => typeof s === "string");
  const named = (a) => a.t + (a.to ?? "");
  // Its flop is made of ours, its ranges are ours with a hand more and the others changed a little.
  const flop = [...tree.stored.values()];
  const way = [];
  for (let k = 0; k < cut; k++) way.push(named((await tree.node(x.steps.slice(0, k))).acts[x.steps[k]]));
  const from = await tree.node(x.steps.slice(0, cut - 1));
  const turn = data(x.n)[x.at[0]];
  const open = R.openStreet(turn);
  const p = open.nodes.find((n) => n.s.join(".") === x.steps.slice(cut + 1).join(".")).player;
  const ours = from.reachAfter(x.steps[cut - 1]);
  const own = [0, 1].map((q) => [...new Set(open.nodes.filter((n) => n.player === q).flatMap((n) => [...n.hands.keys()]))].map((c, i) => [c, Math.round(1e4 * Math.min(1, ours[q][c] * (i % 2 ? 0.7 : 1) + 0.02)) / 1e4]));
  const street = { ...turn, street: 2, way: [...way, x.steps[cut]], board: x.f.split("-").at(-1) + x.steps[cut], ranges: own };
  const first = { street: 1, way: [], board: x.f.split("-").at(-1), ranges: tree.start.reach.map((r) => [...r.keys()].filter((c) => r[c] > 0).map((c) => [c, r[c]])),
    ...R.packStreet({ exploit: 0, value: [0, 0], sum: [1, 1], nodes: flop.map((s) => ({ s: s.s, player: s.p, acts: s.acts, hands: tree.unpack(s).hands })) }) };
  const acts = Object.fromEntries(flop.map((s) => [s.s.join("."), s.acts]));
  const rec = { flop: x.f.split("-").at(-1), streets: [first, street] };
  const { steps, streets: [x1] } = foreignStreets(rec, R, acts);
  assert.deepEqual(steps, x.steps.slice(0, cut + 1));
  const rel = x.steps.slice(cut + 1).join(".");
  const text = json(R.askedStreet(x1, street.board, { asked: [rel] }));
  const back = R.readStreet(text);
  const full = R.readStreet(json(x1));
  assert.ok(back.reach && full.reach && JSON.stringify(back.seldom) === JSON.stringify(full.seldom));
  for (const q of [0, 1]) for (const [c, w] of own[q]) assert.ok(Math.abs(back.reach[q][c] - w) < 1e-5 && full.reach[q][c] === back.reach[q][c]);
  assert.throws(() => R.give(tree, [back], [0, 1, 2, 3]), /tree of its own/);
  const theirs = A.ownTree(tree, "tsolver");
  R.give(theirs, [back], [0, 1, 2, 3]);
  const only = own[p].map(([c]) => c).find((c) => ours[p][c] < 1e-4 && open.nodes.find((n) => n.s.join(".") === rel).hands.has(c));
  for (const c of [x.c, ...(only === undefined ? [] : [only])]) {
    const e = D.flops().find((y) => y.id === x.f);
    const d = await D.replay({ k: `${x.f}|${x.steps.join(".")}`, c: [...C.COMBOS[c]], p: M.seatsOf(e)[e.seats[x.p]], d: x.ids[0], sa: "tsolver" });
    assert.ok(d.tree === theirs && d.view.charts === "tsolver" && !tree.given?.size && M.attempt(d, 0).sa === "tsolver");
    assert.ok(!d.view.solvedAs && !d.proxy, "read, not solved");
    assert.ok(Math.abs(d.view.reach[1 - p].reduce((y, w) => y + w, 0) - own[1 - p].reduce((y, [q, w]) => y + w * (rel === "0" ? open.nodes[0].hands.get(q)?.freq[0] ?? 0 : 1), 0)) < 0.5);
  }
  assert.throws(() => foreignStreets({ ...rec, streets: [first, { ...street, way: ["b1.99", ...street.way.slice(1)] }] }, R, acts), /no play there|our flop has no/);
  clear(tree);
  clear(theirs);
});
test("a file with turns and rivers of one flop, each with its way in places and its verdicts, comes the same; a wrong place or a missing turn is refused", async () => {
  const x = list.find((y) => /^btn-bb-/.test(y.f) && y.at.length === 2);
  const tree = await fresh(x.f);
  const acts = Object.fromEntries([...tree.stored.values()].map((s) => [s.s.join("."), s.acts]));
  const named = (a) => a.t + (a.to ?? "");
  const board = x.f.split("-").at(-1);
  const [turn, river] = x.at.map((i) => data(x.n)[i]);
  const hands = (s) => s.h.map((l) => { let t = 0; return l.map((d) => (t += d)); });
  const nodes = new Map(R.openStreet(turn).nodes.map((n) => [n.s.join("."), n.acts]));
  const cut = x.steps.findIndex((s) => typeof s === "string");
  const made = [turn, river].map((s, i) => {
    const k = s.k.split(".");
    const way = k.map((y, j) => (/[cdhs]$/.test(y) ? y : named((j < cut ? acts[k.slice(0, j).join(".")] : nodes.get(k.slice(cut + 1, j).join(".")))[+y])));
    const first = R.openStreet(s).nodes[0];
    const kind = { f: "fold", x: "check", c: "call", b: "raise", r: "raise" };
    const a = { "": Object.fromEntries([...new Set(first.acts.map((y) => kind[y.t]))].map((q, m) => [q, hands(s)[first.player].map((_, c) => (c + m) % 3).join("")])) };
    return { ...s, street: 2 + i, way, q: [0.9, 0.8], board: board + k.filter((y) => /[cdhs]$/.test(y)).join(""), ranges: hands(s).map((l, p) => l.map((c) => [c, 0.1 + ((c * 7 + p) % 90) / 100])), a };
  });
  const rec = { flop: x.f, streets: [made[1], made[0]], hands: [] };
  const out = batchStreets(rec, R, acts);
  assert.deepEqual(out.map((s) => s.k), [turn.k, river.k]);
  assert.deepEqual(out[0].q, [0.9, 0.8]);
  assert.ok(out[1].q.every((v, i) => v > 0 && v <= out[0].q[i]), "the plays of the turn count too");
  assert.ok(batchStreets({ ...rec, streets: made.map(({ q, ...s }) => s) }, R, acts).every((s) => !s.q));
  out.forEach((s, i) => {
    const [was, now] = [R.openStreet({ ...[turn, river][i], y: undefined, a: made[i].a }), R.openStreet(json(s))];
    assert.deepEqual(now.nodes.map((n) => [...n.hands]), was.nodes.map((n) => [...n.hands]), "verdicts and all");
    assert.ok([...now.nodes[0].hands.values()].some((h) => h.agree));
    const small = R.openStreet(json(R.askedStreet(json(s), made[i].board, { asked: [""] })));
    assert.deepEqual([...small.nodes[0].hands], [...now.nodes[0].hands]);
    for (const p of [0, 1]) for (const [c, w] of made[i].ranges[p]) assert.ok(Math.abs(small.reach[p][c] - w) < 1e-5);
  });
  assert.throws(() => batchStreets({ ...rec, streets: [made[1]] }, R, acts), /is missing/);
  assert.throws(() => batchStreets({ ...rec, streets: [{ ...made[0], way: ["b1.99", ...made[0].way.slice(1)] }] }, R, acts), /not at place/);
});
