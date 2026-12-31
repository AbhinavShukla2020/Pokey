// The filter by a card held (blockers) and the sentence on how a filtered group plays, counted again on stored flops, a turn and a river.
// node --test trainer/test/study/group-say.test.mjs   (SHOW=1 prints the sentences)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const [G, V, P, C, T, M, R, K, N] = await Promise.all(["group-say", "study-view", "study-parts", "cards", "tree", "model", "range-score", "study-kit", "flop-notes"].map((f) => load(`${f}.js`)));
const list = await T.libraryIndex();
after(stop);

const b = (s) => C.parse(s);
test("the cards worth asking about, and who holds one", () => {
  const ids = (s) => P.holdsOf(b(s)).map((x) => x.id);
  assert.deepEqual(ids("Kh8s7s"), ["As", "Ks", "K", "8", "7"]); // two cards cannot make a straight here yet
  assert.deepEqual(ids("Kh8s7s2c9d"), ["K", "9", "8", "J", "T"]);
  assert.deepEqual(ids("Ah2c4d"), ["A", "4", "2", "5", "3"]);
  assert.ok(ids("AsKs4s2d9c").includes("Qs") && ids("AsKs4s2d9c").includes("Js") && !ids("AsKs4s2d9c").includes("As"));
  assert.ok(!ids("AsKs4d2d9c").some((x) => x.length === 2), "no flush on this river");
  assert.equal(new Set(ids("Th9h8h")).size, ids("Th9h8h").length);
  const f = { ...V.noFilter(), holds: ["As"] };
  const fits = V.matcher(f, { board: b("Kh8s7s") }, null);
  C.COMBOS.forEach((c, i) => assert.equal(fits(i), c.includes(b("As")[0]) && !c.some((y) => b("Kh8s7s").includes(y))));
  assert.equal(V.filtered(f), 1);
  const none = P.holder(["none"], b("Kh8s7s"));
  assert.ok(!none(C.COMBOS.findIndex((c) => c.includes(b("As")[0]) && c.includes(b("2d")[0]))) && none(C.COMBOS.findIndex((c) => c.includes(b("3c")[0]) && c.includes(b("2d")[0]))));
  const old = { ...V.noFilter() };
  delete old.holds; // a spot kept before there was such a part
  assert.equal(V.filtered(old), 0);
  assert.ok(V.matcher(old, { board: b("Kh8s7s") }, null)(C.COMBOS.findIndex((c) => c.includes(b("As")[0]) && c.includes(b("2d")[0]))));
});

const STRONG = ["big", "set", "two", "over", "top"];
/** The same figures the slow way: every pair of hands dealt. */
function again(v, eq, fits, base, held) {
  const foes = [];
  v.reach[1 - v.player].forEach((w, d) => { if (w > 0 && !C.COMBOS[d].some((y) => v.board.includes(y))) foes.push([d, w, STRONG.includes(R.kindOn(C.COMBOS[d], v.board))]); });
  const l = [];
  for (const [c, q] of v.hands) {
    const mine = v.reach[v.player][c];
    if (!(mine > 0) || !eq.has(c)) continue;
    let [m, s] = [0, 0];
    for (const [d, w, x] of foes) if (!C.COMBOS[d].some((y) => C.COMBOS[c].includes(y))) (m += w), x && (s += w);
    if (!m) continue;
    const t = q.freq.reduce((x, y) => x + y, 0);
    l.push({ c, w: mine * m, foe: s / m, eq: eq.get(c), k: held ? R.kindOn(C.COMBOS[c], v.board) : "", go: q.freq.reduce((x, y, i) => x + ((v.toCall > 0 ? v.acts[i].t !== "f" : "br".includes(v.acts[i].t)) ? y : 0), 0) / t });
  }
  const g = l.filter((x) => fits(x.c));
  const r = l.filter((x) => !fits(x.c) && base(x.c));
  const kinds = [...new Set(g.map((x) => x.k))].filter((k) => r.some((x) => x.k === k));
  const W = (x) => x.reduce((t, y) => t + y.w, 0);
  const of = (x, key) => x.reduce((t, y) => t + y.w * y[key], 0) / W(x);
  const like = g.filter((x) => kinds.includes(x.k));
  const n = W(like);
  const mean = (key) => [of(like, key), kinds.reduce((t, k) => t + (W(g.filter((x) => x.k === k)) / n) * of(r.filter((x) => x.k === k), key), 0)];
  return { all: W(l), g: W(g), like: n, go: mean("go"), win: mean("eq"), strongs: mean("foe") };
}

test("what is said about a filtered group is what the solution shows", async () => {
  const seen = {};
  const spots = [];
  for (const id of ["btn-bb-Kh8s7s", "utg-bb-Jh7s4s"]) {
    const tree = await T.openFlop(id);
    const x = list.find((y) => y.id === id);
    const names = x.seats.map((s) => M.seatsOf(x)[s]);
    const root = await tree.node([0]);
    const bet = root.acts.findIndex((a, i) => a.t === "b" && root.mix[i] >= M.RARE);
    const lines = [[0], [0, bet]];
    if (id.startsWith("btn")) lines.push([0, bet, 1, "2s"], [0, bet, 1, "2s", 0]);
    for (const st of lines) spots.push([names, await tree.node(st)]);
    if (id.startsWith("btn")) spots.push([names, await tree.node([0, bet, 1, "2s", 0, 0, "9d"])]);
  }
  for (const [names, v] of spots) {
    const eq = await K.equities(v.reach, v.board);
    const mine = eq.by[v.player];
    const holds = P.holdsOf(v.board).map((h) => ({ holds: [h.id] }));
    const kinds = K.families({ reach: v.reach[v.player], board: v.board }).map((f) => ({ kinds: [f.id] }));
    for (const part of [...holds, { holds: ["none"] }, ...kinds, { draws: ["flush draw"] }, { kinds: ["mid"], holds: holds[0].holds }, { act: { i: 0, min: 0.5 } }]) {
      const f = { ...V.noFilter(), ...part };
      const fits = V.matcher(f, v, v, mine);
      const base = f.holds.length ? V.matcher({ ...f, holds: [] }, v, v, mine) : () => true;
      const s = G.groupSays({ v, eq, names, filter: f, fits, base });
      if (f.act) { assert.equal(s, null, "chosen by the play itself"); continue; }
      if (v.rare < M.RARE) { assert.equal(s, null); continue; }
      const o = again(v, mine, fits, base, f.holds.length);
      if (process.env.SHOW && s) console.log(`${C.prettyAll(v.board)} ${names[v.player]} ${JSON.stringify(part)}: [${s.id} ${s.reason || ""}] ${s.text} ${s.figures || ""}`);
      if (!s) { assert.ok(!(o.g > 0)); continue; }
      seen[`${s.id} ${s.reason || ""}`] = (seen[`${s.id} ${s.reason || ""}`] || 0) + 1;
      assert.doesNotMatch(s.text, /undefined|NaN|null|\.\.|  /);
      if (s.id === "few") { assert.ok(o.g < 0.0101 * o.all); continue; }
      if (s.id === "alone") { assert.ok(!(o.like >= 0.499 * o.g)); continue; }
      for (const key of ["go", "win", "strongs"]) for (const i of [0, 1]) assert.ok(Math.abs(s[key][i] - o[key][i]) < 0.004, `${key} ${s[key]} ${o[key]}`);
      const [d, e, k] = [o.go, o.win, o.strongs].map(([x, y]) => x - y);
      assert.equal(/^No clear difference/.test(s.text), s.id === "same");
      if (s.id === "same") assert.ok(Math.abs(d) < 0.205);
      else assert.ok(Math.abs(d) > 0.195 && / more often than/.test(s.text) === d > 0);
      assert.ok(s.text.includes(N.some(s.go[0])) && s.text.includes(N.some(s.go[1])));
      const fit = /and that fits/.test(s.text);
      if (s.reason === "block") assert.ok(Math.abs(k) > 0.017 && /fewer strong/.test(s.text) === k < 0 && (!fit || k * d < 0));
      if (s.reason === "eq") assert.ok(Math.abs(e) > 0.037 && /win more/.test(s.text) === e > 0 && (!fit || e * d > 0));
      if (s.reason === "bluff") assert.ok(d > 0 && e < 0 && o.win[0] < 0.41 && v.toCall === 0);
    }
  }
  console.log(seen);
  assert.ok(Object.keys(seen).some((x) => x.startsWith("same")) && Object.keys(seen).some((x) => x.startsWith("moved")));
});
