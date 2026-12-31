// The version for the app: the same files without their turns, which the device solves itself. Nothing is solved again and the full files stay as they are.
//   node ship.mjs FULL_FOLDER NEW_FOLDER [PACK.MJS]     with the pack.mjs of a branch that has flop packs, also says how much text that comes to
// Every number of the flop is compared with the full file before anything is written.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";

/** [head, numbers] of a file. */
const open = (b) => {
  const n = b.readUInt32LE(0);
  return [JSON.parse(b.subarray(4, 4 + n)), b.subarray(4 + n)];
};
/** A file (unpacked) without the decisions that come after a turn card. */
export function flopOnly(raw) {
  const [h, data] = open(raw);
  const parts = [];
  let off = 0;
  const nodes = h.nodes.filter((x) => !x.s.some((y) => typeof y === "string")).map((x) => {
    const n = 3 * x.acts.length * h.hands[x.p].length;
    parts.push(data.subarray(x.off, x.off + n));
    off += n;
    return { ...x, off: off - n };
  });
  const head = Buffer.from(JSON.stringify({ ...h, nodes, turns: false, turn_exploit: 0 }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  return Buffer.concat([size, head, ...parts]);
}
function same(a, b) {
  const [[h, x], [k, y]] = [open(a), open(b)];
  const flop = h.nodes.filter((n) => !n.s.some((s) => typeof s === "string"));
  return flop.length === k.nodes.length && flop.every((n, i) => {
    const [m, size] = [k.nodes[i], 3 * n.acts.length * h.hands[n.p].length];
    return JSON.stringify([n.s, n.p, n.acts]) === JSON.stringify([m.s, m.p, m.acts]) && x.subarray(n.off, n.off + size).equals(y.subarray(m.off, m.off + size));
  });
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [from, to, pack] = process.argv.slice(2);
  if (fs.existsSync(to) && fs.readdirSync(to).length) throw new Error(`${to} is not empty`);
  fs.mkdirSync(to, { recursive: true });
  const made = fs.readdirSync(from).filter((f) => f.endsWith(".bin")).sort().map((f) => {
    const raw = zlib.gunzipSync(fs.readFileSync(path.join(from, f)));
    const b = flopOnly(raw);
    if (!same(raw, b)) throw new Error(`${f} does not come out the same`);
    return [f, b];
  });
  let [full, short] = [0, 0];
  for (const [f, b] of made) {
    const z = zlib.gzipSync(b, { level: 9 });
    fs.writeFileSync(path.join(to, f), z);
    full += fs.statSync(path.join(from, f)).size;
    short += z.length;
  }
  console.log(`${made.length} flops: ${(full / 1e6).toFixed(1)} MB in full, ${(short / 1e6).toFixed(1)} MB without turns`);
  if (pack) {
    const { packSolved, together } = await import(pathToFileURL(path.resolve(pack)));
    const { bytesOf } = await import(new URL("web/js/stored.js", pathToFileURL(path.resolve(pack))));
    const texts = made.map(([f, b]) => ({ id: f.slice(0, -4), match: open(b)[0].match, text: packSolved(b, bytesOf) }));
    const files = together(texts);
    const all = files.map((x) => x.flops.map((y) => y.text).join("\n"));
    console.log(`as text for the plain host: ${files.length} files, ${(all.reduce((s, t) => s + Buffer.byteLength(t), 0) / 1e6).toFixed(1)} MB, about ${(all.reduce((s, t) => s + zlib.brotliCompressSync(t).length, 0) / 1e6).toFixed(1)} MB as a browser fetches them`);
  }
}
