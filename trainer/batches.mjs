// Which files go into which publish call for the claude.ai page: node trainer/batches.mjs OUT_DIR [LIVE] [--early]
//
// OUT_DIR is what hosted.sh made. LIVE is a file that says what is there already: the answer of the host's list_files as it came (JSON with path and
// sha256), the output of shasum -a 256, or only names, one a line. What is there with the same content is left out: data files by their names, which
// change with their content, all others by their sums. Without a sum a file is sent again. index.html is always sent.
//
// One call takes 256 paths, those it adds and those it removes counted together, 64 MB in all and 32 MB a file; a version holds 512 files. The order is such
// that neither the page now live nor the new one ever lacks a file: first new data files, which nobody asks for yet, then index.html in one call with
// everything of the app that has changed, and old files go in that call or after it, never before. Where the room of a version forces it, some
// new data files come in the call of index.html, with as many old ones leaving. If even that has no room, it refuses; --early lets old files go first, and
// the calls that do so say `early`: until index.html the live page misses them. Prints JSON: a list of calls { add, remove }.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const MB = 2 ** 20;
export const CALL = { files: 250, bytes: 60 * MB, file: 32 * MB };
export const VERSION = 512;
const DATA = /^data\/.*-[0-9a-f]{12}\.\w+$/;
/** What LIVE says: Map(name -> sha256, or "" where it is not told). */
export function liveOf(text) {
  if (/^\s*[[{]/.test(text)) {
    const j = JSON.parse(text);
    const list = Array.isArray(j) ? j : j.files;
    if (!Array.isArray(list) || !list.every((x) => typeof x?.path === "string")) throw new Error("LIVE is not a list of files as list_files gives it");
    return new Map(list.map((x) => [x.path, x.sha256 || ""]));
  }
  return new Map(text.split("\n").filter(Boolean).map((l) => {
    const m = /^([0-9a-f]{64}) [ *](?:\.\/)?(.+)$/.exec(l);
    return m ? [m[2], m[1]] : [l, ""];
  }));
}
/** Is this very content there already? */
const there = (live, name, sum) => !!sum && live instanceof Map && live.get(name) === sum;
/** The calls. `files`: [[name, bytes, sha256]]; `live`: a Map as from liveOf, or a Set of names. */
export function plan(files, live = new Set(), { call = CALL, most = VERSION, early = false } = {}) {
  if (files.length > most) throw new Error(`${files.length} files: a version holds ${most}`);
  const big = files.find(([, n]) => n > call.file);
  if (big) throw new Error(`${big[0]} is bigger than a file may be`);
  const size = new Map(files.map(([f, n]) => [f, n]));
  const bytes = (l) => l.reduce((s, f) => s + size.get(f), 0);
  const old = [...live.keys()].filter((f) => !size.has(f));
  const app = files.filter(([f, , sum]) => !DATA.test(f) && (f === "index.html" || !there(live, f, sum))).map(([f]) => f);
  if (app.length > call.files || bytes(app) > call.bytes) throw new Error(`the app without its data does not fit into one call: ${app.length} files, ${(bytes(app) / MB).toFixed(1)} MB. Give LIVE with sums, so that what has not changed stays out`);
  const data = files.filter(([f]) => DATA.test(f) && !live.has(f)).map(([f]) => f).sort((a, b) => size.get(b) - size.get(a) || (a < b ? -1 : 1));

  // Old files that have to leave before the new app is there: none, unless it cannot be done otherwise and that is allowed.
  const extra = app.filter((f) => !live.has(f)).length;
  let gone = 0;
  let along; // new data files in the call of index.html: the smallest
  let leave; // old files that leave with it
  const fits = () => app.length + along + leave <= call.files && bytes(app) + bytes(data.slice(data.length - along)) <= call.bytes;
  for (; ; gone++) {
    along = Math.max(0, live.size - gone + data.length - most);
    leave = Math.max(0, live.size - gone + data.length + extra - most);
    if (along <= data.length && fits()) break;
    if (!early || gone >= old.length) throw new Error(`${data.length} new data files find no room beside the ${live.size} files that are live. Take away live files that nobody needs any more, or use --early`);
  }
  const later = data.splice(data.length - along);
  const out = [];
  const start = old.splice(0, gone);
  let have = live.size;
  while (data.length) {
    const add = [];
    const remove = [];
    let room = call.bytes;
    while (data.length && size.get(data[0]) <= room && add.length + remove.length + (have >= most ? 2 : 1) <= call.files) {
      if (have >= most) remove.push(start.shift()), have--;
      room -= size.get(data[0]);
      add.push(data.shift());
      have++;
    }
    out.push({ add, remove, ...(remove.length && { early: true }) });
  }
  // The last data call and the app in one, where that has room.
  const end = out.at(-1);
  if (end && !end.early && end.add.length + later.length + app.length + leave <= call.files && bytes([...end.add, ...later, ...app]) <= call.bytes) later.unshift(...out.pop().add);
  old.unshift(...start);
  const add = [...later, ...app];
  out.push({ add, remove: old.splice(0, call.files - add.length) });
  while (old.length) out.push({ add: [], remove: old.splice(0, call.files) });
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const early = process.argv.includes("--early");
  const [dir, list] = process.argv.slice(2).filter((a) => a !== "--early");
  if (!dir) throw new Error("give the folder that hosted.sh made");
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => {
    const b = fs.readFileSync(path.join(dir, f));
    return [f, b.length, createHash("sha256").update(b).digest("hex")];
  });
  console.log(JSON.stringify(plan(files, liveOf(list ? fs.readFileSync(list, "utf8") : ""), { early }), null, 1));
}
