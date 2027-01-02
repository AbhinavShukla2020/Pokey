// Which flops of the small 3-bet pots to solve and grade next, so that no habit gets more than 65% there (throughIn in choose-flop.js).
//   node bot/eval/choosing/next-flops.mjs
// An estimate: a flop that is not graded yet in a pot is taken to ask there what it asks in the larger pots that are like it. It solves nothing and changes nothing.
import fs from "node:fs";
const at = (f) => new URL(`../../../trainer/${f}`, import.meta.url);
const { throughIn, readType, FAIR } = await import(at("web/js/choose-flop.js"));
const book = JSON.parse(fs.readFileSync(at("web/data/flop-choice.json"))).drills["3bet-pots"];
// First to act there are only one or two kinds of question in these pots, so that side alone passes or fails by a single flop. It is left out with `facing`.
const letter = (i) => String.fromCharCode(i + (i < 57 ? 35 : 36));
const own = new Set(book.types.flatMap(([t], i) => (readType(t).facing ? [] : [letter(i)])));
const LIKE = { "co-sb3": ["btn-sb3", "co-bb3", "btn-bb3"], "utg-sb3": ["btn-sb3", "co-bb3", "btn-bb3"], "utg-bb3": ["co-bb3", "btn-bb3", "btn-sb3"] };
const has = (pot, b) => [0, 1].map((p) => book.flops[`${pot}-${b}${p}`] || "");
const boards = (pot) => [...new Set(Object.keys(book.flops).filter((k) => k.startsWith(pot + "-")).map((k) => k.slice(pot.length + 1, -1)))];
const through = (pot, more, facing = true) => {
  const all = { ...book.flops, ...Object.fromEntries(more.flatMap(([b, l]) => l.flatMap((x, p) => (x ? [[`${pot}-${b}${p}`, x]] : [])))) };
  return throughIn({ types: book.types, flops: facing ? Object.fromEntries(Object.entries(all).map(([k, x]) => [k, [...x].filter((c) => !own.has(c)).join("")])) : all })[pot];
};
for (const [pot, like] of Object.entries(LIKE)) {
  const mine = boards(pot);
  const free = new Map(like.toReversed().flatMap((o) => boards(o).filter((b) => !mine.includes(b)).map((b) => [b, [o, has(o, b)]])));
  console.log(`${pot}: graded ${mine.join(" ")}, best habit ${(100 * through(pot, [])).toFixed(0)}% facing a bet, ${(100 * through(pot, [], false)).toFixed(0)}% by the rule of the app, ${free.size} to choose from`);
  // How far the guess can be trusted: what the graded flops ask here, and how much of it the same flop asks in the pots like it.
  for (const b of mine) for (const o of like) if (has(o, b).join("")) { const [a, c] = [has(pot, b), has(o, b)]; const same = a.map((x, p) => [...x].filter((l) => c[p].includes(l)).length); console.log(`   check ${b}: ${a.map((x) => x.length)} kinds here, ${same} of them also in ${o} (${c.map((x) => x.length)})`); }
  const got = [];
  let under = 0;
  while (got.length < 10 && free.size) {
    const [b, v] = [...free].map(([b, [, l]]) => [b, through(pot, [...got, [b, l]])]).sort((x, y) => x[1] - y[1])[0];
    got.push([b, free.get(b)[1]]);
    console.log(`   ${got.length}. ${b} (as in ${free.get(b)[0]}): ${(100 * v).toFixed(0)}% facing a bet, ${(100 * through(pot, got, false)).toFixed(0)}% by the rule of the app`);
    free.delete(b);
    if (v <= FAIR) under ||= got.length;
  }
  // The same number of flops without choosing them, two hundred times.
  const rest = [...new Map(like.toReversed().flatMap((o) => boards(o).filter((b) => !mine.includes(b)).map((b) => [b, has(o, b)])))];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of [1, 2, 3, 4, 6, 8, 12]) {
    const ok = [0, 0];
    for (let i = 0; i < 200; i++) { const l = rest.map((x) => [rnd(), x]).sort((a, c) => a[0] - c[0]).slice(0, n).map((x) => x[1]); [true, false].forEach((f, k) => (ok[k] += through(pot, l, f) <= FAIR)); }
    console.log(`   any ${n} more: at 65% or under in ${ok[0] / 2}% of draws facing a bet, ${ok[1] / 2}% by the rule of the app`);
  }
  console.log(`   chosen in this order, under 65% from ${under || "none"} on`);
}
