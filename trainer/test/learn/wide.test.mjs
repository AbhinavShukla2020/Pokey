// The sentences of the course on more flops than the lessons show. Without wide.json (`jobs.sh evidence`) only the
// lessons' own flops are looked at, and evidence solved with other charts is left alone.
import test from "node:test";
import assert from "node:assert/strict";
import * as claims from "./claims.mjs";
import { WIDER, extra, run, stale } from "./wide.mjs";

test.after(() => claims.stop());
test("what the lessons say holds on most flops of its kind", async (t) => {
  assert.deepEqual(Object.keys(WIDER).filter((k) => !claims.names.includes(k)), [], "no sentence needs these");
  if (stale) return t.skip("wide.json was solved with other charts: trainer/jobs.sh evidence");
  if (!extra) t.diagnostic("no wide.json yet: only the lessons' own flops");
  const bad = Object.entries(await run()).filter(([, r]) => !r.ok).map(([k, r]) => `${k}: ${r.held ?? "?"} of ${r.of ?? "?"}`);
  assert.deepEqual(bad, [], "node trainer/test/learn/wide.mjs names the sentences");
});
