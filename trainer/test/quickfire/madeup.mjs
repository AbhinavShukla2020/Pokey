// A made-up flop in the library's file format, for tests only: the numbers follow simple rules, not a
// solver. It lets the "which hand bets more" game be tested before real flops with clear gaps exist.
import { COMBOS, parse, read } from "../../web/js/cards.js";

/** The sizes of the stored library: the app shows no flop that was solved with fewer. */
const betting = { bet: [[0.33, 0.75], [0.5, 1], [0.75]], raise: [[0.75], [0.75], [0.75]] };
export const ID = "test-flop";
export function madeUp(boardText = "Qh7h2c") {
  const board = parse(boardText);
  const live = COMBOS.map((_, c) => c).filter((c) => !COMBOS[c].some((x) => board.includes(x)) && (COMBOS[c][0] * 7 + COMBOS[c][1]) % 3 === 0);
  const hands = [live, live];
  const weights = hands.map((l) => l.map((c) => (c % 5 ? 1000 : 40)));
  const nodes = [
    { s: [], p: 0, acts: [{ t: "x" }, { t: "b", to: 1.8 }] },
    { s: [0], p: 1, acts: [{ t: "x" }, { t: "b", to: 1.8 }, { t: "b", to: 4.1 }] },
    { s: [1], p: 1, acts: [{ t: "f" }, { t: "c" }, { t: "r", to: 7 }] },
  ];
  const parts = [];
  let off = 0;
  for (const n of nodes) {
    const na = n.acts.length;
    const f = new Uint8Array(na * live.length);
    const e = new DataView(new ArrayBuffer(na * live.length * 2));
    live.forEach((c, i) => {
      const g = read(COMBOS[c], board).group;
      const up = [30, 90, 10, 20, 85, 95, 98, 98, 60][g] / 100;
      const gain = (up - 0.5) * 2 + (c % 7 === 0 ? -2.5 : 0); // some hands have values that disagree: never to be asked
      const fr = na === 2 ? [1 - up, up] : n.s[0] === 1 ? [g < 2 ? 1 - up : 0, g < 2 ? 0 : 1 - up, up] : [1 - up, up * 0.7, up * 0.3];
      const ev = na === 2 ? [g, g + gain] : n.s[0] === 1 ? [0, g < 2 ? -1 : 0, gain] : [g, g + gain, g + gain - 0.1];
      fr.forEach((x, a) => (f[a * live.length + i] = Math.round(x * 200)));
      ev.forEach((x, a) => e.setInt16((a * live.length + i) * 2, Math.round(x * 100), true));
    });
    n.off = off;
    off += f.length + e.byteLength;
    parts.push(f, new Uint8Array(e.buffer));
  }
  const head = Buffer.from(JSON.stringify({ id: ID, board: boardText, pot: 5.5, stack: 97.5, betting, exploit: 0.003, hands, weights, nodes }));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  return Buffer.concat([len, head, ...parts]);
}
export const entry = { id: ID, match: "btn-bb", who: "BTN vs BB", pot_type: "raised pot", seats: [1, 5], board: "Qh7h2c", pot: 5.5, stack: 97.5, betting };
