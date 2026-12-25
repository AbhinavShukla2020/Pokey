// The solved flops (data/flops) and multiway pots (data/multi), wherever the app was opened. Our own server and the iPhone app have each one
// as a packed file, id.bin. The hosted copy has it as JSON that anybody can read (trainer/plain.mjs), under a name that changes with its content;
// its list says which. Both ways end in the same bytes, which Tree (tree.js) and Pot (multiway-lib.js) read.

const WORDS = { flops: ["flop", "solved flops"], multi: ["pot", "multiway pots"] };
const at = (f) => new URL("../" + f, import.meta.url).href;
/** The address of a list; `kind` is "flops" or "multi". */
export const listOf = (kind) => at(globalThis.pokeyData?.[kind] || `data/${kind}/index.json`);

/** The bytes of one solution. `list()` gives the entries of its kind. */
export async function stored(kind, id, list) {
  const sorry = () => new Error(`That ${WORDS[kind][0]} could not be loaded.`);
  if (globalThis.pokeyData?.[kind]) {
    const { file } = (await list()).find((x) => x.id === id) || {};
    if (!file) throw sorry();
    return bytesOf(new TextDecoder().decode(await whole(at(file), sorry)));
  }
  const r = await fetch(at(`data/${kind}/${id}.bin`));
  if (!r.ok) throw sorry();
  const b = await r.arrayBuffer();
  const [x, y] = new Uint8Array(b, 0, 2);
  if (x !== 0x1f || y !== 0x8b) return b; // a server may have unpacked it, and the first pots never were packed
  if (typeof DecompressionStream !== "function") throw new Error(`This browser is too old to open ${WORDS[kind][1]}. Update it to use them.`);
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

/** A file that is what its name promises (`...-<start of its sum>.json`). One that is not is asked for once more, past the browser's store. */
async function whole(u, sorry) {
  for (const how of [undefined, { cache: "reload" }]) {
    const r = await fetch(u, how);
    if (!r.ok) throw sorry();
    const b = await r.arrayBuffer();
    if (!globalThis.crypto?.subtle) return b;
    const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((v) => v.toString(16).padStart(2, "0")).join("");
    if (u.endsWith(`-${sum.slice(0, 12)}.json`)) return b;
  }
  throw sorry();
}

const NEVER = -32768; // the value of a hand that does not get there
/** The JSON of a flop or a pot as the unpacked .bin file has it, to the last byte (engine/src/bin/library.rs and multilib.rs say how that is laid out). */
export function bytesOf(text) {
  const { head, ranges = [], nodes } = JSON.parse(text);
  const lead = new TextEncoder().encode(text.split("\n", 2)[1].slice('"head":'.length, -1)); // as it was written: 4.0 stays 4.0
  const pot = !!head.streets;
  const places = pot ? head.streets.flatMap((s) => s.ranges) : [];
  const spots = pot ? head.streets.flatMap((s) => s.nodes.map((x) => [x, s.ranges[x.p].n])) : head.nodes.map((x) => [x, head.hands[x.p].length]);
  const base = 4 + lead.length;
  let size = 0;
  for (const r of places) size += 4 * r.n;
  for (const [x, n] of spots) size += pot ? (4 * x.acts.length + 1) * n : 3 * x.acts.length * n;
  const out = new ArrayBuffer(base + size);
  const see = new DataView(out);
  see.setUint32(0, lead.length, true);
  new Uint8Array(out).set(lead, 4);
  const each = (row, list, put) => {
    if (row.length !== list.length) throw new Error("a stored solution is not whole");
    for (let j = 0; j < row.length; j++) put(list[j], row[j]);
  };
  const all = new Map();
  const upTo = (n) => all.get(n) || (all.set(n, Array.from({ length: n }, (_, i) => i)), all.get(n));
  places.forEach(({ n, off }, i) => {
    each(ranges[i].hands, upTo(n), (k, v) => see.setUint16(base + off + 2 * k, v, true));
    each(ranges[i].weights, upTo(n), (k, v) => see.setUint16(base + off + 2 * (n + k), v, true));
  });
  spots.forEach(([x, n], i) => {
    const { hands = upTo(n), round, freq, ev, noise, eq } = nodes[i];
    const at = base + x.off;
    const na = x.acts.length;
    if (hands.length < n) for (let j = 0; j < na * n; j++) {
      see.setInt16(at + na * n + 2 * j, NEVER, true);
      if (pot) see.setUint8(at + 3 * na * n + j, 255);
    }
    if (hands.length < n && pot) for (let j = 0; j < n; j++) see.setUint8(at + 4 * na * n + j, 255);
    // The first action was played as often as the others leave.
    each(round, hands, (k, v) => see.setUint8(at + k, 200 - v));
    for (let a = 0; a < na; a++) {
      if (a) each(freq[a - 1], hands, (k, v) => (see.setUint8(at + a * n + k, v), see.setUint8(at + k, see.getUint8(at + k) - v)));
      each(ev[a], hands, (k, v) => see.setInt16(at + na * n + 2 * (a * n + k), v ?? NEVER, true));
      if (pot) each(noise[a], hands, (k, v) => see.setUint8(at + 3 * na * n + a * n + k, v));
    }
    if (pot) each(eq, hands, (k, v) => see.setUint8(at + 4 * na * n + k, v));
  });
  return out;
}
