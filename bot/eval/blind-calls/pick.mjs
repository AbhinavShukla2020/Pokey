// The flops of BLIND-CALLS-PLAN.md, drawn once by chance: node pick.mjs   writes test.json, never over one that exists. Solves nothing.
// Stored three-size flops, drawn by their share of all flops, without what was solved with other ranges, sizes or programs before (USED, whatever the suits).
// Two lists for each pot: `fits`, flops with two cards or more of one suit or a pair (at most 0.62 of the full tables), and `rainbow`, three suits and no pair, which this Mac cannot hold.
import fs from "node:fs";
const web = new URL("../../../trainer/", import.meta.url);
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { rng } = await import(new URL("test/core/shim.mjs", web));
const { canon } = await import(new URL("web/js/flop-pool.js", web));
const SEED = 20270107, EACH = 12, POTS = ["utg-bb", "hj-bb", "co-bb", "btn-bb"];
const to = new URL("test.json", import.meta.url);
if (fs.existsSync(to)) throw new Error("drawn already");
// Out of the documents themselves, so that none is forgotten by hand: every flop named in them.
const DOCS = ["pot-trust.md", "pot-trust-plan.md", "pot-trust/counts.txt", "pot-trust/six.txt", "pot-trust/first-half.txt", "SIZE-FLOP.md", "SIZE-RIVER.md", "OUTSIDE-CHECK.md", "OUTSIDE-SUMMARY.md", "RANGES-3BB-EXACT.md"];
const used = new Set(DOCS.flatMap((f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8").match(/\b(?:[2-9TJQKA][cdhs]){3}\b/g) || []).map(canon));
const random = rng(SEED);
const index = JSON.parse(fs.readFileSync(new URL("web/data/flops/index.json", web), "utf8"));
const out = { seed: SEED, used: used.size, pots: {} };
for (const pot of POTS) {
  const p = index.pots.find((x) => x.same.match === pot);
  const at = (k) => p.own.indexOf(k);
  const all = p.flops.map((r) => ({ f: r[at("board")], w: r[at("w")] || 0 })).filter((x) => x.w > 0);
  const free = all.filter((x) => !used.has(canon(x.f)));
  const hard = (f) => new Set([f[1], f[3], f[5]]).size === 3 && new Set([f[0], f[2], f[4]]).size === 3;
  const draw = (l) => {
    const got = [];
    while (got.length < EACH && l.length) {
      let t = random() * l.reduce((a, x) => a + x.w, 0);
      const x = l.find((y) => (t -= y.w) < 0) || l.at(-1);
      got.push(x.f);
      l = l.filter((y) => y !== x);
    }
    return got;
  };
  const share = (l) => l.reduce((a, x) => a + x.w, 0);
  out.pots[pot] = { stored: all.length, free: free.length, rainbowShare: +(share(all.filter((x) => hard(x.f))) / share(all)).toFixed(3), fits: draw(free.filter((x) => !hard(x.f))), rainbow: draw(free.filter((x) => hard(x.f))) };
}
fs.writeFileSync(to, JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify(out, null, 1));
