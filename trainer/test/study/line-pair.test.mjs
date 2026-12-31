// Study, two lines on one board: the ways through a street, the same decision after another line, and every sentence counted again on solved turns.
// node --test trainer/test/study/line-pair.test.mjs   (SHOW=1 prints the sentences, FLOPS=ids for other flops, RIVER=1 adds a river)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const [L, N, C, T, M, R] = await Promise.all(["line-notes", "flop-notes", "cards", "tree", "model", "range-score"].map((f) => load(`${f}.js`)));
const list = await T.libraryIndex();
after(stop);

const STRONG = ["big", "set", "two", "over", "top"];
const strongHand = (c, board) => STRONG.includes(R.kindOn(C.COMBOS[c], board));
/** Weight of each hand of player p, dealt against the other range. */
function weights(v, p) {
  const out = new Map();
  v.reach[p].forEach((w, c) => {
    if (!(w > 0) || C.COMBOS[c].some((y) => v.board.includes(y))) return;
    let m = 0;
    v.reach[1 - p].forEach((x, d) => { if (x > 0 && !C.COMBOS[d].some((y) => C.COMBOS[c].includes(y))) m += x; });
    if (m > 0) out.set(c, w * m);
  });
  return out;
}
const part = (m, ok) => { let [a, n] = [0, 0]; for (const [c, w] of m) (n += w), ok(c) && (a += w); return a / n; };
const goes = (v, c) => { const q = v.at(c); return q ? q.freq.reduce((t, f, i) => t + ((v.toCall > 0 ? v.acts[i].t !== "f" : "br".includes(v.acts[i].t)) ? f : 0), 0) : 0; };
const goOf = (v) => { let [a, n] = [0, 0]; for (const [c, w] of weights(v, v.player)) if (v.at(c)) (a += w * goes(v, c)), (n += w); return a / n; };

test("a line is cut into its streets, and a bet is found again by its share of the pot", () => {
  assert.deepEqual(L.streetsOf([0, 1, 1, "Td", 0, 1, "2c", 0]), [[0, 1, 1], ["Td", 0, 1], ["2c", 0]]);
  assert.deepEqual(L.streetsOf([]), [[]]);
  const v = (pot, l) => ({ pot, player: 0, bets: [0, 0], acts: [{ t: "x" }, ...l.map((to) => ({ t: "b", to }))] });
  assert.equal(L.likeAct(v(20, [10, 20, 30]), v(5, [2.5, 5, 7.5]), 2), 2); // by chips it would be the smallest
  assert.equal(L.likeAct(v(20, [10, 20]), v(5, [2.5]), 0), 0);
  assert.equal(L.likeAct({ pot: 5, player: 0, bets: [0, 0], acts: [{ t: "f" }, { t: "c" }] }, v(5, [5]), 1), -1);
});

const PICK = process.env.FLOPS?.split(",") || ["btn-bb-Kh8s7s", "utg-bb-Jh7s4s"];
const RULES = {
  gap(p, x, [a, b]) {
    const d = Math.abs(a - b);
    if (/^No clear/.test(x.head)) return assert.ok(d < 0.105);
    assert.ok(d > 0.095);
    assert.ok(x.head.endsWith(`after ${p.sides[a > b ? 0 : 1].name}`), x.head);
  },
  part(p, x, _, tree) {
    const [m, n] = p.sides.map((s) => s.steps);
    const at = m.findIndex((s, i) => s !== n[i]);
    const v = tree.cache.get(m.slice(0, at).join("."));
    const w = weights(v, v.player);
    const f = (i) => { const o = [[0, 0], [0, 0]]; for (const [c, y] of w) { const q = v.at(c); if (q) { const k = strongHand(c, v.board) ? 0 : 1; o[k][0] += y * q.freq[i]; o[k][1] += y; } } return o.map(([s, t]) => s / t); };
    const l = [f(m[at]), f(n[at])];
    const top = l.map(([s, r]) => Math.abs(s - r));
    assert.equal(x.clear, Math.max(...top) >= 0.15);
    if (x.keeps) {
      const { at: st, go, who } = p.part.call;
      const u = tree.cache.get(st.slice(0, -1).join("."));
      const o = [[0, 0], [0, 0]];
      for (const [c, y] of weights(u, u.player)) if (u.at(c)) { const k = strongHand(c, u.board) ? 0 : 1; o[k][0] += y * u.at(c).freq[st.at(-1)]; o[k][1] += y; }
      o.forEach(([m2, n2], k) => assert.ok(Math.abs(m2 / n2 - go[k]) < 0.005));
      assert.ok(go[0] - go[1] >= 0.15 && u.acts[st.at(-1)].t === "c" && x.text.includes(`${who} calls the bet`));
    }
    if (x.clear) assert.ok(x.text.includes(`with ${N.some(l[x.k][0])} of the strong hands and with ${N.some(l[x.k][1])} of the others,`), x.text), assert.ok(top[x.k] >= Math.max(...top) - 1e-6);
  },
  hands(p, x) {
    for (const h of x.holds) {
      const q = h.who === p.who ? p.me : 1 - p.me;
      const l = p.sides.map((s) => part(weights(s.v, q), (c) => strongHand(c, s.v.board)));
      l.forEach((y, i) => assert.ok(Math.abs(y - h.was[i]) < 0.005, `${y} ${h.was[i]}`));
      assert.ok(Math.abs(l[0] - l[1]) > 0.035);
      assert.ok(new RegExp(`(${h.who} has|Both have) more strong hands after ${p.sides[l[0] > l[1] ? 0 : 1].name}`).test(x.head), x.head);
    }
  },
  why(p, x) {
    if (p.job === "answer") {
      const r = p.sides.map((s) => part(weights(s.v, 1 - p.me), (c) => strongHand(c, s.v.board)));
      const hi = p.sides[0].go >= p.sides[1].go ? 0 : 1;
      return assert.equal(/means less/.test(x.text), r[1 - hi] - r[hi] >= 0.04);
    }
    const hi = p.sides[0].go >= p.sides[1].go ? 0 : 1;
    if (/further ahead overall/.test(x.text)) assert.ok(Math.abs(p.sides[0].eq - p.sides[1].eq) >= 0.02);
    if (x.head === "What goes with it" && /further ahead overall/.test(x.text)) assert.ok(p.sides[hi].eq > p.sides[1 - hi].eq);
  },
  price: (p) => assert.notEqual(p.sides[0].size.key, p.sides[1].size.key),
  money(p, x) {
    const [m, n] = p.sides;
    const big = m.pot > n.pot ? m : n;
    const small = big === m ? n : m;
    assert.ok(big.pot >= 1.25 * small.pot && big.left <= small.left && x.head.endsWith(big.name));
  },
  mix: (p) => assert.ok(p.sides[0].kinds),
  kind(p, x) {
    const g = p.sides.map((s) => { const w = weights(s.v, p.me); let [a, n] = [0, 0]; for (const [c, y] of w) if (s.v.at(c) && R.kindOn(C.COMBOS[c], s.v.board) === x.kind) (a += y * goes(s.v, c)), (n += y); return a / n; });
    assert.ok(Math.abs(g[0] - g[1]) > 0.195);
    const words = p.job === "bet" ? ["mostly bet", "mostly check"] : ["mostly stay in", "mostly fold"];
    g.forEach((y, i) => { const said = x.text.includes(`${words[0]} after ${p.sides[i].name}`) ? 1 : x.text.includes(`${words[1]} after ${p.sides[i].name}`) ? 0 : 0.5; assert.ok(said === 1 ? y > 0.645 : said === 0 ? y < 0.355 : y > 0.345 && y < 0.655, `${x.text} ${y}`); });
  },
  none: () => {},
  rare: (p) => assert.ok(p.sides.some((s) => s.v.rare < M.RARE)),
};

test("what is said about two lines is what the two solutions show", async () => {
  const ids = {};
  for (const id of PICK) {
    const x = list.find((y) => y.id === id);
    const names = x.seats.map((s) => M.seatsOf(x)[s]);
    const tree = await T.openFlop(id);
    const ways = await L.waysOn(tree, [], names);
    assert.ok(ways.length >= 2);
    assert.equal(new Set(ways.map((w) => w.name)).size, ways.length, "every way has its own name");
    assert.ok(ways.every((w, i) => !i || w.often <= ways[i - 1].often) && ways.reduce((t, w) => t + w.often, 0) <= 1.001);
    const checked = ways.find((w) => !w.bets);
    const bet = ways.find((w) => w.bets === 1);
    assert.ok(checked && bet);
    const turn = C.name(Array.from({ length: 52 }, (_, c) => c).find((c) => C.rank(c) === 0 && !C.parse(x.board).includes(c)));
    const a = [...bet.steps, turn];
    const b = await L.follow(tree, a, 0, checked.steps);
    assert.deepEqual(b, [...checked.steps, turn]);
    await L.linePair(tree, a, b, names);
    const sizes = ways.filter((w) => w.bets === 1 && w !== bet)[0];
    const ends = await L.decisionsOn(tree, a, b, names);
    assert.ok(ends.length >= 2);
    const jobs = ends.map((d) => [d.id, [...a, ...d.ends[0]], [...b, ...d.ends[1]]]);
    if (process.env.RIVER) {
      const river = C.name(Array.from({ length: 52 }, (_, c) => c).find((c) => C.rank(c) === 7 && !C.parse(x.board + turn).includes(c)));
      const st = [...a, 0, 0, river];
      jobs.push(["river", st, await L.follow(tree, st, 0, checked.steps)]);
    }
    if (sizes) jobs.push([sizes.name, a, await L.follow(tree, a, 0, sizes.steps)]);
    for (const [name, m, n] of jobs) {
      const p = await L.linePair(tree, m, n, names);
      const go = p.sides.map((s) => goOf(s.v));
      p.sides.forEach((s, i) => assert.ok(Math.abs(s.go - go[i]) < 0.003, `go ${s.go} ${go[i]}`));
      assert.notEqual(p.sides[0].name, p.sides[1].name);
      const says = L.lineSays(p);
      if (process.env.SHOW) console.log(`\n${id} ${turn} ${name}: ${p.who} ${p.job}\n${says.map((s) => `  [${s.id}] ${s.head}\n        ${s.text}`).join("\n")}`);
      for (const s of says) {
        ids[s.id] = (ids[s.id] || 0) + 1;
        assert.ok(RULES[s.id], `no rule for ${s.id}`);
        assert.doesNotMatch(s.head + s.text, /undefined|NaN|null|\.\.|  /);
        RULES[s.id](p, s, go, tree);
      }
      for (const h of ["KQs", "88", "A5s", "T9s"]) {
        const s = L.handSays(p, C.classFrom(h));
        if (process.env.SHOW && s) console.log(`        ${s.text}`);
        if (!s?.figures) continue;
        assert.ok(s.text.startsWith(h));
        const [u, w] = N.handOn(p, C.classFrom(h));
        assert.equal(s.moved, Math.abs(u.go - w.go) >= 0.2);
        const more = /often after (.*?)(?:\.|, )/.exec(s.text.replace(/It wins.*/, ""));
        if (more) assert.equal(/ more often/.test(s.text.replace(/It wins.*/, "")), w.go > u.go);
      }
    }
  }
  console.log(ids);
});
