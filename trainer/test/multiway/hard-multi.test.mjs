// Hard with three or more players: what is dealt, what is said when it runs out, and that nobody is said to be able to raise who cannot.
//   node --test trainer/test/multiway/hard-multi.test.mjs        (figures over 100 hands: hard-players.mjs)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const [M, H, MW, D, W, X, R] = await Promise.all(["model", "habits", "multiway", "drills", "why", "mix", "multiway-read"].map((f) => load(`${f}.js`)));
after(stop);
await MW.pots;
const ids = ["mw-flop", "mw-face", "mw-limp", "mw-late"];
const wrongs = (d) => H.sayings(d).filter((x) => { const g = M.grade(d, d.acts.findIndex((a) => M.kindOf(a) === x.kind), { simple: true }); return M.counts(g) && g.score < 100; }).length;

test("every hand on Hard has a grade of today, fools at least one habit and comes once", async () => {
  for (const id of ids) {
    const drill = D.drill(id);
    assert.ok(X.canHard(drill), id);
    const avoid = [];
    const right = new Set();
    for (let n = 0; n < 30; n++) {
      const d = await drill.make({ level: 2, hard: true, avoid: new Set(avoid) });
      const v = d.multi.node;
      assert.ok(d.picked && !avoid.includes(d.sig), d.sig);
      avoid.push(d.sig);
      assert.notEqual(d.street, 2);
      assert.ok(v.many > 2 && (d.marks || v.live.length > 2)); // on a marked flop one of the three may have folded before
      assert.ok(wrongs(d) > 0, d.sig);
      if (d.marks) assert.ok(v.marked && d.toCall > 0 && d.marks.length);
      else assert.ok(v.doubt !== null && MW.sound(v, d.multi.hand) && MW.gradable(v, d.multi.hand), d.sig), right.add(M.kindOf(d.acts[M.mainOf(d)]));
    }
    if (id !== "mw-flop") assert.ok(right.size > 1, `${id}: always ${[...right]}`);
    assert.ok(!(await drill.make({ level: 2 })).picked, "on Adapts nothing changes");
  }
});

test("when the hands of a kind are used up that is said, and they can be gone through once more", async () => {
  const drill = D.drill("mw-bet"); // no longer on offer as Hard (canHard), but it has the fewest such hands
  const had = [];
  let end = null;
  while (!end && had.length < 1500) await drill.make({ hard: true, avoid: new Set(had) }).then((d) => had.push(d.sig), (e) => (end = e));
  assert.ok(end?.spent && end.again, `${had.length} ${end?.message}`);
  assert.ok(had.length > 60 && new Set(had).size === had.length, String(had.length));
  assert.ok((await drill.make({ hard: true, back: true, avoid: new Set(had) })).picked);
});

test("against an all-in nobody behind is said to be able to raise", async () => {
  // No stored place is like that, but a river solved on the device can be: the chips of those behind are taken down to the bet.
  const drill = D.drill("mw-face");
  let [n, before] = [0, 0];
  for (let go = 0; go < 400 && n < 40; go++) {
    const d = await drill.make({ level: 2, hard: go % 2 > 0 });
    const v = d.multi.node;
    if (!v.behind.length) continue;
    n++;
    const texts = () => d.acts.flatMap((_, i) => [0, 1, 2, 3].flatMap(() => { delete d.told; const w = W.why(d, i); return [...w.lines, w.tip, w.plain.text, w.plain.tip]; })).join(" ");
    before += /still raise|still be raised/.test(texts());
    const most = Math.max(...v.bets);
    d.multi.node = Object.create(v, { stacks: { value: v.stacks.map((x, q) => (v.behind.includes(q) ? most - v.bets[q] : x)) } });
    assert.equal(d.multi.node.behind.length, v.behind.length);
    assert.deepEqual(R.raisers(d.multi.node), []);
    assert.doesNotMatch(texts(), /still raise|still be raised/, d.sig);
  }
  assert.ok(n === 40 && before > 20, `${before} of ${n}`);
});
