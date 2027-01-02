// The marks of TSOLVER-STANDARD.md (with the small slip), for measuring the choosing before web/js/tsolver.js is there. In the app they come from that file alone.
//   spots() -> [{name, seat, bb, line, hands: 169 x {marks: {fold, call, raise: true | false | null}, slip: kinds that are a small slip}}]
import fs from "node:fs";
import { C, charts } from "../call-sources/charts.mjs";
const DATA = `${process.argv[2]}/deep-runs/call-sources-2027-01-01/tsolver/`;
const KIND = (t) => (t === "f" ? "fold" : t === "c" ? "call" : "raise");
export const SEATS = ["UTG", "HJ", "CO", "BTN"];
export function spots() {
  const chart = JSON.parse(fs.readFileSync(DATA + "chart-nl500.json")).spots;
  const raises = JSON.parse(fs.readFileSync(DATA + "raises.json"));
  const opens = JSON.parse(fs.readFileSync(new URL("../../../trainer/web/data/close-opens.json", import.meta.url))).marks;
  const f = (n) => Array(n).fill("f");
  return [0, 1].flatMap((bb) => SEATS.map((seat, i) => {
    const line = bb ? [...f(i), "r2.5", ...f(4 - i)] : f(i);
    const q = chart[line.join(" ")];
    const g = bb ? charts.gtopen(line)?.rows : null;
    const kinds = [...new Set(q.acts.map(KIND))];
    const hands = Array.from({ length: 169 }, (_, k) => {
      const h = C.className(k);
      const m = q.mix[h];
      if (!m) return null;
      const p = Object.fromEntries(kinds.map((x) => [x, 0]));
      q.acts.forEach((t, j) => (p[KIND(t)] += m[j]));
      const fav = kinds.reduce((a, b) => (p[b] > p[a] ? b : a));
      const marks = Object.fromEntries(kinds.map((x) => [x, p[x] >= 0.15 ? true : p[x] <= 0.03 ? false : null]));
      const slip = [];
      const hot = bb ? "call" : "raise";
      const v = bb ? raises.grades[seat][h]?.value : opens[5 - i]?.[h]?.[1];
      if (v !== undefined) for (const x of kinds) if (marks[x] === false && ((x === "fold" && fav === hot) || (x === hot && fav === "fold"))) {
        const lost = fav === hot ? v : -v;
        if (lost < 0) marks[x] = null;
        else if (lost < 0.05) slip.push(x);
      }
      const o = g?.[k];
      if (o) {
        const at = { fold: 0, call: 1, raise: 2 };
        const far = kinds.some((x) => Math.abs(o[at[x]] - p[x]) >= 0.5);
        for (const x of kinds) if (far || (marks[x] === true && o[at[x]] < 0.15) || (marks[x] === false && o[at[x]] >= 0.15)) marks[x] = null;
      }
      return Object.values(marks).includes(true) && Object.values(marks).includes(false) ? { marks, slip: slip.filter((x) => marks[x] === false) } : null;
    });
    return { name: bb ? `BB against ${seat}` : `first in ${seat}`, seat, bb: !!bb, line, kinds, hands };
  }));
}
