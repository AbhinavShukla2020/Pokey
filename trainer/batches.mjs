// Which files go into which publish call for the claude.ai page: node trainer/batches.mjs OUT_DIR [LIVE]
//
// OUT_DIR is what hosted.sh made. LIVE is a file that says what is there already: the answer of the host's list_files as it came (JSON with path and
// sha256), the output of shasum -a 256, or only names, one a line. What is there with the same content is left out: data files by their names, which
// change with their content, all others by their sums. Without a sum a file is sent again. index.html is always sent, last. One call takes 256 files, 64 MB in all and 32 MB a file. The app itself and
// index.html come last and in one call, so that the page never asks for a file that is not there yet. A version holds 512 files at most, so
// what the new version does not use goes away in the last call. Prints JSON: a list of calls { add, remove }, and with `early` true where files
// of the version now live must go before the new app is there: until the last call that version misses them.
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
/** `files`: [[name, bytes, sha256]]; `live`: a Map as from liveOf, or a Set of names. */
export function batches(files, live = new Set(), call = CALL) {
  const big = files.find(([, n]) => n > call.file);
  if (big) throw new Error(`${big[0]} is bigger than a file may be`);
  const data = files.filter(([f]) => DATA.test(f));
  const app = files.filter(([f, , sum]) => !DATA.test(f) && (f === "index.html" || !there(live, f, sum)));
  const out = [];
  let left = [0, 0];
  for (const [f, n] of data) {
    if (live.has(f)) continue;
    if (!out.length || left[0] < 1 || left[1] < n) out.push([]), (left = [call.files, call.bytes]);
    out.at(-1).push(f);
    left = [left[0] - 1, left[1] - n];
  }
  const size = app.reduce((s, [, n]) => s + n, 0);
  if (app.length > call.files || size > call.bytes) throw new Error(`the app without its data does not fit into one call: ${app.length} files, ${(size / MB).toFixed(1)} MB. Give LIVE with sums, so that what has not changed stays out`);
  // With little data one call does for everything.
  if (out.length && left[0] >= app.length && left[1] >= size) out.at(-1).push(...app.map(([f]) => f));
  else out.push(app.map(([f]) => f));
  return out;
}

/** The calls with what each removes, so that no version on the way holds more than `most` files. */
export function plan(files, live = new Set(), call = CALL, most = VERSION) {
  if (files.length > most) throw new Error(`${files.length} files: a version holds ${most}`);
  const names = new Set(files.map(([f]) => f));
  const old = [...live.keys()].filter((f) => !names.has(f));
  const calls = batches(files, live, call);
  const size = new Map(files.map(([f, n]) => [f, n]));
  const last = calls.pop();
  const first = calls.flat();
  // What finds no room beside the files of now goes along with the app, as far as that call has room.
  let bytes = last.reduce((s, f) => s + size.get(f), 0);
  // The smallest first: then the most files go along, and the fewest of the old ones have to leave early.
  let over = live.size + first.length - most;
  for (const f of [...first].sort((a, b) => size.get(a) - size.get(b))) {
    if (over <= 0 || last.length >= call.files || bytes + size.get(f) > call.bytes) break;
    bytes += size.get(f);
    last.unshift(f);
    over--;
  }
  const out = [];
  let have = live.size;
  const moved = new Set(last);
  for (const c of calls) {
    const add = c.filter((f) => !moved.has(f));
    if (!add.length) continue;
    const remove = old.splice(0, Math.max(0, have + add.length - most));
    have += add.length - remove.length;
    out.push({ add, remove, ...(remove.length && { early: true }) });
  }
  return [...out, { add: last, remove: old }];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, list] = process.argv.slice(2);
  if (!dir) throw new Error("give the folder that hosted.sh made");
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => {
    const b = fs.readFileSync(path.join(dir, f));
    return [f, b.length, createHash("sha256").update(b).digest("hex")];
  });
  console.log(JSON.stringify(plan(files, liveOf(list ? fs.readFileSync(list, "utf8") : "")), null, 1));
}
