// Makes a copy of web/ ready for a plain static host: node trainer/pack.mjs FOLDER   (trainer/hosted.sh does it)
//
// The charts are written smaller, in two parts: what every question at 100 bb needs, and the other stack sizes. The two files and the
// engine get names that change with their content, and index.html says which ones belong to it, so a page never meets files of another
// version. preflop.bin stays, for browsers that cannot unpack. Nothing is written unless the parts, put together by the very code of
// the app (js/worker.js), are preflop.bin to the last byte. files.json lists every script and style sheet by its content (js/start.js).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const HANDS = 169;
const sha = (b) => createHash("sha256").update(b).digest("hex");

/** The unpacking functions of the app itself. */
export function unpacker(worker = fileURLToPath(new URL("./web/js/worker.js", import.meta.url))) {
  const g = { TextEncoder, TextDecoder, DecompressionStream, Response, Blob, performance, setTimeout, crypto };
  g.self = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(worker, "utf8") + "\n;self.out = { ORDER, build, inflate };", g);
  return g.out;
}

/** The entries of preflop.bin (bot/src/blueprint.rs), or null for a file of another make. */
export function read(b) {
  if (b.subarray(0, 7).toString("latin1") !== "POKEYBP") return null;
  const list = [];
  let o = 12;
  for (let n = b.readUInt32LE(8); n; n--) {
    if (o + 10 > b.length) return null;
    const [key, na, nb] = [Number(b.readBigUInt64LE(o)), b[o + 8], b[o + 9]];
    if (nb !== HANDS || !na || key >= 2 ** 48 || o + 10 + na * nb > b.length) return null;
    list.push({ key, na, p: b.subarray(o + 10, (o += 10 + na * nb)) });
  }
  return o === b.length && list.every((e, i) => !i || list[i - 1].key < e.key) ? list : null;
}
/** Is this entry about stacks of 65 to 140 bb? The last two bits of a key are the depth (`key_by` in bot/src/abstraction.rs). A lookup at 100 bb
    never leaves these: it may try other sizes of raise and numbers of players, but no other depth (`like` in blueprint.rs). */
export const at100 = (e) => e.key % 4 === 2;

/** One part, before it is deflated: the layout is described in js/worker.js. */
function lay(version, list, order) {
  // Entries that differ only in raise sizes and players behind stand together, which packs a little better.
  const like = (e) => [e.na, e.key % 2 ** 14, e.key];
  list = [...list].sort((a, b) => { const [x, y] = [like(a), like(b)]; return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  const head = Buffer.alloc(5);
  head[0] = version;
  head.writeUInt32LE(list.length, 1);
  const keys = Buffer.alloc(list.length * 6);
  list.forEach((e, i) => { for (let j = 0; j < 6; j++) keys[list.length * j + i] = Math.floor(e.key / 256 ** j) % 256; });
  const sums = Buffer.alloc(list.length * HANDS);
  const cols = list.map((e, n) => {
    const out = Buffer.alloc((e.na - 1) * HANDS);
    order.forEach((k, i) => {
      let sum = e.p[k];
      for (let a = 1; a < e.na; a++) sum += out[(a - 1) * HANDS + i] = e.p[a * HANDS + k];
      sums[n * HANDS + i] = 255 - sum; // its lowest byte
    });
    return out;
  });
  return Buffer.concat([head, Buffer.from(list.map((e) => e.na)), keys, ...cols, sums]);
}

/** The two packed parts of these charts, checked; null if they are not of the kind this knows. */
export async function pack(raw, use = unpacker()) {
  const list = read(raw);
  if (!list) return null;
  const parts = [list.filter(at100), list.filter((e) => !at100(e))].map((l) => zlib.deflateRawSync(lay(raw[7], l, use.ORDER), { level: 9, memLevel: 9 }));
  const back = use.build(await Promise.all(parts.map((p) => use.inflate(p))));
  if (!raw.equals(Buffer.from(back.buffer, back.byteOffset, back.length))) throw new Error("the packed charts do not come out the same: nothing was written");
  return parts;
}

export async function prepare(dir) {
  const at = (f) => path.join(dir, f);
  const raw = fs.readFileSync(at("data/preflop.bin"));
  const parts = await pack(raw, unpacker(at("js/worker.js")));
  const names = {};
  const put = (stem, ext, b) => {
    const name = `data/${stem}-${sha(b).slice(0, 12)}${ext}`;
    fs.writeFileSync(at(name), b);
    return name;
  };
  if (parts) {
    names.charts = parts.map((p, i) => put(i ? "charts-rest" : "charts-100", ".bin", p));
    Object.assign(names, { sizes: parts.map((p) => p.length), bytes: raw.length, sum: sha(raw) });
  } else console.error("preflop.bin is of a kind that pack.mjs does not know, so it goes out as it is");
  const engine = fs.readFileSync(at("data/engine.wasm"));
  names.engine = put("engine", ".wasm", engine);
  names.first = engine.length + (parts?.[0].length || 0); // what has to arrive before the first chart can be shown
  fs.rmSync(at("data/engine.wasm"));

  const files = {};
  for (const d of ["js", "css"]) for (const f of fs.readdirSync(at(d)).sort()) files[`${d}/${f}`] = sha(fs.readFileSync(at(`${d}/${f}`))).slice(0, 16);
  names.set = sha(JSON.stringify([files, names])).slice(0, 12);
  fs.writeFileSync(at("files.json"), JSON.stringify({ set: names.set, files }));
  let page = fs.readFileSync(at("index.html"), "utf8");
  const tag = `<meta name="pokey-data" content='${JSON.stringify(names)}'>`;
  if (!page.includes('<script src="js/start.js"></script>')) throw new Error("index.html does not load js/start.js");
  page = page.replace(/<meta name="pokey-data"[^>]*>\n/, "").replace('<script src="js/start.js"></script>', `${tag}\n$&`);
  // The three plain scripts of the head go into the page itself, which starts the solver one round trip sooner. (Our own server's rules
  // allow no script in the page, so in web/ they are files.)
  for (const f of ["theme", "loads", "start"]) {
    const code = fs.readFileSync(at(`js/${f}.js`), "utf8");
    if (/<\/script|<!--/i.test(code)) throw new Error(`js/${f}.js cannot stand in a page`);
    page = page.replace(`<script src="js/${f}.js"></script>`, () => `<script>\n${code}</script>`);
  }
  fs.writeFileSync(at("index.html"), page);
  return { names, raw: raw.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("give the folder: a copy of web/, never web/ itself");
  if (path.resolve(process.argv[2]) === fileURLToPath(new URL("./web", import.meta.url))) throw new Error("this is for a copy of web/, not for web/ itself");
  const { names, raw } = await prepare(process.argv[2]);
  if (names.charts) console.error(`charts: ${raw} bytes, packed ${names.sizes.join(" + ")}, the same to the last byte`);
}
