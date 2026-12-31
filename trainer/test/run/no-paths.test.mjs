// node --test test/run/no-paths.test.mjs   A file that names a folder on this computer is never published; packed data that looks like one for six letters is.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const check = fileURLToPath(new URL("../../no-paths.sh", import.meta.url));
const stops = (text) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "paths-"));
  try {
    fs.mkdirSync(path.join(dir, "data"));
    fs.writeFileSync(path.join(dir, "data", "x.bin"), Buffer.concat([Buffer.from([0, 255, 10, 200]), Buffer.from(text), Buffer.from([0, 128])]));
    return spawnSync("sh", [check, dir]).status !== 0;
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
};

test("a folder on a computer stops it, in the middle of bytes too", () => {
  for (const t of ["/home/anna/x", "/Users/Anna/x", "file:///Users/anna", "/private/tmp/x"]) assert.ok(stops(t), t);
});
test("packed data and plain words do not", () => {
  for (const t of ["Z1scvp/home/YKLjqT//YyOkaf+/CY4M", "go to /home/ or #home", "nothing"]) assert.ok(!stops(t), t);
});
test("what cannot be read stops it as well", () => {
  assert.notEqual(spawnSync("sh", [check, path.join(os.tmpdir(), "not-there-at-all")]).status, 0);
});
