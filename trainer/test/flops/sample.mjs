// One solved flop that never changes, for tests that check exact hands: BTN against BB in a 4-bet pot on Kd8c5h.
// The library itself is rebuilt whenever the strategy before the flop changes, so tests cannot count on what is in it.
// Used by the shim of the node tests, and by the test server when it is started with TEST_FLOP=1.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
/** The file to serve for one below data/flops: bytes, or null when there is neither a real nor a sample one. */
export function flopBytes(file) {
  const own = path.join(here, path.basename(file));
  if (path.basename(file) === "index.json") {
    const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : [];
    const extra = JSON.parse(fs.readFileSync(own)).filter((x) => !list.some((y) => y.id === x.id));
    return Buffer.from(JSON.stringify([...list, ...extra]));
  }
  return fs.existsSync(file) ? fs.readFileSync(file) : fs.existsSync(own) ? fs.readFileSync(own) : null;
}
export const isFlop = (file) => /[\\/]data[\\/]flops[\\/][^\\/]+$/.test(file);
