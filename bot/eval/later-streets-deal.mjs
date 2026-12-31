// How many turn and river questions Practice can deal from stored flops, and how many it does deal. Solves nothing.   Plan: LATER-STREETS.md, "The simplest alternative"
//   nice node bot/eval/later-streets-deal.mjs
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
const web = new URL("../../trainer/", import.meta.url);
globalThis.pokeyAllSpots = false; // the setting every player begins with
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { install, rng, stopWorkers } = await import(new URL("test/core/shim.mjs", web));
install({ library: "bare" });
Math.random = rng(3012);
const load = (f) => import(new URL("web/js/" + f, web));
const D = await load("drills.js");
const { dealer } = await load("mix.js");
const { MATCHUPS, byShare, canon } = await load("flop-pool.js");
const { Tree } = await load("tree.js");
const { COMBOS, name, parse } = await load("cards.js");
const { RARE } = await load("model.js");
await D.flopsIn;
await D.bigReady();
const sum = (l) => l.reduce((a, b) => a + b, 0);
const pr = D.profile([]);
const pct = (x) => (100 * x).toFixed(1) + "%";

/* what Practice deals: "Both", a new player, with every kind of spot ready */
const N = 2000;
const got = {};
let after = 0;
for (let run = 0; run < N / 100; run++) {
  const deal = dealer();
  for (let i = 0; i < 100; i++) {
    const post = deal.wantsPost(pr);
    const d = post ? deal.after(pr, D.DRILLS.filter((x) => x.street)) : deal.before(pr, D.DRILLS.filter((x) => !x.street));
    const street = d.plan?.street ? d.plan.street[Math.floor(Math.random() * d.plan.street.length)] : d.street;
    if (post) after++;
    got[street] = (got[street] || 0) + 1;
    deal.note({ ...d, street });
  }
}
console.log(`${N} spots of a new player: before the flop ${pct((N - after) / N)}, flop ${pct(got[1] / N)}, turn ${pct(got[2] / N)}, river ${pct(got[3] / N)}. Of those after the flop ${pct((got[2] + got[3]) / after)} are turns or rivers.`);

/* how soon a board comes back */
const ids = D.DRILLS.filter((d) => d.street > 1 && !d.multi).map((d) => d.id);
const key = (b) => canon(b.slice(0, 6)) + canon(b);
for (const id of ids) console.log(id.padEnd(14), new Set(D.stored(id).map((e) => e.id)).size, "stored flops");
const share = (e) => MATCHUPS.find((m) => m.pot_type === e.pot_type && String(m.seats) === String(e.seats))?.w ?? 0.5;
for (const rule of ["any turn, as until 30 December", "a turn not had before, as now"]) {
const [again, flopAgain] = [[], []];
for (let run = 0; run < 20; run++) {
  const [was, seen, flops] = [new Set(), new Set(), []];
  let [n, m] = [0, 0];
  for (let i = 0; i < 1000; i++) {
    const l = D.stored(ids[i % ids.length]);
    const fresh = D.unseen(l, flops);
    const by = Object.values(Object.groupBy(l, (e) => e.match));
    let t = Math.random() * sum(by.map((g) => Math.sqrt(share(g[0]))));
    const g = by.find((x) => (t -= Math.sqrt(share(x[0]))) < 0) || by.at(-1);
    const e = byShare(g, { fresh });
    const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !parse(e.board).includes(c));
    const news = rule[2] === "t" ? deck.filter((c) => !was.has(key(e.board + name(c)))) : [];
    const from = news.length ? news : deck;
    const k = key(e.board + name(from[Math.floor(Math.random() * from.length)]));
    if (was.has(k)) n++;
    if (seen.has(canon(e.board))) m++;
    was.add(k), seen.add(canon(e.board)), flops.push(e.board);
  }
  again.push(n / 1000), flopAgain.push(m / 1000);
}
console.log(`1,000 turn and river questions in a row, 20 times, ${rule}: the same flop and turn as before ${pct(sum(again) / 20)} (at most ${pct(Math.max(...again))}), the same flop with any turn ${pct(sum(flopAgain) / 20)}`);
}
if (process.argv[2] === "short") { await stopWorkers(); process.exit(0); }

/* how many there are */
const all = new Map(ids.flatMap((id) => D.stored(id)).map((e) => [e.id, e]));
let [spots, lines, turns, hands, rivers] = [0, 0, 0, 0, 0];
for (const e of all.values()) {
  const b = fs.readFileSync(new URL(`web/data/flops/${e.id}.bin`, web));
  const r = b[0] === 0x1f ? gunzipSync(b) : b;
  const t = new Tree(r.buffer.slice(r.byteOffset, r.byteOffset + r.length));
  const deck = [...Map.groupBy(t.deck(t.board), (c) => key(e.board + name(c))).values()].map((l) => l[0]);
  const walk = async (steps) => {
    const v = await t.node(steps);
    for (let i = 0; i < v.acts.length; i++) {
      if (v.mix[i] < RARE) continue;
      const next = v.next(i);
      if (next === "node" && t.has([...steps, i])) await walk([...steps, i]);
      if (next !== "card") continue;
      lines++;
      const reach = v.reachAfter(i);
      for (const c of deck) {
        turns++;
        rivers += 48;
        for (const p of [0, 1]) {
          const top = Math.max(...reach[p]);
          reach[p].forEach((w, k) => { if (w > 0.06 * top && !COMBOS[k].includes(c)) hands++; });
        }
      }
    }
  };
  await walk([]);
  spots++;
}
console.log(`${spots} stored flops of the sure pots, ${lines} ways to a turn, ${turns.toLocaleString("en")} turns up to suits, about ${(rivers / 1e6).toFixed(1)} million rivers; ${(hands / 1e6).toFixed(1)} million questions at the first decision of a player on the turn alone`);

/* where grades are missing: the table and own hands */
const every = new Map();
for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) { const k = canon([a, b, c].map(name).join("")); every.set(k, (every.get(k) || 0) + 1); }
const pots = Object.groupBy(D.flops(), (e) => e.match);
console.log(`different flops: ${every.size}. Of the flops real cards bring, stored:`);
for (const m of ["btn-bb", "co-bb", "hj-bb", "utg-bb", "sb-bb", "co-btn", "btn-sb", "btn-bb3", "co-btn3"]) console.log(" ", m.padEnd(8), String(pots[m]?.length || 0).padStart(4), pct(sum([...new Set((pots[m] || []).map((e) => canon(e.board)))].map((k) => every.get(k))) / 22100));
await stopWorkers();
process.exit(0);
