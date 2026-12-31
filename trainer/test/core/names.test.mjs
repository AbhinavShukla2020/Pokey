// A name lost from an import in a merge shows only when that line runs. This reads every module instead.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("every name used in a module is imported or declared there", () => {
  const r = spawnSync(process.execPath, ["--expose-internals", fileURLToPath(new URL("names.cjs", import.meta.url)), fileURLToPath(new URL("../../web/js", import.meta.url))], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
