// One solved flop that never changes, for tests that check exact hands: BTN against BB in a 4-bet pot on Kd8c5h.
// The library itself is rebuilt whenever the strategy before the flop changes, so tests cannot count on what is in it.
// It was solved with fewer bet sizes than its file now says: that record is made up, since the app opens no flop without the full menu (js/menu.js).
// Used by the shim of the node tests, and by the test server when it is started with TEST_FLOP=1.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listText } from "../../plain.mjs";
import { entries } from "../../web/js/stored.js";

const here = fileURLToPath(new URL("./", import.meta.url));
/** The file to serve for one below data/flops: bytes, or null when there is neither a real nor a sample one. The sample comes before a file of the same name that ships with the app. */
export function flopBytes(file) {
  const own = path.join(here, path.basename(file));
  if (path.basename(file) === "index.json") {
    const list = fs.existsSync(file) ? entries(JSON.parse(fs.readFileSync(file))) : [];
    const mine = JSON.parse(fs.readFileSync(own));
    return Buffer.from(listText([...list.filter((x) => !mine.some((y) => y.id === x.id)), ...mine])); // in the form it ships in
  }
  return fs.existsSync(own) ? fs.readFileSync(own) : fs.existsSync(file) ? fs.readFileSync(file) : null;
}
export const isFlop = (file) => /[\\/]data[\\/]flops[\\/][^\\/]+$/.test(file);
