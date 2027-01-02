// Which flops of the small 3-bet pots to solve and grade next, so that no habit gets more than 65% there (fairIn in choose-flop.js).
//   node bot/eval/choosing/next-flops.mjs
// An estimate: a flop that is not graded yet in a pot is taken to ask there what it asks in the larger pots that are like it. It solves nothing and changes nothing.
import fs from "node:fs";
const at = (f) => new URL(`../../../trainer/${f}`, import.meta.url);
const { fairIn } = await import(at("web/js/choose-flop.js"));
const book = JSON.parse(fs.readFileSync(at("web/data/flop-choice.json"))).drills["3bet-pots"];
const LIKE = { "co-sb3": ["btn-sb3", "co-bb3", "btn-bb3"], "utg-sb3": ["btn-sb3", "co-bb3", "btn-bb3"], "utg-bb3": ["co-bb3", "btn-bb3", "btn-sb3"] };
const has = (pot, b) => [0, 1].map((p) => book.flops[`${pot}-${b}${p}`] || "");
const boards = (pot) => [...new Set(Object.keys(book.flops).filter((k) => k.startsWith(pot + "-")).map((k) => k.slice(pot.length + 1, -1)))];
const state = (pot, more) => fairIn({ types: book.types, flops: { ...book.flops, ...Object.fromEntries(more.flatMap(([b, l]) => l.flatMap((x, p) => (x ? [[`${pot}-${b}${p}`, x]] : [])))) } })[pot];
const through = (pot, more) => state(pot, more).facing;
const says = (x) => `${(100 * x.facing).toFixed(0)}% facing a bet${x.without ? ", questions without a bet left out" : ""}, ${x.out ? "not dealt" : "dealt"}`;
for (const [pot, like] of Object.entries(LIKE)) {
  const mine = boards(pot);
  const free = new Map(like.toReversed().flatMap((o) => boards(o).filter((b) => !mine.includes(b)).map((b) => [b, [o, has(o, b)]])));
  console.log(`${pot}: graded ${mine.join(" ")}, best habit ${says(state(pot, []))}, ${free.size} to choose from`);
  // How far the guess can be trusted: what the graded flops ask here, and how much of it the same flop asks in the pots like it.
  for (const b of mine) for (const o of like) if (has(o, b).join("")) { const [a, c] = [has(pot, b), has(o, b)]; const same = a.map((x, p) => [...x].filter((l) => c[p].includes(l)).length); console.log(`   check ${b}: ${a.map((x) => x.length)} kinds here, ${same} of them also in ${o} (${c.map((x) => x.length)})`); }
  const got = [];
  let under = 0;
  while (got.length < 10 && free.size) {
    const [b, v] = [...free].map(([b, [, l]]) => [b, through(pot, [...got, [b, l]])]).sort((x, y) => x[1] - y[1])[0];
    got.push([b, free.get(b)[1]]);
    console.log(`   ${got.length}. ${b} (as in ${free.get(b)[0]}): ${says(state(pot, got))}`);
    free.delete(b);
    if (!state(pot, got).out) under ||= got.length;
  }
  // The same number of flops without choosing them, two hundred times.
  const rest = [...new Map(like.toReversed().flatMap((o) => boards(o).filter((b) => !mine.includes(b)).map((b) => [b, has(o, b)])))];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of [1, 2, 3, 4, 6, 8, 12]) {
    let ok = 0;
    for (let i = 0; i < 200; i++) { const l = rest.map((x) => [rnd(), x]).sort((a, c) => a[0] - c[0]).slice(0, n).map((x) => x[1]); ok += !state(pot, l).out; }
    console.log(`   any ${n} more: dealt in ${ok / 2}% of draws`);
  }
  console.log(`   chosen in this order, dealt from ${under || "none"} on`);
}
