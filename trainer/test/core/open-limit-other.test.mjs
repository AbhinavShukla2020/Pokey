// With charts the limit was not measured on, nothing changes.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { install, stopWorkers } from "./shim.mjs";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "limit-"));
const file = path.join(dir, "open-limit.json");
fs.writeFileSync(file, JSON.stringify({ charts: "others", most: 4.4 }));
install({ data: { "open-limit.json": file } });
const { openLimit, tooBig } = await import("../../web/js/open-limit.js");
const { guessed } = await import("../../web/js/engine.js");
after(async () => (await stopWorkers(), fs.rmSync(dir, { recursive: true })));

test("other charts have no limit", async () => {
  assert.equal(await openLimit(), Infinity);
  const line = "f f f r5 f r25 c".split(" ");
  assert.equal(await tooBig(line), null);
  assert.equal((await guessed(line)).size, 0);
});
