// A made-up pot for tests with more players than any stored one: five or seven limp to a flop and check. Nothing here comes from a solver
// and nothing of it is shipped; ranges are written by hand, the play is always "check nine times in ten". What a test then solves after it
// (turns, rivers) is solved for real.
import { load } from "../tutor/app.mjs";

const C = await load("cards.js");
const P = await load("rangepicker.js");
const E = await load("study-multi-equity.js");
const TEXT = ["22-99,A2s-ATs,K8s+,Q8s+,J8s+,T8s+,97s+,86s+,75s+,65s,54s,A8o-AJo,KTo+,QTo+,JTo", "22-88,A2s-A9s,K2s+,Q5s+,J7s+,T7s+,96s+,85s+,74s+,64s+,53s+,A2o-ATo,K8o+,Q9o+,J9o+,T9o", "22-TT,A2s-AJs,K9s+,Q9s+,J9s+,T9s,98s,87s,76s,ATo-AJo,KJo+"];
const POTS = {
  5: { id: "test-limp5", players: 6, seats: [0, 1, 2, 3, 5], line: ["c", "c", "f", "c", "c", "x"], title: "UTG, HJ and BTN limp, SB calls, BB checks" },
  7: { id: "test-limp7", players: 8, seats: [0, 1, 2, 3, 4, 5, 7], line: ["c", "c", "c", "c", "f", "c", "c", "x"], title: "Five limp, SB calls, BB checks" },
};

/** {entry: its line in index.json, file: Buffer}. n: 5 or 7 players. */
export function crowdPot(n) {
  const about = POTS[n];
  const board = "Kd8c5h";
  const cards = C.parse(board);
  const reach = about.seats.map((_, i) => Array.from(P.parseRange(TEXT[i % 3]).range, (w, c) => (C.COMBOS[c].some((x) => cards.includes(x)) ? 0 : w)));
  const live = reach.map((_, i) => i);
  const [hands, avg] = [E.crowdHands(reach, live, cards, live, 4000), E.crowdCards(reach, live, cards)];
  hands.step(1e9);
  avg.step(1e9);
  const [by, mean] = [hands.read().by, avg.read().avg];
  const parts = [];
  let size = 0;
  const put = (b) => (parts.push(b), (size += b.length), size - b.length);
  const lists = reach.map((r) => r.flatMap((w, c) => (w > 0 ? [c] : [])));
  const ranges = lists.map((l, i) => {
    const b = Buffer.alloc(l.length * 4);
    l.forEach((c, j) => (b.writeUInt16LE(c, 2 * j), b.writeUInt16LE(Math.round(reach[i][c] * 65535), 2 * (l.length + j))));
    return { n: l.length, off: put(b) };
  });
  const pot = n;
  const nodes = live.map((p) => {
    const l = lists[p];
    const m = l.length;
    const b = Buffer.alloc(m * 9);
    l.forEach((c, j) => {
      const e = by[p].get(c) ?? 0;
      b[j] = 180;
      b[m + j] = 20;
      b.writeInt16LE(Math.round((e * pot) / 0.02), 2 * m + 2 * j);
      b.writeInt16LE(Math.round((e * pot) / 0.02), 2 * m + 2 * (m + j));
      b[8 * m + j] = Math.round(e * 200);
    });
    return { acts: [{ t: "x" }, { t: "b", to: Math.round(pot * 33) / 100 }], bets: live.map(() => 0), call: 0, eq: live.map((q) => mean[q]), in: live.map(() => 1), mix: [0.9, 0.1], odds: 0.9 ** p, off: put(b), p, pot, s: live.slice(0, p).map(() => 0), stacks: live.map(() => 99) };
  });
  const head = { ...about, board, full: 100, kind: "limped pot", match: about.id, pot, rake: [0.05, 4], solo: null, stack: 99, unit: 0.02, v: 2, worst: [0.5, 0, 0] };
  const text = Buffer.from(JSON.stringify({ ...head, streets: [{ board, chance: 1, from: null, gain: live.map(() => 0.5), iters: 0, ranges, nodes }] }));
  const top = Buffer.alloc(4);
  top.writeUInt32LE(text.length);
  return { entry: { ...head, streets: [[board, 0.5]] }, file: Buffer.concat([top, text, ...parts]) };
}
