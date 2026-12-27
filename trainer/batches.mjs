// Which files go into which publish call for the claude.ai page: node trainer/batches.mjs OUT_DIR [LIVE]
//
// OUT_DIR is what hosted.sh made. LIVE is a file with the names of the files that are there already, one a line: data files among them
// are left out, since their names change with their content. One call takes 256 files, 64 MB in all and 32 MB a file. The app itself and
// index.html come last and in one call, so that the page never asks for a file that is not there yet. Prints JSON: a list of calls, each a list of names.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MB = 2 ** 20;
export const CALL = { files: 250, bytes: 60 * MB, file: 32 * MB };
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, list] = process.argv.slice(2);
  if (!dir) throw new Error("give the folder that hosted.sh made");
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => [f, fs.statSync(path.join(dir, f)).size]);
  console.log(JSON.stringify(batches(files, new Set(list ? fs.readFileSync(list, "utf8").split("\n").filter(Boolean) : [])), null, 1));
}
