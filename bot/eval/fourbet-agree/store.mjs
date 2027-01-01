// Gets the app's own solves of the queue ready for trainer/add-flops.mjs:  node store.mjs RUN/solves OUT POT
//
// OUT/flops/POT-FLOP.bin and OUT/ledger.jsonl. Only flops that all sources have solved. The queue calls a solve "co-btn4_app-9d8h6h"; the app knows it as "co-btn4-9d8h6h".
// These two names in the head are all that changes: the numbers behind it are held against the original. Whether a flop is good enough is for add-flops.mjs to say.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const [from, out, pot] = process.argv.slice(2);
if (!from || !out || !pot) throw new Error("give RUN/solves, a folder to write to and the pot");
const SOURCES = ["app", "long", "dec23", "s102", "s103"];
const log = new Map(fs.readFileSync(path.join(from, "log.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.id, r]));
const done = (id) => log.get(id)?.end === "done" && fs.existsSync(path.join(from, `${id}.bin`));
fs.mkdirSync(path.join(out, "flops"), { recursive: true });
const rows = [];
const waits = [];
for (const f of fs.readdirSync(from).sort()) {
  const board = new RegExp(`^${pot}_app-(\\w{6})\\.bin$`).exec(f)?.[1];
  if (!board) continue;
  if (!SOURCES.every((s) => done(`${pot}_${s}-${board}`))) { waits.push(board); continue; }
  const raw = gunzipSync(fs.readFileSync(path.join(from, f)));
  const n = raw.readUInt32LE(0);
  const head = JSON.parse(raw.subarray(4, 4 + n));
  if (head.match !== `${pot}_app` || head.id !== `${pot}_app-${board}` || head.board !== board) throw new Error(`${f}: another name inside`);
  const text = raw.subarray(4, 4 + n).toString("utf8").replace(`"id":"${head.id}"`, `"id":"${pot}-${board}"`).replace(`"match":"${head.match}"`, `"match":"${pot}"`);
  if (JSON.stringify({ ...JSON.parse(text), id: 0, match: 0 }) !== JSON.stringify({ ...head, id: 0, match: 0 })) throw new Error(`${f}: more than the names would change`);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(Buffer.byteLength(text));
  const packed = gzipSync(Buffer.concat([size, Buffer.from(text), raw.subarray(4 + n)]), { level: 9 });
  if (!gunzipSync(packed).subarray(4 + Buffer.byteLength(text)).equals(raw.subarray(4 + n))) throw new Error(`${f}: the numbers would change`);
  fs.writeFileSync(path.join(out, "flops", `${pot}-${board}.bin`), packed);
  rows.push({ name: `${pot}-${board}`, row: { end: "done", sha256: createHash("sha256").update(packed).digest("hex") } });
}
fs.writeFileSync(path.join(out, "ledger.jsonl"), rows.map((r) => JSON.stringify(r) + "\n").join(""));
console.log(`${rows.length} flops ready${waits.length ? `, ${waits.length} not solved by all sources: ${waits.join(" ")}` : ""}`);
