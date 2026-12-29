// For the checks: files of a folder opened by the app's own code.
import fs from "node:fs";
import zlib from "node:zlib";
export async function install(folder) {
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.fetch = async (u) => new Response(fs.readFileSync(folder + "/" + new URL(u).pathname.split("/").pop()));
  return (await import("../../web/js/tree.js")).openFlop;
}
export function* each(folder) {
  for (const f of fs.readdirSync(folder).filter((x) => x.endsWith(".bin")).sort()) {
    const b = zlib.gunzipSync(fs.readFileSync(folder + "/" + f));
    yield [f.slice(0, -4), JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)))];
  }
}
