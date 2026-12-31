// Which files go into which publish call for the claude.ai page: node trainer/batches.mjs OUT_DIR [LIVE] [--early] [--later OLD_INDEX]
//
// OUT_DIR is what hosted.sh made. LIVE is a file that says what is there already: the answer of the host's list_files as it came (JSON with path and
// sha256), the output of shasum -a 256, or only names, one a line. What is there with the same content is left out: data files by their names, which
// change with their content, all others by their sums. Without a sum a file is sent again. index.html is always sent.
//
// One call takes 256 paths, those it adds and those it removes counted together, 64 MB in all and 32 MB a file; a version holds 512 files and 256 MiB, old and new ones counted together while they are both there. The order is such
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
export const ALL = 256 * MB; // what a version may hold
const DATA = /^data\/.*-[0-9a-f]{12}\.\w+$/;
/** What LIVE says: Map(name -> {sum: sha256, or "" where it is not told; bytes, left out where they are not told}). */
export function liveOf(text) {
  if (/^\s*[[{]/.test(text)) {
    const j = JSON.parse(text);
    const list = Array.isArray(j) ? j : j.files;
    if (!Array.isArray(list) || !list.every((x) => typeof x?.path === "string")) throw new Error("LIVE is not a list of files as list_files gives it");
    return new Map(list.map((x) => [x.path, { sum: x.sha256 || "", bytes: x.size }]));
  }
  return new Map(text.split("\n").filter(Boolean).map((l) => {
    const m = /^([0-9a-f]{64}) [ *](?:\.\/)?(.+)$/.exec(l);
    return m ? [m[2], { sum: m[1] }] : [l, { sum: "" }];
  }));
}
/** Is this very content there already? */
const there = (live, name, sum) => !!sum && live.get(name)?.sum === sum;
/** The calls. `files`: [[name, bytes, sha256]]; `live`: a Map as from liveOf. A live file whose size is not told counts as big as the new one of its name; an old one that way is refused. */
export function plan(files, live = new Map(), { call = CALL, most = VERSION, all = ALL, early = false, keep = () => false } = {}) {
  const size = new Map(files.map(([f, n]) => [f, n]));
  const bytes = (l) => l.reduce((s, f) => s + size.get(f), 0);
  const mb = (n) => `${(n / MB).toFixed(1)} MB`;
  if (files.length > most) throw new Error(`${files.length} files: a version holds ${most}`);
  if (bytes([...size.keys()]) > all) throw new Error(`${mb(bytes([...size.keys()]))}: a version holds ${mb(all)}`);
  const big = files.find(([, n]) => n > call.file);
  if (big) throw new Error(`${big[0]} is bigger than a file may be`);
  const was = (f) => {
    const n = live.get(f).bytes ?? size.get(f);
    if (!(n >= 0)) throw new Error(`LIVE does not say how big ${f} is: give the answer of list_files as it came`);
    return n;
  };
  // Data before scripts, the biggest first: where some have to leave early, that way they are few, and the live page only misses solved spots.
  const old = [...live.keys()].filter((f) => !size.has(f) && !keep(f)).sort((a, b) => DATA.test(b) - DATA.test(a) || (was(b) - was(a)));
  const app = files.filter(([f, , sum]) => !DATA.test(f) && (f === "index.html" || !there(live, f, sum))).map(([f]) => f);
  if (app.length > call.files || bytes(app) > call.bytes) throw new Error(`the app without its data does not fit into one call: ${app.length} files, ${mb(bytes(app))}. Give LIVE with sums, so that what has not changed stays out`);
  const data = files.filter(([f]) => DATA.test(f) && !live.has(f)).map(([f]) => f).sort((a, b) => size.get(b) - size.get(a) || (a < b ? -1 : 1));
  // What stands at the host now, and what it comes to with everything new beside it.
  let have = [live.size, [...live.keys()].reduce((s, f) => s + was(f), 0)];
  const app2 = [app.filter((f) => !live.has(f)).length, app.reduce((s, f) => s + size.get(f) - (live.has(f) ? was(f) : 0), 0)];
  const over = ([n, b]) => n > most || b > all;

  // New data files that find no room beside the old ones come in the call of index.html, and old ones leave there, as many as must. The big ones first where bytes are short, or else the small ones.
  const turn = (now) => {
    const whole = [now[0] + data.length, now[1] + bytes(data)];
    for (const list of [[...data].reverse(), data]) {
      const along = [];
      let [n, b] = whole;
      for (const f of list) if (over([n, b])) along.push(f), n--, (b -= size.get(f));
      if (over([n, b])) continue;
      let left = [whole[0] + app2[0], whole[1] + app2[1]];
      const leave = [];
      for (const f of [...old].sort((x, y) => was(y) - was(x))) if (over(left)) leave.push(f), (left = [left[0] - 1, left[1] - was(f)]);
      if (!over(left) && along.length + leave.length + app.length <= call.files && bytes(along) + bytes(app) <= call.bytes) return { along, leave };
    }
    return null;
  };
  const start = []; // old files that leave before the new app is there: none, unless it cannot be done otherwise and that is allowed
  let found = turn(have);
  while (!found) {
    if (!early || !old.length) throw new Error(`${data.length} new data files (${mb(bytes(data))}) find no room beside the ${live.size} files (${mb(have[1])}) that are live. Take away live files that nobody needs any more, or use --early`);
    const f = old.shift();
    start.push(f);
    have = [have[0] - 1, have[1] - was(f)];
    found = turn(have);
  }
  const { along, leave } = found;
  const out = [];
  for (let i = 0; i < start.length; i += call.files) out.push({ add: [], remove: start.slice(i, i + call.files), early: true });
  let left = [0, 0];
  for (const f of data.filter((x) => !along.includes(x))) {
    if (left[0] < 1 || left[1] < size.get(f)) out.push({ add: [], remove: [] }), (left = [call.files, call.bytes]);
    out.at(-1).add.push(f);
    left = [left[0] - 1, left[1] - size.get(f)];
  }
  // The last data call and the app in one, where that has room.
  const end = out.at(-1);
  if (end && !end.early && end.add.length + along.length + app.length + leave.length <= call.files && bytes([...end.add, ...along, ...app]) <= call.bytes) {
    const now = [have[0] + data.length - along.length, have[1] + bytes(data) - bytes(along)];
    if (!over(now)) along.unshift(...out.pop().add);
  }
  const add = [...along, ...app];
  const rest = [...leave, ...old.filter((f) => !leave.includes(f))];
  out.push({ add, remove: rest.splice(0, call.files - add.length) });
  while (rest.length) out.push({ add: [], remove: rest.splice(0, call.files) });
  return out;
}

/**
 * --later OLD_INDEX: modules of the version before that a page only asks for when a screen is opened stay at the host, so that a page which is still open finds them. The ones
 * it opened with it has. OLD_INDEX: the index.html that is live. Needed at every release: the files of modules (bundle.mjs) have new names whenever a module has changed. Of a page with such files
 * all of its own stay, known by the mark in their names, and what an earlier release left goes.
 */
export const laterOnes = (page) => {
  const first = new Set([...page.matchAll(/rel="modulepreload" href="(js\/[\w-]+\.js)"/g)].map((m) => m[1]));
  const mark = [...first].map((f) => /^js\/in-[\w-]+(-[0-9a-f]{8}\.js)$/.exec(f)?.[1]).find(Boolean);
  if (mark) return (f) => f.startsWith("js/in-") && f.endsWith(mark);
  return (f) => /^js\/[\w-]+\.js$/.test(f) && !first.has(f);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const early = args.includes("--early");
  const k = args.indexOf("--later");
  const keep = k < 0 ? undefined : laterOnes(fs.readFileSync(args.splice(k, 2)[1], "utf8"));
  const [dir, list] = args.filter((a) => a !== "--early");
  if (!dir) throw new Error("give the folder that hosted.sh made");
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => {
    const b = fs.readFileSync(path.join(dir, f));
    return [f, b.length, createHash("sha256").update(b).digest("hex")];
  });
  console.log(JSON.stringify(plan(files, liveOf(list ? fs.readFileSync(list, "utf8") : ""), { early, keep }), null, 1));
}
