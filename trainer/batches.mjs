// Which files go into which publish call for the claude.ai page: node trainer/batches.mjs OUT_DIR [LIVE]
//
// OUT_DIR is what hosted.sh made. LIVE is a file with the names of the files that are there already, one a line: data files among them
// are left out, since their names change with their content. One call takes 256 files, 64 MB in all and 32 MB a file. The app itself and
// index.html come last and in one call, so that the page never asks for a file that is not there yet. A version holds 512 files at most, so
// what the new version does not use goes away in the last call. Prints JSON: a list of calls { add, remove }, and with `early` true where files
// of the version now live must go before the new app is there: until the last call that version misses them.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MB = 2 ** 20;
export const CALL = { files: 250, bytes: 60 * MB, file: 32 * MB };
export const VERSION = 512;
/** `files`: [[name, bytes]]; `live`: a Set of names. */
export function batches(files, live = new Set(), call = CALL) {
  const big = files.find(([, n]) => n > call.file);
  if (big) throw new Error(`${big[0]} is bigger than a file may be`);
  const data = files.filter(([f]) => /^data\/.*-[0-9a-f]{12}\.\w+$/.test(f));
  const app = files.filter((x) => !data.includes(x));
  const out = [];
  let left = [0, 0];
  for (const [f, n] of data) {
    if (live.has(f)) continue;
    if (!out.length || left[0] < 1 || left[1] < n) out.push([]), (left = [call.files, call.bytes]);
    out.at(-1).push(f);
    left = [left[0] - 1, left[1] - n];
  }
  const size = app.reduce((s, [, n]) => s + n, 0);
  if (app.length > call.files || size > call.bytes) throw new Error("the app without its data does not fit into one call");
  // With little data one call does for everything.
  if (out.length && left[0] >= app.length && left[1] >= size) out.at(-1).push(...app.map(([f]) => f));
  else out.push(app.map(([f]) => f));
  return out;
}

/** The calls with what each removes, so that no version on the way holds more than `most` files. */
export function plan(files, live = new Set(), call = CALL, most = VERSION) {
  if (files.length > most) throw new Error(`${files.length} files: a version holds ${most}`);
  const names = new Set(files.map(([f]) => f));
  const old = [...live].filter((f) => !names.has(f));
  const calls = batches(files, live, call);
  const size = new Map(files);
  const last = calls.pop();
  const first = calls.flat();
  // What finds no room beside the files of now goes along with the app, as far as that call has room.
  let bytes = last.reduce((s, f) => s + size.get(f), 0);
  for (let over = live.size + first.length - most, i = first.length - 1; over > 0 && i >= 0 && last.length < call.files; i--) {
    if (bytes + size.get(first[i]) > call.bytes) continue;
    bytes += size.get(first[i]);
    last.unshift(...first.splice(i, 1));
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
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => [f, fs.statSync(path.join(dir, f)).size]);
  console.log(JSON.stringify(plan(files, new Set(list ? fs.readFileSync(list, "utf8").split("\n").filter(Boolean) : [])), null, 1));
}
