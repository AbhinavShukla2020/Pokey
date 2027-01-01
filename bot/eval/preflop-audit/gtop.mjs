// A saved six-seat solution of GTOpen's Preflop Lab (.gtop), read straight from the file: no server, nothing solved. For comparison only, nothing of it goes into the app.
//
//   openGtop(file) -> {at(line)}      at: the decision after a line of six seats and 100 bb, by kinds of action ("f", "c" or "x", a raise of any size, "a"), or null:
//                                     {q(k): [fold, check or call, raise] of class k, or null where nobody has it there, reach(k): how often class k gets there}
//
// The file: a line of settings, then twice a number and as many 32-bit floats, regrets and added-up strategies, 169 for each action of each decision, in the order in which the tree is walked. The tree is built
// here from the rules in ../GTOPEN-PRE.md. openGtop() refuses a file whose numbers do not fit that tree: 17,557 decisions with 37,760 actions.
import fs from "node:fs";
const STACK = 100;
const place = (s) => (s >= 4 ? s - 4 : s + 2); // in the order after the flop
const key = (t) => (t === "f" ? "f" : t === "c" || t === "x" ? "c" : "r");

function tree() {
  const at = new Map();
  let rows = 0;
  const go = (line, { put, live, bet, ups, who, todo }) => {
    if (live.filter(Boolean).length === 1 || !todo.length) return;
    const s = todo[0];
    const acts = [];
    if (bet > put[s]) acts.push("f");
    if (bet <= put[s] || ups || s >= 4) acts.push("c"); // the first four seats do not limp
    let to = 0;
    if (ups < 5 && bet < STACK) {
      if (!ups) to = (s >= 4 ? 3 : 2.5) + 1.2 * live.filter((x, i) => x && i !== 5 && put[i] >= 1).length;
      else {
        const callers = live.filter((x, i) => x && i !== who && i !== s && Math.abs(put[i] - bet) < 1e-9).length;
        const last = place(s) > place(who);
        to = bet * ((ups === 1 ? (last ? 3 : 4) : last ? 2.2 : 2.4) + 0.9 * callers);
      }
      if (to >= 0.4 * STACK - 1e-9 || ups === 4) to = STACK;
      acts.push("r");
    }
    at.set(line, { row: rows, acts });
    rows += acts.length;
    for (const a of acts) {
      const n = { put: [...put], live: [...live], bet, ups, who, todo: todo.slice(1) };
      if (a === "f") n.live[s] = false;
      else if (a === "c") n.put[s] = bet;
      else {
        Object.assign(n, { bet: to, ups: ups + 1, who: s });
        n.put[s] = to;
        n.todo = [1, 2, 3, 4, 5].map((i) => (s + i) % 6).filter((i) => live[i] && put[i] < STACK);
      }
      go(line + a, n);
    }
  };
  go("", { put: [0, 0, 0, 0, 0.5, 1], live: Array(6).fill(true), bet: 1, ups: 0, who: -1, todo: [0, 1, 2, 3, 4, 5] });
  return { at, rows };
}

export function openGtop(file) {
  const b = fs.readFileSync(file);
  const from = b.indexOf(10, 12) + 1;
  const n = Number(b.readBigUInt64LE(from));
  const { at, rows } = tree();
  if (n !== 169 * rows || at.size !== 17557 || b.length !== from + 2 * (8 + 4 * n)) throw new Error("this file holds another game");
  const sums = new Float32Array(b.buffer.slice(b.byteOffset + from + 16 + 4 * n, b.byteOffset + b.length));
  const row = ({ row: r, acts }, k) => {
    const l = acts.map((_, i) => sums[(r + i) * 169 + k]);
    const t = l.reduce((x, y) => x + y, 0);
    const out = [0, 0, 0];
    if (!(t > 0)) return null;
    acts.forEach((a, i) => (out["fcr".indexOf(a)] = l[i] / t));
    return out;
  };
  return {
    at(line) {
      const l = line.map(key).join("");
      const d = at.get(l);
      if (!d) return null;
      const seat = (x) => { // who acts after x
        const out = new Set();
        let s = 0;
        for (const t of x) { while (out.has(s)) s = (s + 1) % 6; if (t === "f") out.add(s); s = (s + 1) % 6; }
        while (out.has(s)) s = (s + 1) % 6;
        return s;
      };
      const me = seat(l);
      const own = [...l].map((_, i) => i).filter((i) => seat(l.slice(0, i)) === me);
      return { acts: d.acts, q: (k) => row(d, k), reach: (k) => own.reduce((p, i) => p * (row(at.get(l.slice(0, i)), k)?.["fcr".indexOf(l[i])] ?? 0), 1) };
    },
  };
}
