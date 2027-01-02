// The daily challenge: ten hands for each day, the same for everybody, written some weeks ahead into web/data/day/, which web/js/daily-view.js reads.
//   node daily-ten.mjs [DAYS] [FIRST DAY]    adds the days that are missing, DAYS (42) from today or from FIRST DAY (YYYY-MM-DD) on. Stop it at any time: it goes on with the next missing day
//   node daily-ten.mjs check [FIRST DAY]     opens every day from today or from FIRST DAY on as the app does and says which hands it would leave out now. Run it when flops, charts or grading have changed
//   node daily-ten.mjs replace [FIRST DAY] [MINUTES]   deals new hands in place of just those, the others keep their place. Saved after every hand. After MINUTES it ends with code 2: there is more to do,
//                                            and the same line goes on. FIRST DAY is the day after tomorrow if not given, since somebody may be playing the days before. Works in small parts:
//                                            while node daily-ten.mjs replace DAY 8; [ $? = 2 ]; do :; done
//   node daily-ten.mjs lighter KEEP.json      a turn or river takes about 38 kB on the site, any other hand next to nothing. KEEP is {day: [numbers of the hands to leave, from 0]}; the other turns
//                                            and rivers of these days give way to flops. Only for days nobody can have played yet. Do not simply keep the smallest: those are mostly calls and
//                                            folds facing a bet, so choose such that kinds, pots, right plays and hard hands stay in their shares
//
// TSOLVER=on: by TSolver's chart before the flop (trust.js), for the days from its switch on. DAYS=<folder>: another folder than web/data/day, to get them ready beforehand.
//
// A day that is on the site is not changed: somebody may have played it. Days more than a week old are removed. What a hand may be is asked of the app's own code (challenge-deal.js).
// While only the turns and rivers of TSolver's charts have grades they are taken from the stored list, as Practice does. Of our own they are solved to half the distance the app goes to, then again to a fifth, and a hand is taken only when both give it the same grades. The first of the two goes into the file, in
// the form of late-ready.js, so that nothing is solved on the player's device.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { install, nested, rng, stopWorkers, workers } from "./test/core/shim.mjs";

globalThis.pokeyAllSpots = false;
if (process.env.TSOLVER === "on") globalThis.pokeyTsolver = "on";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const T = await import("./web/js/tree.js");
const P = await import("./web/js/flop-pool.js");
const R = await import("./web/js/late-ready.js");
const C = await import("./web/js/challenge.js");
const D = await import("./web/js/challenge-deal.js");
const { ownTree } = await import("./web/js/late-tree.js");
const { lateLine } = await import("./web/js/model.js");
const { lookOf } = await import("./web/js/habits.js");
const { flopsIn } = await import("./web/js/drills.js");
const { day, sum } = await import("./web/js/util.js");
const { preflop } = await import("./web/js/engine.js");
const { CLASS, className, combo } = await import("./web/js/cards.js");

const DIR = process.env.DAYS ? pathToFileURL(`${path.resolve(process.env.DAYS)}/`) : new URL("./web/data/day/", import.meta.url);
const at = (d) => new URL(`${d}.json`, DIR);
const after = (d, n) => { const [y, m, x] = d.split("-").map(Number); return day(new Date(y, m - 1, x + n, 12).getTime()); };
const read = (d) => JSON.parse(fs.readFileSync(at(d), "utf8"));
const written = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map((f) => f.slice(0, 10)).sort() : []);
const LIVE = structuredClone(T.LATE);
const finer = (by) => { for (const k of ["turn", "river"]) Object.assign(T.LATE[k], { target: LIVE[k].target / by, maxMs: 120000 }); };
const stepsOf = (k) => k.split("|")[1].split(".").filter(Boolean).map((x) => (/^\d+$/.test(x) ? +x : x));
/** A turn or river solved from other charts than our flops (LATE_OPENERS in trust.js)? It is in the stored list for good, and the app finds it there: nothing of it goes into the day, and it cannot be solved again here. */
const fromList = (h) => isLate(h) && !!D.chartsOf(h.d, h.k);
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
    const book = await bookOf(h);
    for (const tree of [book, ownTree(book, D.chartsOf(h.d, h.k))]) {
      tree.cache.clear();
      tree.given = undefined;
    }
  }
  const n = solves();
  if (fromList(h)) streets ??= [];
  const d = await D.openHand(h, streets ? { streets: streets.map(R.readStreet) } : {});
  if (streets && solves() > n) return console.log(`${h.k}: what is stored was not enough, it was solved again`), null;
  return d;
}

const seed = (text) => (Math.random = rng([...text].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, 7)));
/**
 * On turns and rivers every wrong play has to lose this many times what the app needs to call a seldom play wrong (lateLine). A hand near that line has no clear answer as soon as the line moves a
 * little, and the day would lose it.
 */
const ROOM = 1.5;
const isClear = (d) => C.worthOf(d).every((x) => x.cost === 0 || x.cost >= ROOM * lateLine(d.street));
// SKIP=<file>: hands before the flop that are to stay out, ["open UTG Q9s", "bb-defend BTN A5s"], for marks that are about to go; replace takes them out of the days too. The seat is the one that raises.
const SKIP = new Set(process.env.SKIP ? JSON.parse(fs.readFileSync(process.env.SKIP, "utf8")) : []);
const skipped = (h) => h.k.startsWith("pf") && SKIP.size > 0 && SKIP.has(`${h.d} ${h.d === "open" ? h.p : ["UTG", "HJ", "CO", "BTN", "SB"][h.k.split("|")[1].trim().split(/\s+/).findIndex((x) => x[0] === "r")]} ${className(CLASS[combo(...h.c)])}`);
/** One new hand of a street: {h, d, streets?}. `had`: {hands, flops} of all days. The finer solve is graded by the app's rules of today, and has to give every play the same verdict (markOf). */
async function deal(d, street, so, had) {
  let kept = null;
  const x = await D.dealOne("all", street, so, { last: async (y) => {
    kept = null;
    const h = D.handOf(y);
    if (!C.isHand(h) || had.hands.has(h.k + h.c) || skipped(h)) return false;
    if (isLate(h)) {
      if (!isClear(y)) return false;
      if (fromList(h)) return !!(await again(h));
      kept = streetsOf(await bookOf(h), h);
      finer(5);
      const sure = await again(h, null);
      finer(2);
      if (!sure || !isClear(sure)) return console.log(`${d}: ${h.k} is not the same when solved more finely`), false;
    }
    return !!(await again(h, kept));
  } });
  if (!x) throw new Error(`${d}: not enough hands`);
  const h = D.handOf(x);
  had.hands.add(h.k + h.c);
  if (x.flop) had.flops.push(x.flop);
  return { h, streets: kept };
}
const textOf = (d, hands, streets) => `{"v":1,"day":"${d}","code":${JSON.stringify(C.pack({ what: "all", hands }))},"streets":{${Object.entries(streets).map(([q, l]) => `\n"${q}":${JSON.stringify(l)}`).join(",")}}}\n`;
async function make(d, had) {
  seed(d);
  const hands = [];
  const streets = {};
  const so = D.dealing();
  so.flops.push(...had.flops);
  for (const street of D.MAKE.all) {
    const x = await deal(d, street, so, had);
    if (x.streets) streets[hands.length] = x.streets;
    hands.push(x.h);
  }
  return textOf(d, hands, streets);
}
const streetOf = (h) => (h.k.startsWith("pf") ? "pre" : ["flop", "turn", "river"][(h.k.split("|")[1].match(/[2-9TJQKA][shdc]/g) || []).length]);
/** The flops of the days around one: none of them comes again on it. */
const flopsOf = (d) => C.unpack(read(d).code).hands.flatMap((h) => (h.k.startsWith("f:") ? [h.k.split("|")[0].split(":").at(-1)] : []));
const flopsNear = (d) => written().filter((x) => x >= after(d, -14) && x <= after(d, 14)).flatMap(flopsOf);
/** New hands for those of a day that the app would leave out, or with `keep` flops for the turns and rivers whose numbers are not in it. false: `end` came before it was done. */
async function mend(d, had, end, keep) {
  const { code, streets } = read(d);
  const { hands } = C.unpack(code);
  const so = D.dealing();
  so.flops.push(...flopsNear(d));
  const out = [];
  const much = keep ? Object.keys(streets).map(Number).filter((q) => !keep.includes(q)) : [];
  for (const [q, h] of hands.entries()) {
    const x = !much.includes(q) && !skipped(h) && (await again(h, streets[q]));
    if (!x) out.push(q);
    else so.avoid.add(x.sig), (so.hards += lookOf(x).hard);
  }
  // What a grade on the river takes is still moving, so a river hand that fails gives way to a turn or a flop, whichever the day has fewer of.
  const count = (s) => hands.filter((h, q) => !out.includes(q) && streetOf(h) === s).length;
  const wants = new Map();
  for (const q of out) {
    const of = (s) => count(s) + [...wants.values()].filter((x) => x === s).length;
    const was = D.MAKE.all[q];
    wants.set(q, much.includes(q) ? "flop" : was !== "river" ? was : of("turn") < of("flop") ? "turn" : "flop");
  }
  for (const [i, q] of out.entries()) {
    if (Date.now() > end) return false;
    const t = Date.now();
    seed(`${d} ${q} ${hands[q].k}`);
    const x = await deal(d, wants.get(q), so, had);
    hands[q] = x.h;
    delete streets[q];
    if (x.streets) streets[q] = x.streets;
    // Beside it first: a stop in the middle of writing must not cost the day.
    fs.writeFileSync(at(`${d}.new`), textOf(d, hands, streets));
    fs.renameSync(at(`${d}.new`), at(d));
    console.log(`${d}, hand ${q + 1}: ${x.h.d} ${x.h.k}, ${((Date.now() - t) / 1000).toFixed(0)} s, ${out.length - i - 1} more on this day`);
  }
  return true;
}

await preflop([]);
await flopsIn;
const [, , a1, a2, a3] = process.argv;
let code = 0;
const had = { hands: new Set(), flops: [] };
// The flops of the days before rest too.
if (!["check", "replace", "lighter"].includes(a1)) for (const d of written()) if (d < (a2 || day())) had.flops.push(...flopsOf(d));
if (a1 !== "check") for (const d of written()) for (const h of C.unpack(read(d).code).hands) had.hands.add(h.k + h.c);
if (a1 === "check") {
  let bad = 0;
  for (const d of written().filter((x) => x >= (a2 || day()))) {
    const x = read(d);
    for (const [q, h] of C.unpack(x.code).hands.entries()) if (!(await again(h, x.streets[q]))) bad++, console.log(`${d}, hand ${q + 1}: left out now (${h.k})`);
  }
  console.log(`${written().filter((x) => x >= (a2 || day())).length} days looked at, ${bad} hands left out`);
  code = bad ? 1 : 0;
} else if (a1 === "replace") {
  finer(2);
  const end = Date.now() + (Number(a3) || 1e6) * 60e3;
  for (const d of written().filter((x) => x >= (a2 || after(day(), 2)))) if (Date.now() > end || !(await mend(d, had, end))) {
    code = 2;
    break;
  }
} else if (a1 === "lighter") {
  const keep = JSON.parse(fs.readFileSync(a2, "utf8"));
  if (Object.keys(keep).some((d) => d <= after(day(), 1))) throw new Error("a day in it has begun somewhere, and stays as it is");
  finer(2);
  for (const d of written()) if (keep[d]) await mend(d, had, Infinity, keep[d]);
} else {
  finer(2);
  fs.mkdirSync(DIR, { recursive: true });
  for (const d of written()) if (d < after(day(), -7)) fs.rmSync(at(d));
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
process.exit(code);
