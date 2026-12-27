// Turns and rivers of two players solved one after another in a worker of their own, for what somebody may want to know about
// the rest of a hand. It never takes the solver away from a spot somebody waits for (engine.js) and rests when the device should.
//
//   solveBook(spot, {signal, read, waited})  -> what read(book) gives, once the spot is solved
//     spot: {board, pot, stacks: [2], ranges: [2 x Float32Array(1326)], rake, sizes, target, maxMs}, the street begins with nothing bet
//     book: node(steps) a NodeView (tree.js) or null where the solution has nothing; `exploit`: distance from perfect play as a share of the pot
//     A turn's book holds the rivers too: steps are action numbers and one card, [0, 1, 1, "Th"]. It is good only while read() runs.
//     waited: the player asked for it, so it goes on although the device would rest
import { sum } from "./util.js";
import { COMBOS, name, parse } from "./cards.js";
import { solving, start } from "./engine.js";
import { resting } from "./spare.js";
import { LATE, NodeView, TURN } from "./tree.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stopped = () => Object.assign(new Error("stopped"), { stopped: true });
let worker = null;
let chain = Promise.resolve();
let idle;

const list = (r) => {
  const top = r.reduce((a, b) => Math.max(a, b), 0);
  const out = [];
  r.forEach((x, c) => x > top * 0.01 && out.push([c, Math.round((x / top) * 1e4) / 1e4]));
  return out;
};
const without = (r, card) => r.map((x, c) => (COMBOS[c][0] === card || COMBOS[c][1] === card ? 0 : x));

class Book {
  constructor(spot, info, ask) {
    Object.assign(this, { spot, exploit: info.exploit, ask, kept: new Map() });
  }
  async node(steps = []) {
    const key = steps.join(".");
    if (!this.kept.has(key)) this.kept.set(key, await this.read(steps));
    return this.kept.get(key);
  }
  async read(steps) {
    const { spot } = this;
    let from = { pot: spot.pot, stacks: spot.stacks, bets: [0, 0], reach: spot.ranges, board: spot.board };
    const last = steps.at(-1);
    if (typeof last === "number") {
      const up = await this.node(steps.slice(0, -1));
      if (!up || up.next(last) !== "node") return null;
      from = { ...up.after(last), reach: up.reachAfter(last), board: up.board };
    } else if (last !== undefined) {
      const up = await this.node(steps.slice(0, -2));
      const i = steps.at(-2);
      if (!up || up.next(i) !== "card") return null;
      const m = up.after(i);
      const card = parse(last)[0];
      const back = m.bets.map((b, p) => Math.max(0, b - m.bets[1 - p]));
      from = { pot: m.pot - sum(back), stacks: m.stacks.map((x, p) => x + back[p]), bets: [0, 0], reach: up.reachAfter(i).map((r) => without(r, card)), board: [...up.board, card] };
    }
    const r = await this.ask({ op: "node", steps }).catch(() => null);
    if (!r) return null;
    const p = r.player;
    const acts = r.acts.map((a) => ({ ...a, allin: (a.to !== undefined && a.to >= from.bets[p] + from.stacks[p] - 0.011) || undefined }));
    return new NodeView({ ...from, player: p, acts, street: from.board.length - 2, hands: new Map(r.hands.map(([c, , freq, ev]) => [c, { freq, ev }])), source: "live", exploit: this.exploit });
  }
}

export function solveBook(spot, { signal, read, waited } = {}) {
  clearTimeout(idle);
  const run = chain.then(async () => {
    while (!signal?.aborted && (solving() || (!waited && resting()))) await sleep(150);
    if (signal?.aborted) throw stopped();
    worker ??= start({}, () => (worker = null));
    const w = worker;
    await w.ready;
    const turn = spot.board.length === 4;
    const quit = () => w.stop();
    signal?.addEventListener("abort", quit, { once: true });
    try {
      const info = await w.call({
        op: "solveTo", board: spot.board.map(name).join(""), pot: spot.pot, stack: spot.stacks, ranges: spot.ranges.map(list), rake: spot.rake,
        sizes: spot.sizes || (turn ? TURN : undefined), allinSpr: turn ? undefined : LATE.river.allinSpr, target: spot.target || (turn ? 0.012 : 0.004), maxMs: spot.maxMs || (turn ? 15000 : 4000), maxMb: 700,
      });
      if (signal?.aborted) throw stopped();
      return await read(new Book(spot, info, w.call));
    } catch (e) {
      throw signal?.aborted ? stopped() : e;
    } finally {
      signal?.removeEventListener("abort", quit);
    }
  });
  chain = run.catch(() => {}).then(() => {
    clearTimeout(idle);
    idle = setTimeout(() => (worker?.end(), (worker = null)), 30000);
    idle?.unref?.();
  });
  return run;
}
