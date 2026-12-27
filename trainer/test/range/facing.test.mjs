// The report on facing a bet against a count straight from the bytes of the files, without tree.js: node --test trainer/test/range/facing.test.mjs   FLOPS=<folder> for more than the sample.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { library } from "./flops.mjs";

const { list } = await library(process.env.FLOPS);
const F = await import("../../web/js/facing.js");
const { stored, entries } = await import("../../web/js/stored.js");
const { openFlop } = await import("../../web/js/tree.js");
const { listText } = await import("../../plain.mjs");
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);

/** How often each action is taken after `steps`, counted from the bytes: weights of the head times the shares on the way. */
function count(buf, steps) {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const at = (s) => head.nodes.find((x) => x.s.join() === s.join());
  const share = (x, hand, a) => {
    const m = head.hands[x.p].length;
    const q = new Uint8Array(buf, 4 + n + x.off, x.acts.length * m);
    let all = 0;
    for (let b = 0; b < x.acts.length; b++) all += q[b * m + hand];
    return all ? q[a * m + hand] / all : 0;
  };
  const x = at(steps);
  const out = x.acts.map(() => 0);
  let [all, reach] = [0, 0];
  head.hands[x.p].forEach((_, h) => {
    let w = head.weights[x.p][h];
    steps.forEach((a, i) => { const y = at(steps.slice(0, i)); if (y.p === x.p) w *= share(y, h, a); });
    if (!w) return;
    reach += w;
    if (!x.acts.some((_, a) => share(x, h, a))) return; // a hand whose answer the file does not hold; the app leaves it out as well
    all += w;
    x.acts.forEach((_, a) => (out[a] += w * share(x, h, a)));
  });
  return { acts: x.acts, mix: out.map((v) => v / all), gone: reach ? 1 - all / reach : 0 };
}

const rows = new Map(); // the raw figures, for the averages below
test("fold, call and raise are what the files say", async () => {
  for (const x of list) {
    const buf = await stored("flops", x.id, async () => list);
    const face = x.face || (x.face = await F.facesOf(await openFlop(x.id)));
    for (const [side, n] of [[1, x.root], [0, x.reply]]) for (const [i, a] of n.acts.entries()) {
      if (a.t !== "b") continue;
      const k = side ? String(i) : `0.${i}`;
      const got = face[k];
      const { acts, mix, gone } = count(buf, k.split(".").map(Number));
      if (!got) { assert.ok(mix.every(Number.isNaN), `${x.id} ${k} is missing`); continue; }
      if (n.mix[i] >= 0.05) assert.ok(gone < 0.002, `${x.id} ${k}: ${gone} of the range has no answer`);
      const of = (t) => (acts.some((a) => a.t === t) ? acts.reduce((s, a, i) => s + (a.t === t ? mix[i] : 0), 0) : null);
      const want = [of("f"), of("c"), of("r")];
      got.forEach((g, i) => assert.ok(want[i] === null ? g === null : Math.abs(g - want[i]) < 0.0011, `${x.id} ${k}: ${got} is ${want}`));
      rows.set(`${x.id}|${k}`, want);
    }
  }
});
test("averages, counts and what is left out", () => {
  let averages = 0;
  for (const m of new Set(list.map((x) => x.match))) for (const side of [0, 1]) {
    const flops = list.filter((x) => x.match === m);
    for (const s of F.faced(flops, side)) {
      const here = flops.map((x) => {
        const n = side ? x.root : x.reply;
        const i = n.acts.findIndex((a) => a.t === "b" && F.sizeOf(a, x).key === s.key);
        return { x, i, raw: rows.get(`${x.id}|${side ? i : `0.${i}`}`), used: i >= 0 && rows.has(`${x.id}|${side ? i : `0.${i}`}`) && n.mix[i] >= 0.05 && (side || x.root.mix[0] >= 0.05) };
      }).filter((r) => r.i >= 0);
      const l = here.filter((r) => r.used);
      assert.deepEqual(s.flops.map((r) => r.x.id), l.map((r) => r.x.id));
      assert.equal(s.left.length, here.length - l.length);
      const w = l.filter((r) => r.x.w > 0);
      const a = F.average(s.flops);
      if (w.length < F.FEW.all) { assert.equal(a, null); assert.deepEqual(F.findings(s, [s]), []); continue; }
      averages++;
      const all = w.reduce((t, r) => t + r.x.w, 0);
      ["f", "c", "r"].forEach((k, j) => a[k] !== null && assert.ok(Math.abs(a[k] - w.reduce((t, r) => t + r.x.w * (r.raw[j] ?? 0), 0) / all) < 0.0011));
      assert.equal(a.n, w.length);
      for (const g of F.groups(s.flops)) for (const k of g.kinds) assert.ok(k.n >= F.FEW.kind);
      for (const t of F.sentences(s, F.faced(flops, side), "BB")) assert.ok(!/undefined|NaN|%.*%.*%/.test(t), t);
    }
  }
  if (process.env.FLOPS) assert.ok(averages > 40);
});
test("made-up flops: a clear difference is told, a doubtful one is not", () => {
  const boards = ["AsKd2c", "Ad9h4s", "AcQh7d", "AhJs3d", "Ks9d4c", "Qs8d3c", "Jd7c2h", "Ts6d2h", "9s5d2c", "8h4c2s", "Kd7s2h", "Qh6c3s"];
  const pot = (f) => boards.map((board, i) => ({ id: "x" + i, match: "x", board, pot: 10, stack: 90, w: 1 / 12, root: { acts: [{ t: "x" }], mix: [1] }, reply: { acts: [{ t: "x" }, { t: "b", to: 3 }, { t: "b", to: 8 }], mix: [0.4, 0.3, i ? 0.3 : 0.01] }, face: { 0.1: f(board, i), 0.2: [0.6, 0.39, 0.01] } }));
  const [small, big] = F.faced(pot((b, i) => (b[0] === "A" ? [0.5 + i / 200, 0.4, 0.1] : [0.3 + i / 200, 0.6, 0.1])), 0);
  assert.ok(F.findings(small, [small, big]).some((x) => x.kind === "texture" && x.key === "ace" && x.more && x.what === "f"));
  assert.ok(F.findings(big, [small, big]).some((x) => x.kind === "bigger") && F.findings(big, [small, big]).some((x) => x.kind === "raise"));
  assert.deepEqual([big.flops.length, big.left.length], [11, 1]);
  const [noise] = F.faced(pot((b, i) => [0.2 + (i * 7 % 12) / 24, 0.5, 0.1]), 0);
  assert.ok(!F.findings(noise, [noise]).some((x) => x.kind === "texture"));
  // One of them solved on the device: it is not there.
  assert.equal(F.faced(pot(() => [0.5, 0.4, 0.1]).map((x, i) => ({ ...x, live: i < 3 })), 0)[0].flops.length, 9);
});
test("the hosted list gives the figures back", () => {
  const l = list.slice(0, 40).map((x) => ({ ...x, file: "a.json" }));
  assert.deepEqual(entries(JSON.parse(listText(l))), JSON.parse(JSON.stringify(l)));
});
