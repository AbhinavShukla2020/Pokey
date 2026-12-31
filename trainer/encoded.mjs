// Is there anything in a hosted copy that nobody can read? node trainer/encoded.mjs FOLDER ends with 1 if so. hosted.sh asks it at the end, so nothing encoded can go out.
//
// The host looks through every file before people outside may open a version, so data has to be JSON that says what it means: numbers in lists, never bytes written as letters.
//   data/*.json, files.json     every text and every name in them: no run of 48 or more of the letters and digits that encoded bytes are written with. Rows of digits only are numbers (data/next/)
//   *.js, *.css, *.html         the same for runs of 200 and more
//   data/engine*.wasm           the solver itself, a program. It goes out as the file it is and is the only one of its kind
//   anything else               refused, so that a new kind of file is thought about first
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The first run in `text` that looks encoded, or null. */
export function encoded(text, least = 48) {
  for (const [run] of text.matchAll(new RegExp(`[A-Za-z0-9+/=_-]{${least},}`, "g"))) if (!/^\d+$/.test(run) && !/^([=_-])\1*$/.test(run)) return run;
  return null;
}
/** What is wrong with a file, or null. */
export function fault(name, bytes) {
  if (/^data\/engine(-[0-9a-f]{12})?\.wasm$/.test(name)) return bytes.subarray(0, 4).equals(Buffer.from([0, 97, 115, 109])) ? null : "is no engine";
  if (!/\.(json|js|css|html)$/.test(name)) return "is of a kind that is not known here";
  const text = bytes.toString("utf8");
  if (/[\x00-\x08\x0e-\x1f\ufffd]/.test(name.endsWith(".json") ? text : text.replace(/\ufffd/g, ""))) return "has raw bytes in it";
  if (!name.endsWith(".json")) return ((x) => x && `has a run of ${x.length} encoded letters: ${x.slice(0, 40)}`)(encoded(text, 200));
  let bad = null;
  const look = (x, at) => {
    if (bad) return;
    if (typeof x === "string") ((r) => r && (bad = `has a run of ${r.length} encoded letters under ${at || "the top"}: ${r.slice(0, 40)}`))(encoded(x));
    else if (Array.isArray(x)) for (const y of x) look(y, at);
    else if (x && typeof x === "object") for (const [k, y] of Object.entries(x)) look(k, `${at}.(name)`), look(y, `${at}.${k.slice(0, 20)}`);
  };
  look(JSON.parse(text), "");
  return bad;
}
export function faults(dir) {
  const all = (d) => fs.readdirSync(path.join(dir, d), { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? all(path.join(d, x.name)) : [path.join(d, x.name)]));
  return all("").flatMap((f) => ((x) => (x ? [`${f} ${x}`] : []))(fault(f.split(path.sep).join("/"), fs.readFileSync(path.join(dir, f)))));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("give the folder of the copy");
  const l = faults(process.argv[2]);
  for (const x of l.slice(0, 20)) console.error(x);
  if (l.length) process.exit(1);
}
