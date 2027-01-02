// Streets that another solver worked out from ranges of its own, as hands of web/data/late/. foreign.mjs reads them.
//   node late-add.mjs pick DIR WORK [OF_STREET]   every *.streets.json.gz of DIR -> WORK/hands.jsonl: the hands that fit a drill, dealt and judged by the app's own code. Changes nothing of the app. 4 hands a decision
//   node late-add.mjs write WORK PASSED [WEB]     adds those to the files and the list that are there. PASSED: {names: [...]} the hands that passed the test of their grades, by name. Without it nothing is written:
//                                                 that a street is solved does not make its grades right. WEB: another copy of web/, to try it
// A street that the files have already from our own ranges is left out: one table must not mix two solutions.
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { install, nested, stopWorkers } from "./test/core/shim.mjs";
import { foreignStreets } from "./foreign.mjs";

const [, , job, a, b, c3] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.pokeyLate ??= "on"; // what may be graded is asked of PASSED, and of trust.js once the hand is dealt
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const [D, T, R, P, C, H] = await Promise.all(["drills", "tree", "late-ready", "flop-pool", "cards", "habits"].map((f) => import(`./web/js/${f}.js`)));
await D.flopsIn;
/** As in late-pack.mjs: each play on the way there has to be this usual. */
const WAY = 0.07;
const TOGETHER = 6e5;
const IDS = ["river-catch", "river-bluff", "turn-again", "river-thin", "turn-barrel", "turn-defence", "turn-probe", "river-call", "river-bet"];
const SWAPS = [0, 1, 2, 3].flatMap((p) => [0, 1, 2, 3].flatMap((q) => [0, 1, 2, 3].map((r) => [p, q, r, 6 - p - q - r]))).filter((l) => new Set(l).size === 4 && l.every((s) => s >= 0 && s < 4));
/** A street by its way, the same in whatever suits it is told: the flop stays as it is. */
function streetKey(f, k) {
  const flop = C.parse(f.split("-").at(-1));
  const turned = (p, t) => t.replace(/[2-9TJQKA][cdhs]/g, (s) => ((c) => C.name((c & ~3) | p[c & 3]))(C.parse(s)[0]));
  const same = SWAPS.filter((p) => ((l) => flop.every((c) => l.includes((c & ~3) | p[c & 3])))(flop));
  return `${f}|${same.map((p) => turned(p, k)).sort()[0]}`;
}
const lines = (w) => fs.readFileSync(path.join(w, "hands.jsonl"), "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x));

async function pick(dir, work, most) {
  const drills = IDS.map(D.drill);
  const out = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".streets.json.gz")).sort()) {
    const rec = JSON.parse(gunzipSync(fs.readFileSync(path.join(dir, file))));
    const entry = D.flops().find((e) => e.id === `${rec.pot}-${rec.flop}`);
    if (!entry) { console.log(`${file}: we have no such flop, left out`); continue; }
    const tree = await T.openFlop(entry.id);
    tree.cache.clear();
    tree.given = tree.beside = undefined;
    const acts = Object.fromEntries([...tree.stored.values()].map((s) => [s.s.join("."), s.acts]));
    let made;
    try { made = foreignStreets(rec, R, acts); } catch (e) { console.log(`${file}: left out, ${e.message}`); continue; }
    R.give(tree, made.streets.map(R.readStreet), [0, 1, 2, 3]);
    const hands = [];
    for (const [k, x] of made.streets.entries()) {
      const root = R.readStreet(x).steps;
      for (const p of [0, 1]) {
        const list = x.n.filter((n) => n[1] === p).map(([s]) => [...root, ...(s ? s.split(".").map(Number) : [])]);
        for (const q of await D.latePlaces(drills, entry, p, list)) {
          let n = 0;
          // The commonest first, and one of a kind (KJ of any suits is one).
          const kinds = new Set();
          for (const h of q.hands.sort((y, z) => q.n.reach[p][z.c] - q.n.reach[p][y.c] || y.c - z.c)) {
            if (n >= most) break;
            if (kinds.has(C.CLASS[h.c])) continue;
            const d = await D.lateDeal(entry, q.steps, h.c, h.ids[0]);
            if (!d || d.view.solvedAs || d.trail.some((y) => y.a && y.mix < WAY)) continue;
            kinds.add(C.CLASS[h.c]);
            n++;
            hands.push({ p, steps: q.steps, c: h.c, ids: h.ids, hard: h.look.hard, plain: h.look.plain, best: h.look.best, seems: h.look.say[0].kind, at: made.streets.slice(0, k + 1).map((_, i) => i),
              name: R.nameOf(P.lineKey(entry), q.n.board, q.steps.filter((s) => typeof s === "number"), C.COMBOS[h.c]) });
          }
        }
      }
    }
    out.push({ id: rec.id, f: entry.id, streets: made.streets, hands });
    console.log(`${file}: ${hands.length} hands at ${new Set(hands.map((h) => `${h.p}${h.steps}`)).size} decisions`);
    tree.cache.clear();
    tree.given = undefined;
  }
  fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(work, "hands.jsonl"), out.map((x) => `${JSON.stringify(x)}\n`).join(""));
}

function write(work, passed, web) {
  if (!passed) throw new Error("which hands have passed? Nothing was written");
  const may = new Set(JSON.parse(fs.readFileSync(passed, "utf8")).names);
  const dir = path.join(web || new URL("./web", import.meta.url).pathname, "data/late");
  const json = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const was = R.openList(json("index.json"));
  const files = fs.readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).map((f) => parseInt(f, 10));
  const names = new Set(was.map((x) => x.name));
  const out = JSON.parse(fs.readFileSync(new URL("./late-out.json", import.meta.url), "utf8"));
  const held = new Set([...out.out, ...R.openList(out.wait).map((x) => x.name)]);
  const keys = new Set();
  for (const n of new Set(was.map((x) => x.n))) { const l = json(`${n}.json`); for (const x of was.filter((y) => y.n === n)) for (const i of x.at) keys.add(streetKey(x.f, l[i].k)); }
  let n = Math.max(-1, ...files) + 1;
  let [now, size] = [[], 0];
  const [own, texts, left] = [[], new Map(), { "not passed": 0, "held back": 0, "there already": 0, "street of ours": 0 }];
  for (const x of lines(work)) {
    const good = x.hands.filter((h) => {
      const why = !may.has(h.name) ? "not passed" : held.has(h.name) ? "held back" : names.has(h.name) ? "there already" : h.at.some((i) => keys.has(streetKey(x.f, x.streets[i].k))) ? "street of ours" : null;
      if (why) left[why]++; else names.add(h.name);
      return !why;
    });
    if (!good.length) continue;
    const need = [...new Set(good.flatMap((h) => h.at))].sort();
    const rows = need.map((i) => JSON.stringify(x.streets[i]));
    for (const i of need) keys.add(streetKey(x.f, x.streets[i].k));
    const more = rows.reduce((s, r) => s + r.length, 0);
    if (now.length && size + more > TOGETHER) { texts.set(n++, now); [now, size] = [[], 0]; }
    const at = Object.fromEntries(need.map((i, k) => [i, now.length + k]));
    now.push(...rows);
    size += more;
    for (const h of good) own.push({ ...h, f: x.f, n, at: h.at.map((i) => at[i]) });
  }
  if (now.length) texts.set(n, now);
  for (const [i, l] of texts) fs.writeFileSync(path.join(dir, `${i}.json`), `[\n${l.join(",\n")}\n]\n`, { flag: "wx" });
  if (own.length) fs.writeFileSync(path.join(dir, "index.json"), R.listText([...was, ...own]));
  console.log(`${own.length} hands added in ${texts.size} files; left out: ${Object.entries(left).map(([k, v]) => `${v} ${k}`).join(", ")}`);
}
if (job === "pick" && a && b) await pick(a, b, Number(c3) || 4);
else if (job === "write" && a) write(a, b, c3);
else throw new Error("pick DIR WORK or write WORK PASSED");
stopWorkers();
