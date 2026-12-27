import test from "node:test";
import assert from "node:assert/strict";
import { stepDown } from "../src/step-down.js";

test("root is given up after the data folder was taken over, in the right order", () => {
  const did = [];
  let uid = 0;
  const p = { getuid: () => uid, setgroups: (g) => did.push(["groups", ...g]), setgid: (g) => did.push(["gid", g]), setuid: (u) => did.push(["uid", (uid = u)]) };
  const f = { readFileSync: () => "root:x:0:0::/root:/bin/sh\nnode:x:1000:1001::/home/node:/bin/sh\n", mkdirSync() {}, readdirSync: () => ["pokey.db"], lchownSync: (...a) => did.push(a) };
  assert.equal(stepDown("/data", { RUN_AS: "node" }, p, f), true);
  assert.deepEqual(did, [["/data", 1000, 1001], ["/data/pokey.db", 1000, 1001], ["groups", 1001], ["gid", 1001], ["uid", 1000]]);
  uid = 0;
  assert.throws(() => stepDown("/data", { RUN_AS: "root" }, p, f), /no user/);
  assert.equal(stepDown("/data", {}, p, f), false);
  uid = 501;
  assert.equal(stepDown("/data", { RUN_AS: "node" }, p, f), false);
});
