// What the finished flops are worth, with every subset of the four voters, and what the app's own solve says of every stored flop of these pots before anything is solved again.
//   nice node bot/eval/queue-order/measure.mjs SOLVES > measure.json         SOLVES: the queue's folder of results, read only
// graded: share of the plays with a grade (agree() in trainer/agree.mjs). ask: hands (share of those that come there, mean over the decisions by how often they come) whose main play is right and another one wrong,
// so that there is something to ask; hard: those of them that some simple player gets wrong (lookOf in habits.js). nAsk, nHard: the same counted, as different hands (AKs at one decision is one) reached at all.
import fs from "node:fs";
import path from "node:path";
import { load, stop } from "../../../trainer/test/tutor/app.mjs";
import { VOTERS, agree, open, plays } from "../../../trainer/agree.mjs";
const [C, M, H, A] = await Promise.all(["cards.js", "model.js", "habits.js", "agree.js"].map(load));
const SOLVES = process.argv[2];
const FLOPS = new URL("../../../trainer/web/data/flops/", import.meta.url).pathname;
const POTS = ["btn-bb3", "btn-sb3", "co-bb3", "co-sb3", "utg-bb3", "utg-sb3"];
async function worth(stored, id, at, sum) {
  A.useAgreed({ flops: { [id]: { sum, at } } });
  const t = A.withAgreed(open(stored), id);
  const out = { ask: 0, hard: 0, nAsk: 0, nHard: 0 };
  let weight = 0;
  const walk = async (steps, came) => {
    const v = await t.node(steps);
    const p = v.player; // 0, the blind who raised last before the flop, acts first in all these pots
    const reach = v.reach[p];
    const top = Math.max(...reach);
    const kinds = [new Set(), new Set()];
    let [all, ask, hard] = [0, 0, 0];
    for (const [c, h] of v.hands) {
      if (!(reach[c] > 0)) continue;
      all += reach[c];
      const s = h.freq.reduce((a, b) => a + b, 0) || 1;
      const cards = [...C.COMBOS[c]].reverse();
      const d = { kind: "postflop", street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[p]), acts: v.acts, view: v, exploit: v.exploit, raiser: p === 0, trail: [],
        seats: v.stacks.map((stack, i) => ({ stack, bet: v.bets[i] })), hero: { seat: p, cards }, freq: h.freq.map((x) => x / s), ev: h.ev };
      const l = H.lookOf(d);
      const asks = l.marks[l.best] === true && Object.values(l.marks).includes(false);
      if (!asks) continue;
      ask += reach[c];
      if (l.hard) hard += reach[c];
      if (reach[c] > top * 0.06) { const n = C.className(C.classOf(...cards)); kinds[0].add(n); if (l.hard) kinds[1].add(n); }
    }
    if (all > 0) { out.ask += (came * ask) / all; out.hard += (came * hard) / all; weight += came; }
    out.nAsk += kinds[0].size;
    out.nHard += kinds[1].size;
    for (const i of v.acts.keys()) if (came * v.mix[i] >= 0.01 && v.next(i) === "node") await walk([...steps, i], came * v.mix[i]);
  };
  await walk([], 1);
  return { ask: +(out.ask / weight).toFixed(4), hard: +(out.hard / weight).toFixed(4), nAsk: out.nAsk, nHard: out.nHard };
}
const res = { done: {}, free: {} };
for (const f of fs.readdirSync(FLOPS).sort()) {
  const [, pot, flop] = /^([a-z]+-[a-z]+3)-(\w{6})\.bin$/.exec(f) || [];
  if (!POTS.includes(pot)) continue;
  const id = `${pot}-${flop}`;
  const stored = path.join(FLOPS, f);
  const own = VOTERS.map((v) => path.join(SOLVES, `${pot}_${v}-${flop}.bin`));
  const whole = own.every((x) => fs.existsSync(x));
  const of = async (mask) => {
    const a = await agree(stored, own.filter((_, i) => (mask >> i) & 1));
    return { graded: +((a.right + a.wrong) / a.plays).toFixed(4), ...(await worth(stored, id, a.at, a.sum)) };
  };
  res.free[id] = await of(0);
  if (whole) { res.done[id] = []; for (let m = 0; m < 16; m++) res.done[id].push(await of(m)); }
}
console.log(JSON.stringify({ about: "Made by measure.mjs. done: for a finished flop 16 rows, by which voters had a say (bit 0 long, 1 dec23, 2 s102, 3 s103); free: by the app's own solve alone.", ...res }).replace(/("(?:btn|co|utg)-)/g, "\n$1"));
await stop();
process.exit(0);
