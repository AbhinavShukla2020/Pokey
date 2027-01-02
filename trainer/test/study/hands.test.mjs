// "By hand", "By seat" and the pattern over the flops of a pot: the figures against the stored flops, and every sentence against a rule of its own.
// node --test trainer/test/study/hands.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "../core/late-on.mjs"; // its subject is the figures of all four pots; what a pot without grades shows is in hands-shut.test.mjs
import { library } from "../range/flops.mjs";

const { list } = await library();
const at = (f) => import(`../../web/js/${f}.js`);
const [H, F, S, C, K, T] = await Promise.all(["hands", "facing", "range-score", "cards", "study-kit", "tree"].map(at));
const { figures } = await import("../../hands.mjs");
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/flop-hands.json", import.meta.url))).flops;
const mine = list.filter((x) => H.POTS.includes(x.match));
const sum = (l) => l.reduce((a, b) => a + b, 0);

test("the file holds the stored flops of today, all of them and nothing else", async () => {
  assert.ok(mine.length >= 300);
  assert.deepEqual(Object.keys(file).sort(), mine.map((x) => x.id).sort());
  // Flop by flop: what node writes about a difference between two objects of this size takes tens of gigabytes.
  const now = await figures();
  assert.deepEqual(Object.keys(now).filter((id) => JSON.stringify(now[id]) !== JSON.stringify(file[id])).slice(0, 5), [], "run node trainer/hands.mjs");
});
test("the figures are what the solution says, counted another way", async () => {
  for (const x of mine.filter((_, i) => i % 23 === 0)) for (const steps of H.stepsOf(x)) {
    const v = await (await T.openFlop(x.id)).node(steps);
    const [me, foe] = [v.reach[v.player], v.reach[1 - v.player]];
    const by = {};
    let all = 0;
    for (const [c, q] of v.hands) {
      if (!me[c]) continue;
      // Hand by hand against the other range: slow and plain.
      const w = me[c] * sum(Array.from(foe, (y, d) => (y && !C.COMBOS[d].some((a) => C.COMBOS[c].includes(a)) ? y : 0)));
      const k = (by[S.kindOn(C.COMBOS[c], v.board)] ??= [0, 0, 0]);
      all += w;
      k[0] += w;
      v.acts.forEach((a, i) => { if (a.t === "x" || a.t === "f") k[1] += w * q.freq[i]; else if (a.t !== "c") k[2] += w * q.freq[i]; });
    }
    S.KINDS.forEach(([id], i) => {
      const [w, p, a] = file[x.id][steps.join(".")].slice(i * 6);
      const o = by[id] || [0, 0, 0];
      assert.ok(Math.abs(w / 1000 - o[0] / all) < 0.0006, `${x.id} ${steps} ${id}`);
      if (o[0]) assert.ok(Math.abs(p / 100 - o[1] / o[0]) < 0.0051 && Math.abs(a / 100 - o[2] / o[0]) < 0.0051, `${x.id} ${steps} ${id}`);
    });
  }
});

/** Every table the page can show with no filter or one. */
const views = () => H.POTS.flatMap((m) => {
  const jobs = H.jobsOf(mine.filter((x) => x.match === m), file);
  return jobs.flatMap((j) => [null, ...K.FACETS.flatMap(([, l]) => l)].map((f) => ({ m, j, jobs, f, rows: f ? j.flops.filter((r) => f[2](r.cards)) : j.flops })));
});
/** Over some rows and kinds: the share of hands for which `key` holds. */
const over = (rows, ids, key) => { const l = rows.flatMap((r) => ids.filter((k) => r.by[k]).map((k) => [r.w * r.by[k].w, r.by[k][key]])); return l.length ? sum(l.map(([w, y]) => w * y)) / sum(l.map(([w]) => w)) : NaN; };

test("averages count each flop as often as it is dealt, and few flops give none", () => {
  for (const { rows, m, j } of views()) for (const k of H.table(rows)) {
    const n = rows.filter((r) => r.by[k.id]).length;
    if (!k.n) { assert.ok(n < 8); assert.equal(k.p, undefined); continue; }
    assert.ok(n >= 4 && (rows.length < 8 || n >= 8));
    for (const key of ["p", "a", "pw", "aw", "both"]) assert.ok(Math.abs(k[key] - over(rows, [k.id], key)) < 1e-9, `${m} ${j.key} ${k.id} ${key}`);
  }
});
test("only bets the solver really makes are answered", () => {
  for (const { j, f } of views()) if (!f && j.key !== "bet") for (const r of j.flops) assert.ok(r.x.reply.mix[r.steps[1]] >= 0.05 && r.x.root.mix[0] >= 0.05 && (!j.raised || r.x.face[`0.${r.steps[1]}`][2] >= 0.05));
});
test("every sentence is true of the hands it names", () => {
  const seen = {};
  for (const { m, j, jobs, f, rows } of views()) {
    const l = H.lessons(j, rows, jobs);
    if (rows.length < 8) assert.deepEqual(l, []);
    const o = (ids, key) => over(rows, ids, key);
    const small = jobs.find((x) => x.key !== "bet" && x.raised === j.raised);
    const rule = {
      value: (x) => x.ids.every((k) => ["big", "set", "two", "over", "top"].includes(k) && o([k], "a") >= 0.8) && x.marked.every((k) => o([k], "pw") >= 0.3),
      free: (x) => !l.some((y) => y.kind === "value" && y.ids.some((k) => x.ids.includes(k))) && x.ids.every((k) => o([k], "both") >= 0.5 && o([k], "pw") < 0.3 && o([k], "aw") < 0.3),
      middle: (x) => o(x.ids, "a") < Math.min(o(["over", "top"], "a"), o(["air", "flush", "straight", "gut"], "a")) - 0.099,
      draws: (x) => o(x.ids, "a") > o(["high", "air"], "a") + 0.079,
      keep: (x) => x.ids.every((k) => o([k], "p") < 0.05 && o([k], "pw") >= 0.5),
      drop: (x) => x.ids.every((k) => o([k], "p") >= 0.75),
      edge: (x) => x.ids.every((k) => o([k], "p") >= 0.2 && o([k], "p") < 0.75 && [(q) => q >= 0.6, (q) => q <= 0.4].every((side) => rows.filter((r) => r.by[k] && side(r.by[k].p)).length > 1)),
      ends: () => Math.min(o(["big", "set", "two"], "a"), o(["flush", "straight", "gut"], "a")) > o(["topweak", "mid"], "a") + 0.149,
      turn: (x) => { const same = rows.filter((r) => small.flops.some((y) => y.x.id === r.x.id)); const was = small.flops.filter((r) => same.some((y) => y.x.id === r.x.id)); return j !== small && x.ids.every((k) => over(was, [k], "p") < 0.5 && over(same, [k], "p") >= 0.5); },
    };
    const words = H.sentences(l, { who: "BTN", foe: "BB", raised: j.raised });
    assert.equal(words.length, l.length);
    l.forEach((x, i) => {
      assert.ok(rule[x.kind](x), `${m} ${j.key} ${f?.[0]} ${x.kind} ${x.ids}`);
      assert.ok(x.ids.every((k) => H.table(rows).find((t) => t.id === k)?.n || /middle|draws|ends/.test(x.kind)));
      assert.ok(!/undefined|NaN|solver/.test(words[i].text + words[i].head) && !/%.*%/.test(words[i].text), words[i].text);
      if (/ down to /.test(words[i].text)) { const all = H.table(rows).filter((k) => k.n).map((k) => k.id); assert.deepEqual(all.slice(all.indexOf(x.ids[0]), all.indexOf(x.ids.at(-1)) + 1), x.ids); }
      if (x.kind === "turn") assert.equal(/price is worse/.test(words[i].text), !j.raised, "a raise is always the same part of the pot");
      seen[x.kind] = (seen[x.kind] || 0) + 1;
    });
  }
  assert.deepEqual(Object.keys(rule0).filter((k) => !seen[k]), [], "a sentence that never comes up is not tried here");
});
const rule0 = { value: 1, free: 1, middle: 1, draws: 1, keep: 1, drop: 1, edge: 1, ends: 1, turn: 1 };
test("strong hands under one name only when all of them are meant", () => {
  assert.equal(H.listSay(["big", "set", "two", "over", "top", "topweak", "mid", "flush"]), "top pair or better, middle pairs and flush draws");
  assert.equal(H.listSay(["set", "two"]), "sets and two pair and trips");
  assert.equal(H.listSay(["big", "set", "two", "top"]), "two pair or better and good top pairs");
});
test("where a kind of hand differs by flop: told when clear, and hardly ever by chance", () => {
  const all = views().filter((v) => !v.f);
  let [real, chance] = [0, 0];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const { j } of all) for (const [id] of S.KINDS) for (const key of j.key === "bet" ? ["a"] : ["p"]) {
    const l = j.flops.filter((r) => r.by[id]);
    real += !!H.where(l, id, key);
    const mixed = l.map((r) => r.by[id]);
    for (let i = mixed.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [mixed[i], mixed[k]] = [mixed[k], mixed[i]]; }
    chance += !!H.where(l.map((r, i) => ({ ...r, by: { [id]: mixed[i] } })), id, key);
  }
  console.log(`      told: ${real} for the real flops, ${chance} with the figures dealt out at random`);
  assert.ok(real > 5 * chance + 3, `${real} and ${chance}`);
});
test("how often a side bets by kind of flop: clear differences only, and a reason only where the figures have it", () => {
  const boards = ["AsKd2c", "Ad9h4s", "AcQh7d", "AhJs3d", "Ks9d4c", "Qs8d3c", "Jd7c2h", "Ts6d2h", "9s5d2c", "8h4c2s", "Kd7s2h", "Qh6c3s"];
  const rows = (f) => boards.map((b, i) => ({ cards: C.parse(b), w: 1 / 12, ...f(b, i) }));
  const [x, ...rest] = F.betFindings(rows((b, i) => ({ f: b[0] === "A" ? 0.9 : 0.4 + i / 200, eq: b[0] === "A" ? 0.6 : 0.5 + i / 1000, folds: 0.4 })));
  assert.deepEqual([x.key, x.more, x.eq, x.folds, rest.length], ["ace", true, true, null, 0]);
  assert.match(F.betSentences([x], "BTN", "BB")[0], /^BTN bets more often on ace-high flops than on the others\. BTN has more equity there\.$/);
  const bare = F.betFindings(rows((b, i) => ({ f: b[0] === "A" ? 0.9 : 0.4 + i / 200, eq: undefined })));
  assert.ok(!/equity/.test(F.betSentences(bare, "BTN", "BB")[0]));
  assert.deepEqual(F.betFindings(rows((_, i) => ({ f: (i * 7 % 12) / 12, eq: 0.5 }))), []);
  assert.deepEqual(F.betFindings(rows((b) => ({ f: b[0] === "A" ? 0.9 : 0.4 })).slice(0, 7)), []);
});
test("a raise: the third action of the big blind is the only one, and after it the report says rightly whether all-in is left", async () => {
  let n = 0;
  for (const x of mine) for (const s of H.stepsOf(x).filter((l) => l.length === 3)) {
    const t = await T.openFlop(x.id);
    const v = await t.node(s.slice(0, 2));
    assert.deepEqual(v.acts.map((a) => a.t), ["f", "c", "r"], x.id);
    const w = await t.node(s);
    assert.deepEqual([w.player, w.source, ...w.acts.slice(0, 2).map((a) => a.t)], [1, "library", "f", "c"], x.id);
    assert.ok(w.acts.length === 2 || (w.acts.length === 3 && w.acts[2].allin), `${x.id}: all-in is the only raise there can be`);
    assert.ok(w.rare >= 0.049, `${x.id}: ${w.rare}`);
    n++;
  }
  assert.ok(n > 300);
  for (const m of H.POTS) for (const job of H.jobsOf(mine.filter((x) => x.match === m), file).filter((j) => j.raised)) {
    for (const r of job.flops) assert.equal((await (await T.openFlop(r.x.id)).node(r.steps)).acts.length > 2, H.raisedAgain(job), `${r.x.id} ${job.key}`);
  }
});

const O = await at("openers");
const P = await at("flop-pool");
const sets = [O.SEATS, ["utg-bb", "btn-bb"]].map((s) => [s, O.sharedBy(mine, file, s)]);
test("by seat: only the very same flops, with every seat, and weights that stand for all flops", () => {
  for (const [pots, rows] of sets) {
    const want = [...new Set(mine.map((x) => P.canon(x.board)))].filter((b) => pots.every((m) => mine.some((x) => x.match === m && P.canon(x.board) === b)));
    assert.equal(rows.length, want.length);
    assert.ok(rows.length >= 50);
    for (const r of rows) assert.deepEqual(r.seats.map((s) => [s.x.match, P.canon(s.x.board)]), pots.map((m) => [m, P.canon(r.board)]));
    assert.ok(Math.abs(sum(rows.map((r) => r.w)) - 1) < 0.002);
  }
});
test("by seat: who has the strong hands, counted hand against hand", async () => {
  const good = new Set(["big", "set", "two", "over", "top"]);
  for (const r of sets[0][1].filter((_, i) => i % 12 === 0)) for (const s of r.seats) {
    const v = await (await T.openFlop(s.x.id)).node([]);
    const part = (p) => {
      let [all, n] = [0, 0];
      v.reach[p].forEach((w, c) => {
        if (!w) return;
        const d = w * sum(Array.from(v.reach[1 - p], (y, k) => (y && !C.COMBOS[k].some((a) => C.COMBOS[c].includes(a)) ? y : 0)));
        all += d;
        if (good.has(S.kindOn(C.COMBOS[c], v.board))) n += d;
      });
      return n / all;
    };
    assert.ok(Math.abs(part(1) - s.mine) < 0.0006 && Math.abs(part(0) - s.foe) < 0.0006, s.x.id);
    assert.ok(Math.abs(1 - s.x.reply.mix[0] - s.bet) < 1e-9);
  }
});
test("by seat: every sentence is true of the flops it speaks of", async () => {
  const seen = {};
  const opens = (m) => { const x = mine.find((y) => y.match === m); return T.openFlop(x.id).then((t) => sum([...t.start.reach[1]])); };
  assert.ok((await opens("utg-bb")) < 0.6 * (await opens("btn-bb")), "UTG opens fewer hands");
  for (const [, all] of sets) for (const f of [null, ...K.FACETS.flatMap(([, l]) => l)]) {
    const rows = f ? all.filter((r) => f[2](r.cards)) : all;
    const l = O.findings(rows, !!f);
    if (rows.length < 8) { assert.deepEqual(l, []); continue; }
    const mean = (q, k) => sum(q.map((r) => r.w * (r.seats[0][k] - r.seats.at(-1)[k]))) / sum(q.map((r) => r.w));
    const of = (x) => all.filter((r) => K.FACETS.flatMap(([, y]) => y).find(([k]) => k === x.key)[2](r.cards));
    const rule = {
      strong: (x) => rows.filter((r) => r.seats[0].mine > r.seats.at(-1).mine).length === x.n && x.n >= 0.9 * rows.length,
      both: () => mean(rows, "foe") >= 0.03,
      most: (x) => mean(of(x), "eq") >= 0.03 && (!x.bets || mean(of(x), "bet") >= 0.06),
      here: (x) => mean(rows, "eq") >= 0.03 && (!x.bets || mean(rows, "bet") >= 0.06),
      same: (x) => Math.abs(mean(of(x), "eq")) < 0.015 && Math.abs(mean(of(x), "bet")) < 0.05,
      uneven: (x) => !f && x.n === rows.filter((r) => r.seats[0].bet > r.seats.at(-1).bet).length && x.n < rows.length,
    };
    const words = O.sentences(l, "UTG", "BTN", rows.length);
    l.forEach((x, i) => { assert.ok(rule[x.kind](x), `${f?.[0]} ${x.kind}`); assert.ok(!/undefined|NaN|%/.test(words[i].head + words[i].text)); seen[x.kind] = 1; });
  }
  assert.deepEqual(Object.keys(seen).sort(), ["both", "here", "most", "same", "strong", "uneven"]);
  for (const r of sets.flatMap(([, l]) => l)) {
    const [a, z] = [r.seats[0], r.seats.at(-1)];
    const t = O.flopSay(r, "UTG", "BTN");
    if (/UTG is further ahead/.test(t)) assert.ok(a.eq - z.eq > 0.029, t);
    if (/less far ahead/.test(t)) assert.ok(a.eq - z.eq < -0.029, t);
    if (/bets more often/.test(t)) assert.ok(a.bet - z.bet > 0.099, t);
    if (/bets less often/.test(t)) assert.ok(a.bet - z.bet < -0.099, t);
    if (/^UTG has more/.test(t)) assert.ok(a.mine - z.mine > 0.029, t);
    if (/so has the big blind/.test(t)) assert.ok(a.foe - z.foe > 0.029, t);
    for (const k of O.kindsOn(r)) assert.ok(Math.abs(k.bets[0] - k.bets.at(-1)) >= 0.2 && k.bets.length === r.seats.length);
  }
});
test("by seat: swapped at random, the seats show nothing", () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let n = 0;
  for (let i = 0; i < 200; i++) n += O.findings(sets[0][1].map((r) => (rnd() < 0.5 ? r : { ...r, seats: [...r.seats].reverse() }))).filter((x) => !/same|uneven/.test(x.kind)).length;
  console.log(`      ${n} differences told in 200 random orders`);
  assert.ok(n <= 6);
});
