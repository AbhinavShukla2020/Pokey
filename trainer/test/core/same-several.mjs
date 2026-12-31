// Three-way solves and the bot table, two engine files side by side: node trainer/test/core/same-several.mjs OLD.wasm NEW.wasm PREFLOP.bin TRAINER SPEC.. (specs as in bot/exact/src/follow.rs)
// The clock ticks once per look, so a solve that stops by the clock stops at the same round in both.
import fs from "fs";
const [, , fa, fb, bp, T] = process.argv;
const { act, deal, fromToken, shuffled } = await import(T + "/web/js/dealer.js");
const { askSeat, publicView } = await import(T + "/web/js/playbot.js");
const enc = new TextEncoder(), dec = new TextDecoder();
async function eng(f) {
  const m = await WebAssembly.compile(fs.readFileSync(f)); let t = 0; const imp = {};
  for (const i of WebAssembly.Module.imports(m)) (imp[i.module] ??= {})[i.name] = /now|time/.test(i.name) ? () => (t += 0.05) : () => 0;
  const x = (await WebAssembly.instantiate(m, imp)).exports; x._initialize?.();
  const put = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return p; };
  const b = fs.readFileSync(bp); x.load(put(b), b.length);
  return { reset: () => (t = 0), ask: (q) => { const b = enc.encode(JSON.stringify(q)); const p = put(b); const r = BigInt.asUintN(64, x.call(p, b.length)); x.free(p, b.length); const [o, n] = [Number(r >> 32n), Number(r & 0xffffffffn)]; const s = dec.decode(new Uint8Array(x.memory.buffer, o, n)); x.free(o, n); return s; } };
}
const E = [await eng(fa), await eng(fb)];
const n = {};
const note = (what, ok, more = "") => { (n[what] ??= [0, 0])[ok ? 0 : 1]++; if (!ok && n[what][1] < 4) console.log("DIFFERENT", what, more); };
const both = (what, q, tell = "") => { E.forEach((e) => e.reset()); const [a, b] = E.map((e) => e.ask(q)); if (/^\{"error"/.test(a)) console.log("ERROR", what, a.slice(0, 160)); let i = 0; while (i < a.length && a[i] === b[i]) i++; note(what, a === b, a === b ? "" : `${tell} at ${i}: ${a.slice(Math.max(0, i - 30), i + 40)} | ${b.slice(Math.max(0, i - 30), i + 40)}`); return [a, b]; };
/* several players: the play and equities have to be the same whatever a price is; prices are counted apart */
for (const file of process.argv.slice(6)) {
  const l = fs.readFileSync(file, "utf8").split("\nmarks")[0].trim().split("\n"); const g = (k) => l.find((x) => x.startsWith(k + " "))?.slice(k.length + 1);
  const seats = l.slice(l.findIndex((x) => x.startsWith("seats ")) + 1).map((x) => { const [stack, put, ...r] = x.split(" "); return { stack: +stack, in: +put, range: r.map((y) => y.split(":").map(Number)) }; });
  const agg = +g("agg"); const name = file.split("/").at(-1);
  both("several: begin", { op: "multi", board: g("board"), pot: +g("pot"), agg: agg < 0 ? undefined : agg, seats }, name);
  both("several: solve", { op: "multiMore", iters: 300, ms: 1e9 }, name); both("several: solve on", { op: "multiMore", iters: 700, ms: 1e9 }, name);
  const [a, b] = both("several: whole answer", { op: "multiStreet" }, name).map((x) => JSON.parse(x));
  both("several: one decision", { op: "multiNode" }, name);
  const bytes = [a, b].map((x) => Buffer.from(x.data, "base64"));
  note("several: decisions, ranges, order", JSON.stringify({ ...a.street, nodes: a.street.nodes.map((x) => ({ ...x })) }) === JSON.stringify(b.street), name);
  for (const x of a.street.nodes) {
    const list = a.street.ranges[x.p].n; const na = x.acts.length; const at = x.off + (a.street.at0 || 0);
    const cut = (i, j) => bytes[0].subarray(at + i, at + j).equals(bytes[1].subarray(at + i, at + j));
    note("several: how often, by hand", cut(0, na * list), name); note("several: equity, by hand", cut(4 * na * list, (4 * na + 1) * list), name); note("several: prices of a decision", cut(na * list, 4 * na * list), name);
  }
}
/* the bot table: whole hands, every decision asked of both, going on with the first one's */
let u = 7; const rnd = () => ((u = (u * 1103515245 + 12345) % 2147483648) / 2147483648);
globalThis.HANDS = 0;
for (const players of [2, 3, 6]) for (const kind of ["balanced", "station", "nit", "maniac"]) for (let k = 0; k < 6; k++) {
  const h = deal(Array(players).fill(10000), { deck: shuffled(rnd) });
  const g = { h, id: `${players}${kind}${k}`, seed: 11 + k, hero: 0 };
  for (let s = 0; s < 60 && !h.done; s++) {
    const seat = h.toAct; const [a] = both(`table: decide, ${players} players`, askSeat(g, seat, kind, 40), g.id);
    if (h.street > 0) { both("table: ranges", { ...publicView(g), do: "ranges" }, g.id); both("table: think", { ...publicView(g), do: "think", ms: 20 }, g.id); }
    const x = JSON.parse(a); if (x.error) break; act(h, fromToken(h, x.act));
  }
  HANDS++;
}
for (const [k, [a, b]] of Object.entries(n)) console.log(`${k}: ${a} the same, ${b} different`);
console.log(HANDS, "hands at the table");
