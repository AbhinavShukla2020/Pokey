// Lists every solved flop for the app: node trainer/index.mjs [--aside DIR]   (writes web/data/flops/index.json)
//
// Only flops solved with the ranges the app has today are listed. With --aside, files left from older ranges or no
// longer in library.json are moved to DIR, so that nobody downloads them. Names, weights and overviews are worked
// out here from the files, so a new matchup in library.json needs no change in the app.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { install, stopWorkers } from "./test/core/shim.mjs";
import { weigh } from "./flop-set.mjs";
import { listText } from "./plain.mjs";

install();
const { Tree } = await import("./web/js/tree.js");
const { entryFor } = await import("./web/js/flop-pool.js");
const { equity, preflop } = await import("./web/js/engine.js");
const { CLASS } = await import("./web/js/cards.js");
const { facesOf } = await import("./web/js/facing.js");
const { recorded, simplified } = await import("./web/js/menu.js");
const { entries } = await import("./web/js/stored.js");

const dir = process.env.FLOPS ? path.resolve(process.env.FLOPS) + "/" : fileURLToPath(new URL("./web/data/flops/", import.meta.url));
const plan = JSON.parse(fs.readFileSync(new URL("./library.json", import.meta.url)));
const aside = process.argv.includes("--aside") ? process.argv[process.argv.indexOf("--aside") + 1] : null;
const MB = 1024 * 1024;

/** A line of the plan with the raise sizes of today's strategy, found the way library.rs does. */
async function sized(plan, table) {
  const line = [];
  for (const t of plan.split(" ")) {
    if (t !== "R" && t !== "L") {
      line.push(t);
      continue;
    }
    const pf = await preflop([...line], { ...table, ...(t === "L" && { big: true }) });
    const use = (a) => pf.grid.reduce((s, q) => s + (q?.[pf.acts.indexOf(a)] || 0), 0);
    const best = (pf.acts || []).filter((a) => a.t === "r" && !a.allin).sort((a, b) => use(b) - use(a))[0];
    if (!best) return "";
    line.push("r" + best.to);
  }
  return line.join(" ");
}
const lines = {};
// Six seats, or a table of its own for a seat that six do not have: {"players": 8, "line": ".."}. See library.rs.
const tableOf = (n) => (n && n !== 6 ? { players: n } : {});
for (const [id, l] of Object.entries(plan.matches)) lines[id] = await sized(l.line || l, tableOf(l.players)).catch(() => "");

/** Was it solved for the line and with the ranges of the strategy before the flop that the app has now? */
async function current(h) {
  if (h.line.join(" ") !== lines[h.match] || (h.players || 6) !== (plan.matches[h.match].players || 6)) return false;
  const pf = await preflop(h.line, tableOf(h.players));
  return pf.over && h.seats.every((s, p) => h.hands[p].every((c, i) => Math.abs(pf.seats[s].reach[CLASS[c]] - h.weights[p][i] / 1000) < 0.002));
}

const out = [];
const old = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".bin")).sort()) {
  const raw = fs.readFileSync(dir + f);
  const b = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
  const h = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)));
  if (!(await current(h))) {
    old.push(f);
    continue;
  }
  // Averages come from the same code the app shows them with.
  const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const brief = async (steps) => {
    const n = await t.node(steps);
    return { acts: n.acts, mix: n.mix.map((x) => Math.round(x * 1000) / 1000), ev: Math.round(n.ev * 1000) / 1000 };
  };
  const e = await entryFor(h.line, 100, h.board, h.players);
  // What the first player's range is worth if all were checked down, so that Study need not work it out for every flop of a pot.
  const [a, b2] = h.hands.map((l, p) => l.map((c, i) => [c, h.weights[p][i] / 1000]));
  const eq = Math.round((await equity({ a, b: b2, board: h.board })).equity * 1e4) / 1e4;
  out.push({
    id: h.id, match: h.match, who: e.who, pot_type: e.pot_type, ...(e.note && { note: e.note }), ...tableOf(h.players), line: h.line, seats: h.seats, board: h.board,
    betting: h.betting, pot: h.pot, stack: h.stack, exploit: Math.round(h.exploit * 1e4) / 1e4, ev: h.ev.map((x) => Math.round(x * 100) / 100), eq, kb: Math.round(raw.length / 1024),
    root: await brief([]), reply: await brief([0]), face: await facesOf(t),
  });
}
await stopWorkers();

const order = Object.keys(plan.matches);
// The first flops as in the plan, then those that were there before in their old order, then new ones: files of the hosted copy that hold earlier flops stay as they are.
const before = fs.existsSync(dir + "index.json") ? new Map(entries(JSON.parse(fs.readFileSync(dir + "index.json"))).map((x, i) => [x.id, i])) : new Map();
const place = (x) => plan.flops.indexOf(x.board) + 1 || 1e3 + (before.get(x.id) ?? 1e6);
out.sort((a, b) => order.indexOf(a.match) - order.indexOf(b.match) || place(a) - place(b));
for (const m of order) {
  // A flop with too few bet sizes is listed only so that an old link to it is answered: it is never dealt, and has no share (menu.js).
  const l = out.filter((x) => x.match === m && !(simplified(recorded(x.betting)) && (x.w = 0) === 0));
  weigh(l.map((x) => x.board)).forEach((w, i) => (l[i].w = +w.toFixed(l.length > 150 ? 5 : 4)));
}
// What the flops of a pot have in common stands there once (plain.mjs). The app has to read the same out of it, or nothing is written.
const text = listText(out);
if (JSON.stringify(entries(JSON.parse(text))) !== JSON.stringify(out)) throw new Error("the list does not come out the same: nothing was written");
const tmp = dir + "index.json.tmp";
fs.writeFileSync(tmp, text);
fs.renameSync(tmp, dir + "index.json");
// The report "By hand" in Study rests on the same flops (hands.mjs), and so does where Practice looks for a flop bet (bet-kinds.mjs).
if (!process.env.FLOPS) for (const f of ["./hands.mjs", "./bet-kinds.mjs", "./flop-choice.mjs"]) execFileSync(process.execPath, [fileURLToPath(new URL(f, import.meta.url))], { stdio: "inherit" });
if (aside && old.length) {
  fs.mkdirSync(aside, { recursive: true });
  for (const f of old) {
    fs.copyFileSync(dir + f, path.join(aside, f)); // the folder may be on another disk
    fs.unlinkSync(dir + f);
  }
}
for (const m of order) {
  const l = out.filter((x) => x.match === m);
  if (l.length) console.log(`${m.padEnd(11)} ${String(l.length).padStart(3)} flops, ${(l.reduce((s, x) => s + x.kb, 0) / 1024).toFixed(1)} MB, least exact ${(Math.max(...l.map((x) => x.exploit)) * 100).toFixed(2)}% of the pot`);
}
if (old.length) console.log(`${old.length} files were solved with other ranges or are no longer in the plan and are not listed${aside ? `; moved to ${aside}` : ""}: ${old.join(" ")}`);
console.log(`${out.length} flops, ${(out.reduce((s, x) => s + x.kb, 0) / 1024).toFixed(1)} MB; the index is ${(fs.statSync(dir + "index.json").size / 1024).toFixed(0)} kB`);

// The hosted page takes 32 MB a file. A call that publishes takes 64 MB and 256 files, but a page may be sent in several (batches.mjs);
// how much one page may hold in all is not written down anywhere.
if (!process.env.FLOPS) {
  const web = fileURLToPath(new URL("./web/", import.meta.url));
  const files = fs.readdirSync(web, { recursive: true }).map((f) => path.join(web, f)).filter((f) => fs.statSync(f).isFile()).map((f) => [fs.statSync(f).size, f]);
  const all = files.reduce((s, [n]) => s + n, 0);
  const [most, file] = files.sort((a, b) => b[0] - a[0])[0];
  console.log(`The whole app is ${(all / MB).toFixed(1)} MB in ${files.length} files; the biggest is ${path.basename(file)}, ${(most / MB).toFixed(1)} MB. That is also what the iPhone app ships.`);
  if (most > 28 * MB) {
    console.error("That file is too close to the 32 MB the hosted page takes.");
    process.exitCode = 1;
  }
}
