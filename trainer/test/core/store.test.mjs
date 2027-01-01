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

test("an empty answer in a stored session is passed over, and what is stored stays as it is", async () => {
  const { flatten } = await import("../../web/js/leaks.js");
  const answer = { t: 1000, d: "rfi", k: "f:100", c: [0, 5], a: 0, g: "best", s: 0, acts: ["f", "r2.5"], f: [1, 0] };
  const disk = new Storage();
  const kept = JSON.stringify({ start: 1000, at: 5, hands: [null, answer, null] });
  disk["pokey:sessions:s1"] = kept;
  disk["pokey:sessions:s2"] = JSON.stringify({ start: 2000, at: 6, hands: [answer] });
  const a = await open({ disk });
  assert.deepEqual([a.store.get("sessions", "s1").hands.length, a.store.all("sessions").map((s) => s.hands.length)], [1, [1, 1]]);
  assert.equal(a.store.get("sessions", "s1"), a.store.get("sessions", "s1")); // the same object each time, as for a sound one
  assert.equal(flatten(a.store.all("sessions")).length, 2); // what Home, Practice and Progress all count from
  assert.equal(disk["pokey:sessions:s1"], kept);
  assert.equal(disk["pokey-dirty:sessions/s1"], undefined);
});

test("a damaged document closes no page: what is no document is passed over, and what is no list counts as an empty one", async () => {
  const good = { hands: [{ t: 1 }], start: 1, at: 1 };
  const disk = Object.assign(new Storage(), Object.fromEntries(Object.entries({ "sessions:a": [], "sessions:b": 5, "sessions:c": "x", "sessions:d": { hands: "x", asks: [null, { t: 2 }], at: 1 }, "sessions:e": good, "meta:x": [], "meta:y": { hands: 7, at: 1 } }).map(([k, v]) => ["pokey:" + k, JSON.stringify(v)])));
  const a = await open({ disk });
  const l = a.store.all("sessions");
  assert.deepEqual(l.map((x) => x.id).sort(), ["d", "e"]);
  assert.deepEqual([l.find((x) => x.id === "d").hands, l.find((x) => x.id === "d").asks], [[], [{ t: 2 }]]);
  assert.equal(a.store.get("meta", "x"), undefined);
  assert.equal(a.store.get("meta", "y").hands, 7, "elsewhere that name is a number");
  assert.equal(JSON.parse(disk["pokey:sessions:d"]).hands, "x", "what is stored stays");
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

test("notes, memory and today's session made on two devices at once count from both, and then it is quiet", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  const T = Date.now();
  const spot = (id) => ({ t: "drill", id });
  const plan = { kind: "daily", day: "2026-12-22", size: 4, todo: [spot("x"), spot("x"), spot("y"), spot("z")], done: 0, right: 0, ticks: {}, past: [{ day: "2026-12-20", done: 9, right: 5 }] };
  a.store.put("meta", "daily", plan);
  a.store.put("meta", "coach-notes", { list: [{ id: "n1", t: T, text: "one" }, { id: "n2", t: T, text: "two" }], dropped: {} });
  a.store.put("meta", "tutor-memory", { list: [{ id: "s-odds", kind: "struggled", text: "Odds", t: T, n: 1 }, { id: "e-spr", kind: "explained", text: "SPR", t: T, n: 1 }], dropped: {}, past: {}, heard: {} });
  await until(() => b.store.get("meta", "daily") && b.store.get("meta", "coach-notes") && b.store.get("meta", "tutor-memory"));
  a.offline = b.offline = true;
  await sleep(5);
  const now = Date.now();
  a.store.put("meta", "daily", { ...plan, todo: [spot("x"), spot("y"), spot("z")], done: 1, right: 1, ticks: { a1: { item: spot("x"), right: true } } });
  a.store.put("meta", "coach-notes", { list: [{ id: "n3", t: now, text: "three" }, { id: "n2", t: T, text: "two" }], dropped: { n1: now } });
  a.store.put("meta", "tutor-memory", { list: [{ id: "e-spr", kind: "explained", text: "SPR in my words", t: T, n: 1, own: true, at: now }], dropped: {}, past: { "s-odds": now }, heard: { short: 1 } });
  await sleep(10);
  b.store.put("meta", "daily", { ...plan, todo: [spot("x"), spot("z")], done: 2, right: 1, ticks: { b1: { item: spot("x"), right: false }, b2: { item: spot("y"), right: true } } });
  b.store.put("meta", "coach-notes", { list: [{ id: "n4", t: now + 5, text: "four" }, { id: "n1", t: T, text: "one" }, { id: "n2", t: T, text: "two" }], dropped: {} });
  b.store.put("meta", "tutor-memory", { list: [{ id: "s-odds", kind: "struggled", text: "Odds", t: T, n: 1 }, { id: "e-spr", kind: "explained", text: "SPR", t: now + 5, n: 2 }], dropped: {}, past: {}, heard: {} });
  a.offline = b.offline = false;
  const m = (x, id) => x.store.get("meta", id);
  const good = (x) => m(x, "daily").done === 3 && m(x, "coach-notes").list.length === 3 && m(x, "tutor-memory").list.length === 1;
  await until(() => good(a) && good(b));
  for (const x of [a, b]) {
    assert.deepEqual([m(x, "daily").right, m(x, "daily").todo], [2, [spot("z")]]);
    assert.deepEqual(m(x, "coach-notes").list.map((n) => n.id), ["n4", "n3", "n2"], "a deleted note stays deleted");
    assert.deepEqual(m(x, "tutor-memory").list.map((n) => [n.id, n.text, n.n]), [["e-spr", "SPR in my words", 2]]);
    assert.deepEqual(m(x, "tutor-memory").heard, { short: 1 });
  }
  await sleep(1500);
  const at = (x) => ["daily", "coach-notes", "tutor-memory"].map((id) => m(x, id).at);
  const was = at(b);
  await sleep(1200);
  assert.deepEqual([at(a), at(b)], [was, was]);
});

test("only `gone: true` is a deletion: a document with a list under that name reaches the other device", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  a.store.put("meta", "tutor-memory", { list: [{ id: "o-1", kind: "own", text: "I play live", t: 1 }], gone: { "l-short": 5 } });
  await until(() => b.store.get("meta", "tutor-memory")?.list.length === 1);
  a.store.remove("meta", "tutor-memory");
  await until(() => !b.store.get("meta", "tutor-memory"));
});

test("a tutor's memory from before the new name keeps what the player deleted, on every device", async () => {
  const net = new Server();
  const [a, b] = [await device(net), await device(net)];
  const x = (id, t) => ({ id, kind: "explained", text: id, t });
  a.store.put("meta", "tutor-memory", { list: [x("e-1", 1), x("e-2", 2)], dropped: {} });
  await until(() => b.store.get("meta", "tutor-memory")?.list.length === 2);
  // A device that has not updated deletes one of them.
  b.store.put("meta", "tutor-memory", { list: [x("e-2", 2)], gone: { "e-1": 50 }, heard: {} });
  await until(() => a.store.get("meta", "tutor-memory").list.length === 1 && net.doc("ann", "meta/tutor-memory").dropped);
  for (const d of [a.store.get("meta", "tutor-memory"), net.doc("ann", "meta/tutor-memory")]) {
    assert.deepEqual(d.dropped, { "e-1": 50 });
    assert.equal("gone" in d, false, "older devices would delete it");
  }
});

test("a memory that the account took for a deleted one goes up again from the device that still has it", async () => {
  const net = new Server();
  const a = await device(net);
  a.store.put("meta", "tutor-memory", { list: [{ id: "o-1", kind: "own", text: "I play live", t: 1 }], dropped: {} });
  await until(() => net.doc("ann", "meta/tutor-memory")?.list);
  const { at } = a.store.get("meta", "tutor-memory");
  const u = net.users.get("ann");
  u.docs.set("meta/tutor-memory", { kind: "meta", id: "tutor-memory", doc: { gone: true, at }, seq: ++u.seq }); // what such a server kept
  await until(() => net.doc("ann", "meta/tutor-memory").list?.length === 1);
  assert.equal(a.store.get("meta", "tutor-memory").list.length, 1);
});

test("a join settles: joining its result with either side again changes nothing", async () => {
  const { JOIN } = await import("../../web/js/join.js");
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const ids = ["l-short", "l-deep", ...Array.from({ length: 20 }, (_, i) => "e-" + i), ...Array.from({ length: 9 }, (_, i) => "s-" + i)];
  const kind = (id) => ({ l: "likes", e: "explained", s: "struggled" })[id[0]];
  const some = () => ids.filter(() => rnd(2)).map((id) => ({ id, kind: kind(id), text: id + rnd(3), t: 1 + rnd(9), n: 1 + rnd(4), ...(rnd(4) || { own: true, at: 1 + rnd(9) }) }));
  const marks = () => Object.fromEntries(ids.filter(() => !rnd(5)).map((id) => [id, rnd(9)]));
  const day = () => {
    const todo = Array.from({ length: 6 }, () => ({ id: rnd(3) }));
    const ticks = Object.fromEntries(Array.from({ length: rnd(4) }, () => ["k" + rnd(9), { item: { id: rnd(3) }, right: !!rnd(2) }]));
    return { day: "2026-12-2" + rnd(3), todo, ticks, done: Object.keys(ticks).length + rnd(2), right: Object.values(ticks).filter((x) => x.right).length, past: [{ day: "2026-12-1" + rnd(9), done: 1 + rnd(9), right: 1 }], work: rnd(2) ? { drill: "d" } : null };
  };
  const make = { "meta/coach-notes": () => ({ list: some(), dropped: marks() }), "meta/tutor-memory": () => ({ list: some(), dropped: marks(), past: marks(), heard: {} }), "meta/daily": day };
  for (const [k, f] of Object.entries(make)) for (let i = 0; i < 2000; i++) {
    const [a, b] = [f(), f()];
    const j = JOIN[k](a, b) || a;
    assert.equal(JOIN[k](j, a), null, k);
    assert.equal(JOIN[k](j, b), null, k);
    if (k === "meta/daily" && a.day === b.day) assert.ok(j.done >= Math.max(a.done, b.done) && j.right <= j.done);
  }
});

test("after signing out or signing in as somebody else the page has to start afresh", async () => {
  const net = new Server();
  const a = await device(net);
  a.store.put("sessions", "s1", { hands: [] });
  assert.equal(a.store.status.stale, false);
  await a.store.signOut({ force: true });
  assert.equal(a.store.status.stale, true, "the screens still hold what the last person did");
  const b = await open({ net });
  b.store.put("sessions", "s2", { hands: [] });
  await b.store.signIn("login", { email: "ben" });
  assert.equal(b.store.status.stale, false, "what was played before signing in goes along");
  await b.store.signIn("login", { email: "ann" });
  assert.equal(b.store.status.stale, true);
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

test("full storage: a small document that still fits does not hide that a session was not saved", async () => {
  const disk = new Storage();
  const a = await open({ disk });
  a.store.put("chats", "c1", { text: "c".repeat(500) });
  const used = () => Object.entries(disk).reduce((n, [k, v]) => n + k.length + v.length, 0);
  disk.room = used() + 200;
  a.store.put("sessions", "s1", { text: "x".repeat(400) });
  a.store.put("meta", "settings", { theme: "light" });
  assert.match(a.store.status.problem, /storage is full/);
  assert.doesNotMatch(a.store.statusText(), /^Saved/);
  assert.deepEqual([a.store.unsaved("sessions", "s1"), a.store.unsaved("meta", "settings")], [true, false]);
  a.store.remove("chats", "c1"); // room again
  assert.equal(a.store.status.problem, "");
  assert.equal(JSON.parse(disk["pokey:sessions:s1"]).text.length, 400);
});

test("full storage: once there is room again, the hands that had none are saved with the next one", async () => {
  const disk = new Storage();
  const a = await open({ disk });
  a.store.put("meta", "settings", { theme: "dark" });
  disk.room = 200;
  a.store.put("sessions", "s1", { text: "x".repeat(400) });
  assert.equal(a.store.unsaved("sessions", "s1"), true);
  disk.room = 1e6; // another page, or the player, made room
  a.store.put("sessions", "s2", { text: "y" });
  assert.equal(JSON.parse(disk["pokey:sessions:s1"] || "{}").text?.length, 400);
  assert.equal(a.store.status.problem, "");
});

test("Claude account: a browser that saves nothing is only a problem while the account is away", async () => {
  const acc = new ClaudeAccount();
  const disk = new Storage();
  disk.setItem = () => { throw new Error("SecurityError"); };
  const a = await open({ claude: acc.for(), disk });
  a.store.put("sessions", "s1", { text: "one" });
  await until(() => !a.store.status.pending);
  assert.equal(a.store.status.problem, "");
  acc.fail = true;
  a.store.put("sessions", "s2", { text: "two" });
  await until(() => a.store.status.state === "offline");
  assert.match(a.store.status.problem, /does not let the app save/);
  acc.fail = false;
  await until(() => !a.store.status.pending);
  assert.equal(a.store.status.problem, "");
});

test("Claude account: back online with nothing to send, it does not go on saying offline", async () => {
  const acc = new ClaudeAccount();
  const a = await open({ claude: acc.for() });
  await sleep(20);
  a.on.offline();
  assert.equal(a.store.status.state, "offline");
  a.on.online();
  await until(() => a.store.status.state === "synced", "", 500);
});

test("two tabs in one session: every answer is kept, once", async () => {
  const disk = new Storage();
  const hand = (t, more) => ({ t, k: "spot" + t, c: [1, 2], ...more });
  const [a, b] = [await open({ disk }), await open({ disk })];
  const mine = [hand(1), hand(2)];
  a.store.put("sessions", "s", { start: 1, hands: mine });
  // The other tab has heard nothing of it yet, and the two write in turn.
  b.store.put("sessions", "s", { start: 1, hands: [hand(1), hand(3)] });
  const tell = (to) => to.on.storage({ key: "pokey:sessions:s", newValue: disk["pokey:sessions:s"] });
  tell(a);
  a.store.put("sessions", "s", { start: 1, hands: [hand(1, { star: true }), hand(2), hand(4)] });
  tell(b);
  for (const p of [a, b]) assert.deepEqual(p.store.get("sessions", "s").hands.map((x) => x.t), [1, 2, 3, 4]);
  assert.equal(b.store.get("sessions", "s").hands[0].star, true);
  // Today's session too, where the later version used to stand alone.
  a.store.put("meta", "lessons", { done: { one: 1 } });
  b.store.put("meta", "lessons", { done: { two: 2 } });
  assert.deepEqual(Object.keys(JSON.parse(disk["pokey:meta:lessons"]).done).sort(), ["one", "two"]);
});

test("a page brought back from the browser's memory reads what other tabs did meanwhile", async () => {
  const disk = new Storage();
  const [a, b] = [await open({ disk }), await open({ disk })];
  b.store.put("cards", "k", { text: "new" });
  assert.equal(text(a, "cards", "k"), undefined);
  a.on.pageshow({ persisted: true });
  assert.equal(text(a, "cards", "k"), "new");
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

test("a note taken without a connection reaches the other device, fields it does not know and all", async () => {
  const net = new Server();
  const a = await device(net);
  const b = await device(net);
  net.fail = 503;
  const note = { kind: "note", when: 7, cards: [48, 45], seat: "CO", won: -85, session: "live-1" };
  a.store.put("meta", "note-1", note);
  a.store.put("meta", "live-1", { kind: "live", start: 5, sb: 1, bb: 2, n: 8, in: 200 });
  await sleep(600);
  assert.equal(b.store.get("meta", "note-1"), undefined);
  assert.equal(a.store.get("meta", "note-1").won, -85, "kept here meanwhile");
  net.fail = null;
  await a.store.syncNow();
  await b.store.syncNow();
  const { at, ...got } = b.store.get("meta", "note-1");
  assert.deepEqual(got, note);
  assert.equal(b.store.get("meta", "live-1").in, 200);
  assert.equal(b.store.all("sessions").length, 0);
});

test("settings with a table that does not exist are read as six seats", async () => {
  const { settings } = await import("../../web/js/settings.js");
  const { wantedSeats } = await import("../../web/js/seats.js");
  const store = await import("../../web/js/store.js");
  for (const [x, n] of [["x", 6], [null, 6], [9, 6], [0, 6], [7, 7], [8, 8], [undefined, 6]]) {
    store.put("meta", "settings", { seats: x });
    assert.equal(settings().seats, n, String(x));
    assert.ok([6, 7, 8].includes(wantedSeats()), `${x}: ${wantedSeats()} seats to deal for`);
  }
});
