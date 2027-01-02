// What 600 questions look like, first in and for the big blind: by the new choosing (web/js/choose.js) on TSolver's marks, and as cards fall. Nothing is solved, nothing is written.
//   nice -n 15 node bot/eval/choosing/deal.mjs /path/to/bot/data
import { SEATS, spots } from "./marks.mjs";
const at = (f) => import(new URL(`../../../trainer/web/js/${f}`, import.meta.url));
const [C, H, N] = await Promise.all(["cards.js", "habits.js", "choose.js"].map(at));
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** lookOf() of habits.js from marks that are given. */
function look(s, k, { marks, slip }) {
  const d = { street: 0, board: [], hero: { cards: C.COMBOS[C.classCombos(k)[0]], seat: 0 }, acts: s.kinds.map((x) => ({ t: { fold: "f", call: "c", raise: "r" }[x], to: 9 })), toCall: 1, raiser: false, line: s.line, seats: Array(6).fill({}), view: { raises: s.bb ? 1 : 0 } };
  const say = H.sayings(d);
  const right = s.kinds.filter((x) => marks[x] === true);
  const wrong = say.filter((x) => marks[x.kind] === false).length;
  return { marks, slip: slip.length > 0, say, best: right.find((x) => x !== "fold") && !right.includes("fold") ? right[0] : right[0], clear: true, hard: 2 * wrong >= say.length, trivial: !wrong, plain: marks[say[0].kind] === true };
}
const pages = spots().map((s) => ({ ...s, key: s.name, to: s.bb ? 2.5 : 0, hands: s.hands.map((h, k) => h && look(s, k, h)) }));
function report(name, l) {
  const ok = (f) => { const m = l.filter((x) => typeof x.l.marks[f(x)] === "boolean"); return `${Math.round((100 * m.filter((x) => x.l.marks[f(x)]).length) / m.length)}%`; };
  const last = new Map();
  const gaps = l.flatMap((x, i) => { const id = x.page.key + x.k; const g = last.has(id) ? [i - last.get(id)] : []; last.set(id, i); return g; }).sort((a, b) => a - b);
  console.log(`\n${name}\n  right: ${[0, 1, 2].map((i) => `${l[0].l.say[i].id} ${ok((x) => x.l.say[i].kind)}`).join(", ")}, ${["fold", "call", "raise"].map((k) => `always ${k} ${ok((x) => (k === "call" && !x.page.bb ? "raise" : k))}`).join(", ")}; the seat's commonest answer ${ok((x) => x.page.top)}`);
  console.log(`  no simple player wrong ${Math.round((100 * l.filter((x) => x.l.trivial).length) / l.length)}%; different questions ${last.size}; again after ${gaps[0] ?? "-"} at the least, ${gaps[gaps.length >> 1] ?? "-"} in the middle; only a small slip ${Math.round((100 * l.filter((x) => x.l.slip).length) / l.length)}%`);
  for (const p of new Set(l.map((x) => x.page))) { const m = l.filter((x) => x.page === p); console.log(`    ${p.name.padEnd(16)} ${String(m.length).padStart(3)}  looks wrong ${Math.round((100 * m.filter((x) => !x.l.plain).length) / m.length)}%  answers ${p.kinds.map((k) => `${k} ${Math.round((100 * m.filter((x) => x.l.best === k).length) / m.length)}`).join(" ")}`); }
}
/** Questions as the app would ask them; `part`: how many of the whole are first in (1, 0, or the mix of Endless). */
const run = (level, part, n = 600) => {
  const past = [], out = [];
  for (let i = 0; i < n; i++) {
    const first = rnd() < part;
    const q = N.nextPre(pages.filter((p) => p.bb !== first), { level, hard: level === "hard", past: past.slice(-300), rnd });
    past.push(`${q.page.key}:${q.k}`);
    out.push({ ...q, l: q.page.hands[q.k] });
  }
  return out;
};
/** The most often one hard hand first in comes within any 300 questions in a row. */
const most = (l, kind = "trap") => Math.max(0, ...l.map((_, i) => { const m = {}; for (const x of l.slice(i, i + 300)) if (x.kind === kind && !x.page.bb) m[x.page.key + x.k] = (m[x.page.key + x.k] || 0) + 1; return Math.max(0, ...Object.values(m)); }));
const tops = (l) => { for (const p of new Set(l.map((x) => x.page))) { const m = l.filter((x) => x.page === p); p.top = [...p.kinds].sort((a, b) => m.filter((x) => x.l.best === b).length - m.filter((x) => x.l.best === a).length)[0]; } return l; };
const falls = (list, n = 600) => { const all = list.flatMap((page) => page.hands.flatMap((l, k) => (l ? Array(k % 14 === 0 ? 3 : C.className(k).endsWith("s") ? 2 : 6).fill({ page, k, l }) : []))); return Array.from({ length: n }, () => all[Math.floor(rnd() * all.length)]); };
for (const [name, list, part] of [["FIRST IN", pages.filter((p) => !p.bb), 1], ["BIG BLIND", pages.filter((p) => p.bb), 0], ["BOTH, ONE TO TWO", pages, 1 / 3]]) {
  const q = N.sorted(list);
  console.log(`\n${name}: ${list.map((p) => `${p.name} ${N.KINDS.map((k) => q.filter((x) => x.page === p && x.kind === k).length).join("/")}`).join(", ")}   (${N.KINDS.join("/")}); hard ones that cost more than a slip: ${list.map((p) => q.filter((x) => x.page === p && x.kind === "trap" && !x.l.slip).length).join(", ")}`);
  if (part === 1 || part === 0) report(`${name}, as cards fall`, tops(falls(list)));
  for (const level of [1, 2, 3, "hard"]) { const l = tops(run(level, part)); report(`${name}, chosen, level ${level}`, l); if (part) console.log(`    one hard hand first in at most ${most(l)} times within 300, one at an edge ${most(l, "edge")}`); }
}
process.exit(0);
