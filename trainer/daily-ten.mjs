// The daily challenge: ten hands for each day, the same for everybody, written some weeks ahead into web/data/day/, which web/js/daily-view.js reads.
//   node daily-ten.mjs [DAYS] [FIRST DAY]    adds the days that are missing, DAYS (42) from today or from FIRST DAY (YYYY-MM-DD) on. Stop it at any time: it goes on with the next missing day
//   node daily-ten.mjs check                 opens every day from today on as the app does and says which hands it would leave out now. Run it when flops, charts or grading have changed
//
// A day that is written never changes: somebody may have played it. Days more than a week old are removed. What a hand may be is asked of the app's own code (challenge-deal.js).
// Turns and rivers are solved to half the distance the app goes to, then again to a fifth, and a hand is taken only when both give it the same grades. The first of the two goes into the file, in
// the form of late-ready.js, so that nothing is solved on the player's device.
import fs from "node:fs";
import { install, nested, rng, stopWorkers, workers } from "./test/core/shim.mjs";

globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const T = await import("./web/js/tree.js");
const P = await import("./web/js/flop-pool.js");
const R = await import("./web/js/late-ready.js");
const C = await import("./web/js/challenge.js");
const D = await import("./web/js/challenge-deal.js");
const { flopsIn } = await import("./web/js/drills.js");
const { day, sum } = await import("./web/js/util.js");
const { preflop } = await import("./web/js/engine.js");

const DIR = new URL("./web/data/day/", import.meta.url);
const at = (d) => new URL(`${d}.json`, DIR);
const after = (d, n) => { const [y, m, x] = d.split("-").map(Number); return day(new Date(y, m - 1, x + n, 12).getTime()); };
const read = (d) => JSON.parse(fs.readFileSync(at(d), "utf8"));
const written = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map((f) => f.slice(0, 10)).sort() : []);
const LIVE = structuredClone(T.LATE);
const finer = (by) => { for (const k of ["turn", "river"]) Object.assign(T.LATE[k], { target: LIVE[k].target / by, maxMs: 120000 }); };
const stepsOf = (k) => k.split("|")[1].split(".").filter(Boolean).map((x) => (/^\d+$/.test(x) ? +x : x));
const isLate = (h) => h.k.startsWith("f:") && /\.?[2-9TJQKA][shdc]/.test(h.k.split("|")[1]);

/** The parts of a street that a decision needs: the way to it, and with `all` everything after it. As in late-pack.mjs. */
function part(tree, root, to, all) {
  const key = root.join(".");
  const rel = to.slice(root.length);
  const nodes = [];
  for (const [k, v] of tree.cache) {
    if (k !== key && !k.startsWith(`${key}.`)) continue;
    const s = k === key ? [] : k.slice(key.length + 1).split(".");
    if (s.some((x) => /[cdhs]/.test(x))) continue;
    const l = s.map(Number);
    const before = l.length <= rel.length && l.every((x, i) => x === rel[i]);
    const behind = all && l.length > rel.length && rel.every((x, i) => x === l[i]);
    if (before || behind) nodes.push({ s: l, player: v.player, acts: v.acts.map(({ t, to }) => (to === undefined ? { t } : { t, to })), hands: v.hands });
  }
  nodes.sort((a, b) => a.s.length - b.s.length);
  const v = tree.cache.get(key);
  return { k: key, ...R.packStreet({ exploit: v.exploit, value: v.value, sum: v.reach.map((r) => sum(Array.from(r))), nodes }) };
}
/** The streets of a turn or river hand out of the tree it was dealt from. */
function streetsOf(tree, h) {
  const steps = stepsOf(h.k);
  const roots = steps.flatMap((s, i) => (typeof s === "string" ? [steps.slice(0, i + 1)] : []));
  return roots.map((root, i) => part(tree, root, roots[i + 1] ? roots[i + 1].slice(0, -1) : steps, i === roots.length - 1));
}
const bookOf = async (h) => P.openBook(await P.flopOf(h.k.split("|")[0]));
const solves = () => workers.reduce((n, w) => n + w.sent.filter((m) => m.req?.op === "solveTo").length, 0);
/** Opens a hand from nothing but what is stored, or with `streets` null by solving it. Null also where something had to be solved although streets were given. */
async function again(h, streets) {
  if (isLate(h)) {
    const tree = await bookOf(h);
    tree.cache.clear();
    tree.given = undefined;
  }
  const n = solves();
  const d = await D.openHand(h, streets ? { streets: streets.map(R.readStreet) } : {});
  if (streets && solves() > n) return console.log(`${h.k}: what is stored was not enough, it was solved again`), null;
  return d;
}

async function make(d, had) {
  Math.random = rng([...d].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, 7));
  const hands = [];
  const streets = {};
  const so = D.dealing();
  so.flops.push(...had.flops);
  for (const street of D.MAKE.all) {
    let kept = null;
    const x = await D.dealOne("all", street, so, { last: async (y) => {
      kept = null;
      const h = D.handOf(y);
      if (!C.isHand(h) || had.hands.has(h.k + h.c)) return false;
      if (isLate(h)) {
        kept = streetsOf(await bookOf(h), h);
        finer(5);
        const sure = await again(h, null);
        finer(2);
        if (!sure) return console.log(`${d}: ${h.k} is not the same when solved more finely`), false;
      }
      return !!(await again(h, kept));
    } });
    if (!x) throw new Error(`${d}: not enough hands`);
    const h = D.handOf(x);
    if (kept) streets[hands.length] = kept;
    hands.push(h);
    had.hands.add(h.k + h.c);
    if (x.flop) had.flops.push(x.flop);
  }
  return `{"v":1,"day":"${d}","code":${JSON.stringify(C.pack({ what: "all", hands }))},"streets":{${Object.entries(streets).map(([q, l]) => `\n"${q}":${JSON.stringify(l)}`).join(",")}}}\n`;
}

await preflop([]);
await flopsIn;
const [, , a1, a2] = process.argv;
let bad = 0;
if (a1 === "check") {
  for (const d of written().filter((x) => x >= day())) {
    const x = read(d);
    for (const [q, h] of C.unpack(x.code).hands.entries()) if (!(await again(h, x.streets[q]))) bad++, console.log(`${d}, hand ${q + 1}: left out now (${h.k})`);
  }
  console.log(`${written().filter((x) => x >= day()).length} days looked at, ${bad} hands left out`);
} else {
  finer(2);
  fs.mkdirSync(DIR, { recursive: true });
  for (const d of written()) if (d < after(day(), -7)) fs.rmSync(at(d));
  const had = { hands: new Set(), flops: [] };
  for (const d of written()) for (const h of C.unpack(read(d).code).hands) had.hands.add(h.k + h.c);
  const list = () => fs.writeFileSync(new URL("index.json", DIR), `{"days":${JSON.stringify(written())}}\n`);
  for (let i = 0; i < (Number(a1) || 42); i++) {
    const d = after(a2 || day(), i);
    if (fs.existsSync(at(d))) continue;
    const t = Date.now();
    const text = await make(d, had);
    fs.writeFileSync(at(d), text);
    list();
    console.log(`${d}: ${(text.length / 1000).toFixed(0)} kB, ${((Date.now() - t) / 1000).toFixed(0)} s`);
  }
  list();
}
await stopWorkers();
process.exit(bad ? 1 : 0);
