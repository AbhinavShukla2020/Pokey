// Stored flops for the tests of whole ranges: those of FLOPS=<folder with id.bin and index.json>, in place of the ones of the app.
import fs from "node:fs";
import path from "node:path";
import { install } from "../core/shim.mjs";

/** {list, base(entry, steps)}: the list, and a decision there with some hand in it, as Practice makes it. */
export async function library(dir) {
  install({ library: dir ? "bare" : undefined });
  if (dir) {
    const plain = globalThis.fetch;
    globalThis.fetch = async (u) => {
      const m = /\/data\/flops\/([^/?]+)$/.exec(String(u));
      if (!m) return plain(u);
      const f = path.join(dir, m[1]);
      if (!fs.existsSync(f)) return { ok: false, status: 404 };
      const b = fs.readFileSync(f);
      return { ok: true, status: 200, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
    };
  }
  const { libraryIndex } = await import("../../web/js/tree.js");
  const { spotAt } = await import("../../web/js/range-spots.js");
  return { list: await libraryIndex(), base: (e, steps) => spotAt(e, steps) };
}
