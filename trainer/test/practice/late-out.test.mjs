// Hands that another solution contradicts, and those held back until they have passed, are not in the list, and no job that writes the list brings one back (late-pack.mjs, late-out.json; bot/eval/HARDER.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const R = await import("../../web/js/late-ready.js");
const at = new URL("../../web/data/late/index.json", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const no = read(new URL("../../late-out.json", import.meta.url));
const held = new Set([...no.out, ...R.openList(no.wait).map((x) => x.name)]);
const list = R.openList(read(at));
const run = (job) => spawnSync("node", ["late-pack.mjs", job], { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" });

test("none of them is dealt, and none that is held back is also out", () => {
  assert.ok(no.out.length > 20 && held.size === no.out.length + no.wait.hands.length);
  assert.deepEqual(list.filter((x) => held.has(x.name)).map((x) => x.name), []);
  assert.deepEqual(list.filter((x) => x.rare).map((x) => x.name), [], "no hand is marked as against its own kind before it has passed");
});

test("one that is put back into the list goes out again, and nothing else changes", () => {
  const was = fs.readFileSync(at, "utf8");
  try {
    fs.writeFileSync(at, R.listText([...list, ...R.openList(no.wait).slice(0, 5)]));
    const r = run("prune");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^5 out/);
    assert.equal(fs.readFileSync(at, "utf8"), was);
  } finally {
    fs.writeFileSync(at, was);
  }
});

test("hands against their own kind are not added again without a check", () => {
  const r = run("rare");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /before it has been held against other solutions/);
});
