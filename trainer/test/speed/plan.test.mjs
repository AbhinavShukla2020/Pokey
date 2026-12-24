// Home makes a week's plan as soon as it opens, which on a new device is before the account has answered. That plan knows nothing
// of the player and must not take the place of the real one.   node --test trainer/test/speed/plan.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { ClaudeAccount, Server, page, sleep, until } from "../core/device.mjs";

const real = { kind: "plan", plan: { topic: "cbet", made: 5, ticked: { study: 9 } } };
const empty = { kind: "plan", plan: { topic: "opens", made: 7 } };

test("a plan made while the account opens gives way to the account's, on Claude", async (t) => {
  const acc = new ClaudeAccount();
  const old = await page({ claude: acc.for() });
  t.after(() => old.close());
  old.store.put("meta", "plan", real);
  await until(() => old.store.status.pending === 0 && old.store.status.state === "synced");
  await sleep(20);
  const own = acc.for();
  const fresh = await page({ claude: { use: async (n) => (await sleep(20), own.use(n)) }, start: false });
  t.after(() => fresh.close());
  const opening = fresh.store.open();
  assert.equal(fresh.store.status.state, "starting");
  fresh.store.put("meta", "plan", empty);
  await opening;
  await sleep(150);
  assert.equal(fresh.store.get("meta", "plan").plan.topic, "cbet");
  assert.equal(old.store.get("meta", "plan").plan.topic, "cbet", "the first device keeps it too");
});
test("and on our own server, where one made before signing in still goes to an account without any", async (t) => {
  const net = new Server();
  const a = await page({ net });
  t.after(() => a.close());
  a.store.put("meta", "plan", real);
  await a.store.signIn("signup", { email: "ana" });
  await until(() => net.doc("ana", "meta/plan"));
  assert.equal(net.doc("ana", "meta/plan").plan.topic, "cbet");
  a.store.put("meta", "plan", { ...real, plan: { ...real.plan, topic: "turn" } });
  await until(() => net.doc("ana", "meta/plan").plan.topic === "turn");
  const b = await page({ net });
  t.after(() => b.close());
  b.store.put("meta", "plan", empty);
  await b.store.signIn("login", { email: "ana" });
  await sleep(150);
  assert.equal(net.doc("ana", "meta/plan").plan.topic, "turn");
  assert.equal(b.store.get("meta", "plan").plan.topic, "turn");
});
