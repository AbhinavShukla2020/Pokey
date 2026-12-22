// Documents across devices: a fake server, a fake Claude account, bad connections and full storage.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { ClaudeAccount, page, Server, sleep, Storage, until } from "./device.mjs";

const pages = [];
const open = async (o) => {
  const p = await page(o);
  pages.push(p);
  return p;
};
after(() => pages.forEach((p) => p.close()));
/** A page signed in to `who`. */
const device = async (net, who = "ann", o = {}) => {
  const p = await page({ net, start: false, ...o });
  pages.push(p);
  p.who = who;
  await p.store.open();
  await until(() => p.store.status.state === "synced", "first sync");
  return p;
};
const text = (p, kind, id) => p.store.get(kind, id)?.text;

test("no account: everything stays on the device and survives a restart", async () => {
  const disk = new Storage();
  const a = await open({ disk });
  assert.deepEqual([a.store.status.where, a.store.status.state], ["device", "local"]);
  a.store.put("sessions", "s1", { id: "not kept", text: "one" });
  a.store.put("chats", "c1", { text: "two" });
  a.store.remove("chats", "c1");
  assert.deepEqual(a.store.all("sessions").map((d) => [d.id, d.text]), [["s1", "one"]]);
  a.close();
  disk["pokey:sessions:broken"] = "{not json"; // one bad record must not hide the others
  const b = await open({ disk });
  assert.equal(text(b, "sessions", "s1"), "one");
  assert.equal(b.store.get("chats", "c1"), undefined);
});

test("two devices: writes, changes and deletions reach the other one", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  a.store.put("sessions", "s1", { text: "one" });
  await until(() => text(b, "sessions", "s1") === "one");
  b.store.put("sessions", "s1", { text: "two" });
  await until(() => text(a, "sessions", "s1") === "two");
  a.store.remove("sessions", "s1");
  await until(() => !b.store.get("sessions", "s1"));
  await until(() => !a.store.status.pending && !b.store.status.pending);
  assert.equal(net.doc("ann", "sessions/s1").gone, true);
  const c = await device(net);
  assert.equal(c.store.get("sessions", "s1"), undefined, "a new device does not bring it back");
});

test("the newest version wins, whatever order devices come back in", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  a.store.put("cards", "k", { text: "start" });
  await until(() => text(b, "cards", "k") === "start");
  a.offline = b.offline = true;
  a.store.put("cards", "k", { text: "older" });
  await sleep(10);
  b.store.put("cards", "k", { text: "newer" });
  b.offline = false;
  await until(() => net.doc("ann", "cards/k").text === "newer");
  a.offline = false;
  await until(() => text(a, "cards", "k") === "newer");
  await sleep(100);
  assert.deepEqual([text(a, "cards", "k"), text(b, "cards", "k"), net.doc("ann", "cards/k").text], ["newer", "newer", "newer"]);
});

test("a deletion beats an older change, and a later change beats the deletion", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  for (const k of ["x", "y"]) a.store.put("cards", k, { text: "start" });
  await until(() => b.store.get("cards", "x") && b.store.get("cards", "y"));
  a.offline = b.offline = true;
  a.store.put("cards", "x", { text: "changed first" });
  a.store.remove("cards", "y");
  await sleep(10);
  b.store.remove("cards", "x");
  b.store.put("cards", "y", { text: "changed last" });
  a.offline = b.offline = false;
  await until(() => !a.store.get("cards", "x") && text(a, "cards", "y") === "changed last" && !a.store.status.pending && !b.store.status.pending);
  assert.equal(b.store.get("cards", "x"), undefined);
  assert.equal(text(b, "cards", "y"), "changed last");
});

test("a device with a fast clock does not freeze a document", async () => {
  const net = new Server();
  const [a, b] = [await device(net, "ann", { clock: 86400e3 }), await device(net)];
  a.store.put("meta", "lessons", { text: "from tomorrow" });
  await until(() => text(b, "meta", "lessons") === "from tomorrow");
  b.store.put("meta", "lessons", { text: "after it" });
  await until(() => text(a, "meta", "lessons") === "after it");
});

test("lessons read on one device and proved on another both count", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  a.offline = b.offline = true;
  a.store.put("meta", "lessons", { done: { odds: 1 }, mastery: { odds: { at: 1, right: 8, of: 8 } } });
  await sleep(10);
  b.store.put("meta", "lessons", { done: { turn: 2 }, mastery: { turn: { at: 2, right: 7, of: 8 } } });
  a.offline = b.offline = false;
  const all = (x) => Object.keys(x.store.get("meta", "lessons")?.mastery || {}).sort().join() === "odds,turn" && Object.keys(x.store.get("meta", "lessons").done).length === 2;
  await until(() => all(a) && all(b));
  assert.ok(all(a) && all(b));
});

test("a short check made on one device is kept when the other saves its lessons later", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  const odds = { at: 1, right: 8, of: 8 };
  a.offline = b.offline = true;
  a.store.put("meta", "lessons", { done: { odds: 1 }, mastery: { odds: { ...odds, seen: 50, box: 1 } } });
  await sleep(10);
  b.store.put("meta", "lessons", { done: { odds: 1, turn: 2 }, mastery: { odds } });
  a.offline = b.offline = false;
  const all = (x) => x.store.get("meta", "lessons")?.mastery.odds.box === 1 && x.store.get("meta", "lessons").done.turn === 2;
  await until(() => all(a) && all(b));
  assert.ok(all(a) && all(b));
});

test("best runs and hands done with count from both devices, and the two do not pass them back and forth", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  a.offline = b.offline = true;
  const many = (p) => Array.from({ length: 300 }, (_, i) => p + i);
  a.store.put("meta", "quickfire", { mode: "sixty", levels: { odds: 4 }, best: { odds: { streak: 20 }, mix: { sixty: 9 } } });
  a.store.put("meta", "review", { kind: "review", done: ["x", "y"] });
  a.store.put("meta", "lessons", { done: { odds: 1 } });
  await sleep(10);
  b.store.put("meta", "quickfire", { mode: "endless", levels: { odds: 2 }, best: { odds: { streak: 5, sixty: 7 } } });
  b.store.put("meta", "review", { kind: "review", done: ["y", "z"] });
  a.offline = b.offline = false;
  const best = (x) => JSON.stringify(x.store.get("meta", "quickfire")?.best);
  const good = (x) => x.store.get("meta", "quickfire").best.odds?.streak === 20 && x.store.get("meta", "quickfire").best.mix?.sixty === 9 && x.store.get("meta", "quickfire").best.odds.sixty === 7 && x.store.get("meta", "review").done.length === 3;
  await until(() => good(a) && good(b));
  assert.ok(good(a) && good(b), best(a) + best(b));
  assert.equal(b.store.get("meta", "quickfire").levels.odds, 2, "the later device's level stands");
  // Lists that are too long together: the later one stands, and it goes quiet.
  a.offline = b.offline = true;
  a.store.put("meta", "review", { kind: "review", done: many("a") });
  await sleep(10);
  b.store.put("meta", "review", { kind: "review", done: many("b") });
  a.offline = b.offline = false;
  await until(() => a.store.get("meta", "review").done[0] === "b0" && b.store.get("meta", "review").done[0] === "b0");
  const at = b.store.get("meta", "review").at;
  await sleep(1500);
  assert.equal(b.store.get("meta", "review").at, at);
  assert.equal(a.store.get("meta", "review").done.length, 300);
});

test("offline: changes wait, survive a restart, are counted, and go up without help", async () => {
  const net = new Server();
  const disk = new Storage();
  const a = await device(net, "ann", { disk });
  a.offline = true;
  for (let i = 0; i < 12; i++) a.store.put("sessions", "s" + i, { text: "t" + i });
  a.store.put("sessions", "s0", { text: "final" });
  assert.equal(a.store.status.pending, 12);
  await until(() => a.store.status.state === "offline");
  assert.match(a.store.statusText(), /Offline/);
  a.close();
  const b = await page({ disk, net, start: false });
  pages.push(b);
  b.who = "ann";
  b.offline = true;
  await b.store.open();
  assert.equal(b.store.all("sessions").length, 12, "still readable offline");
  assert.equal(b.store.status.pending, 12);
  b.offline = false;
  await until(() => net.users.get("ann").docs.size === 12 && !b.store.status.pending, "sent by itself");
  assert.equal(net.doc("ann", "sessions/s0").text, "final");
  assert.equal(b.store.status.state, "synced");
});

test("a change made while an older version is on its way is sent too", async () => {
  const net = new Server();
  const a = await device(net);
  for (let i = 0; i < 40; i++) {
    a.store.put("sessions", "s", { text: "v" + i });
    await sleep(3);
  }
  await until(() => !a.store.status.pending);
  assert.equal(net.doc("ann", "sessions/s").text, "v39");
});

test("refused writes are reported, kept, and tried again", async () => {
  const net = new Server();
  const a = await device(net);
  net.fail = 413;
  a.store.put("sessions", "s", { text: "kept" });
  await until(() => a.store.status.problem);
  assert.match(a.store.status.problem, /cannot be saved/);
  assert.doesNotMatch(a.store.statusText(), /^Synced/);
  assert.equal(a.store.status.pending, 1);
  net.fail = null;
  assert.equal(await a.store.flush(), 0);
  assert.equal(net.doc("ann", "sessions/s").text, "kept");
  assert.equal(a.store.status.problem, "");
  net.fail = 500;
  a.store.put("sessions", "s", { text: "later" });
  await until(() => a.store.status.state === "offline");
  assert.equal(a.store.status.pending, 1);
  net.fail = null;
  await until(() => net.doc("ann", "sessions/s").text === "later", "tried again by itself");
});

test("full storage is reported when nothing else holds the hands", async () => {
  const disk = new Storage();
  const a = await open({ disk });
  a.store.put("sessions", "s1", { text: "fits" });
  disk.room = 200;
  a.store.put("sessions", "s2", { text: "x".repeat(400) });
  assert.match(a.store.status.problem, /storage is full/);
  assert.equal(text(a, "sessions", "s2").length, 400, "usable until the page closes");
});

test("a browser that saves nothing is not called saved", async () => {
  const disk = new Storage();
  disk.setItem = () => { throw new Error("SecurityError"); };
  const a = await open({ disk });
  a.store.put("sessions", "s1", { text: "one" });
  assert.equal(text(a, "sessions", "s1"), "one", "the visit itself goes on");
  assert.match(a.store.status.problem, /does not let the app save/);
  assert.equal(a.store.statusText(), "Not saved on this device");
});

test("full storage with an account: old history makes way, nothing unsent is dropped", async () => {
  const net = new Server();
  const disk = new Storage();
  const a = await device(net, "ann", { disk });
  a.store.put("sessions", "old", { text: "o".repeat(300) });
  await until(() => !a.store.status.pending);
  a.offline = true;
  a.store.put("sessions", "unsent", { text: "u".repeat(300) });
  disk.room = Object.entries(disk).reduce((n, [k, v]) => n + k.length + v.length, 0) + 60;
  a.store.put("sessions", "new", { text: "n".repeat(150) });
  const has = (id) => Object.keys(disk).some((k) => k.endsWith("sessions:" + id));
  assert.deepEqual([has("old"), has("unsent"), has("new")], [false, true, true]);
});

test("changing accounts on one device mixes nothing", async () => {
  const net = new Server();
  const disk = new Storage();
  const a = await open({ disk, net });
  a.store.put("sessions", "guest", { text: "before signing in" });
  await a.store.signIn("signup", { email: "ann" });
  await until(() => net.doc("ann", "sessions/guest"), "hands played before signing in move to the account");
  a.store.put("chats", "secret", { text: "ann only" });
  assert.deepEqual(await a.store.signOut(), { ok: true, left: 0 });
  assert.ok(net.doc("ann", "chats/secret"), "sent before leaving");
  assert.equal(a.store.all("chats").length + a.store.all("sessions").length, 0);
  assert.ok(!JSON.stringify({ ...disk }).includes("ann only"));
  await a.store.signIn("login", { email: "bob" });
  a.store.put("sessions", "b1", { text: "bob" });
  await until(() => net.doc("bob", "sessions/b1"));
  assert.deepEqual([...net.users.get("bob").docs.keys()], ["sessions/b1"]);
  await a.store.signOut();
  await a.store.signIn("login", { email: "ann" });
  await until(() => text(a, "chats", "secret") === "ann only");
  assert.equal(a.store.get("sessions", "b1"), undefined);
});

test("signing out offline warns instead of losing hands; another account never gets them", async () => {
  const net = new Server();
  const disk = new Storage();
  const a = await device(net, "ann", { disk });
  a.offline = true;
  a.store.put("sessions", "s", { text: "unsent" });
  assert.deepEqual(await a.store.signOut(), { ok: false, left: 1, only: false });
  assert.equal(text(a, "sessions", "s"), "unsent");
  a.close();
  const b = await device(net, "bob", { disk }); // the server says somebody else is signed in now
  await sleep(100);
  assert.equal(b.store.get("sessions", "s"), undefined);
  assert.equal(net.doc("bob", "sessions/s"), undefined);
  b.close();
  await device(net, "ann", { disk });
  await until(() => net.doc("ann", "sessions/s")?.text === "unsent", "goes to its own account in the end");
});

test("Claude account: two devices, deletions, and an old change that does not overwrite a newer one", async () => {
  const acc = new ClaudeAccount();
  const disk = new Storage();
  const list = () => acc.lists.get("data/users/u1/lists/sessions");
  const a = await open({ claude: acc.for(), disk });
  assert.deepEqual([a.store.status.where, a.store.status.state], ["claude", "synced"]);
  a.store.put("sessions", "s", { text: "one" });
  await until(() => list()?.get("s")?.text === "one" && !a.store.status.pending);
  acc.fail = true;
  a.store.put("sessions", "s", { text: "older, unsent" });
  await until(() => a.store.status.state === "offline");
  assert.equal(a.store.status.pending, 1, "a failed write is shown");
  a.close();
  acc.heard.clear();
  acc.fail = false;
  await sleep(10);
  const b = await open({ claude: acc.for() });
  await until(() => text(b, "sessions", "s") === "one");
  b.store.put("sessions", "s", { text: "newer" });
  await until(() => list().get("s").text === "newer");
  const a2 = await open({ claude: acc.for(), disk });
  await until(() => text(a2, "sessions", "s") === "newer");
  await sleep(100);
  assert.equal(list().get("s").text, "newer");
  b.store.remove("sessions", "s");
  await until(() => !a2.store.get("sessions", "s"));
  assert.equal(list().get("s").gone, true);
});

test("Claude account: a failed write is sent again without a restart", async () => {
  const acc = new ClaudeAccount();
  const a = await open({ claude: acc.for() });
  await sleep(20);
  acc.fail = true;
  a.store.put("cards", "k", { text: "x" });
  await until(() => a.store.status.state === "offline");
  acc.fail = false;
  await until(() => acc.lists.get("data/users/u1/lists/cards").get("k")?.text === "x");
  await until(() => a.store.status.state === "synced" && !a.store.status.pending);
});

test("Claude account: a write sent before the account has answered does not cover a newer one", async () => {
  const acc = new ClaudeAccount();
  const disk = new Storage();
  const a = await open({ claude: acc.for(), disk });
  a.store.put("meta", "settings", { text: "old" });
  await until(() => !a.store.status.pending);
  acc.fail = true;
  a.store.put("meta", "settings", { text: "old, unsent" });
  await until(() => a.store.status.state === "offline");
  a.close();
  acc.heard.clear();
  acc.fail = false;
  await sleep(10);
  acc.lists.get("data/users/u1/lists/meta").set("settings", { text: "newer", at: Date.now() });
  acc.silent = true;
  const b = await open({ claude: acc.for(), disk });
  await sleep(900); // longer than the 15 s after which waiting changes go up anyway
  assert.equal(acc.lists.get("data/users/u1/lists/meta").get("settings").text, "newer");
  assert.equal(text(b, "meta", "settings"), "newer");
});

test("Claude account: a listener that ends is started again", async () => {
  const acc = new ClaudeAccount();
  const a = await open({ claude: acc.for() });
  await sleep(20);
  const dead = [...acc.heard];
  acc.heard.clear();
  dead.forEach((l) => l.error({ code: "unavailable" }));
  assert.equal(a.store.status.state, "offline");
  acc.lists.get("data/users/u1/lists/cards").set("k", { text: "from the phone", at: Date.now() });
  await until(() => text(a, "cards", "k") === "from the phone");
  await until(() => a.store.status.state === "synced");
});

test("Claude account: what it will never take is named and does not stop the rest", async () => {
  const acc = new ClaudeAccount();
  acc.refuse = (k) => k === "big" && "quota_exceeded";
  const a = await open({ claude: acc.for() });
  await sleep(20);
  a.store.put("chats", "big", { text: "x" });
  a.store.put("cards", "k", { text: "y" });
  await until(() => acc.lists.get("data/users/u1/lists/cards").get("k"));
  await until(() => /storage is full/.test(a.store.status.problem));
  assert.equal(a.store.status.state, "synced");
});

test("Claude account: storage that opens late is still used", async () => {
  const acc = new ClaudeAccount();
  const real = acc.for();
  let late = false;
  const a = await open({ claude: { use: (n) => (late ? real.use(n) : new Promise(() => {})) } });
  assert.equal(a.store.status.where, "device");
  a.store.put("cards", "k", { text: "x" });
  late = true;
  await until(() => a.store.status.where === "claude", "", 5000);
  await until(() => acc.lists.get("data/users/u1/lists/cards")?.get("k")?.text === "x");
});

test("changes in another tab show up here", async () => {
  const disk = new Storage();
  const a = await open({ disk });
  let told = 0;
  a.store.watch(() => told++);
  a.on.storage({ key: "pokey:cards:k", newValue: JSON.stringify({ text: "tab two", at: Date.now() }) });
  assert.equal(text(a, "cards", "k"), "tab two");
  await until(() => told);
});
