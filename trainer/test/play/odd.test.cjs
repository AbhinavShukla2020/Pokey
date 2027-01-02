// NODE_PATH=<playwright>/node_modules node odd.test.cjs   Odd moments at the table: double taps, and a reload while the last hand is still being solved.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  p.setDefaultTimeout(90000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  // With `slow` set, solves for grading take three seconds longer, whatever the machine.
  await p.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...more) {
      if (window.slow && m?.req?.do === "review") return void setTimeout(() => send.call(this, m, ...more), 3000);
      return send.call(this, m, ...more);
    };
  });
  const table = () => p.evaluate(() => import("/js/store.js").then((m) => {
    const d = m.get("meta", "play");
    const g = JSON.parse(d.g);
    return { id: g.id, no: d.no, sid: d.sid, stats: d.stats, over: g.over, counted: g.counted.length, mine: g.h.log.filter((e) => e.p === g.hero).length, streets: g.h.log.filter((e) => e.p === g.hero).map((e) => e.street) };
  }));
  const next = p.locator(".playdock .nexthand");
  const turn = () => p.waitForFunction(() => document.querySelector(".playdock .playacts") || document.querySelector(".playdock .nexthand"));
  const passive = () => p.locator(".playdock .act", { hasText: /call|check/i }).first().click({ timeout: 2000 }).catch(() => {});

  await p.goto(url + "#play");
  await p.waitForSelector(".playsit");
  await p.locator(".playlobby button", { hasText: "Heads-up" }).click();
  await p.locator(".playlobby button", { hasText: "Calling stations" }).click();
  for (const l of await p.locator(".playopts input").all()) if (await l.isChecked()) await l.uncheck();
  await p.click(".playsit");

  // The decisions of every finished hand, by hand. An answer may come a hand or two later: it is the player's own all the same, and counts once.
  const made = new Map();
  const allMade = () => [...made.values()].reduce((a, b) => a + b, 0);
  // Heads-up the player is first to act on every other hand, right where "Next hand" was.
  let taps = 0;
  let acted = 0;
  for (let i = 0; i < 90 && taps < 5; i++) {
    await turn();
    if (await next.count()) {
      await p.waitForTimeout(400);
      const was = await table();
      made.set(was.id, was.mine);
      await next.dblclick();
      await p.waitForTimeout(150);
      const now = await table();
      taps++;
      if (now.no !== was.no + 1 || now.mine) acted++;
    } else {
      await p.waitForTimeout(360);
      await passive();
    }
    await p.waitForTimeout(100);
  }
  ok(taps === 5 && !acted, `a double tap on Next hand deals one hand and decides nothing (${acted} of ${taps} did)`);

  // End a hand with a river decision and reload before its answer is there, with an answer to a hand before it still open as well.
  let cut = null;
  await p.evaluate(() => (window.slow = true));
  for (let i = 0; i < 200 && !cut; i++) {
    await turn();
    if (await next.count()) {
      const t = await table();
      made.set(t.id, t.mine);
      const before = allMade() - t.stats.graded - t.stats.ungraded - (t.mine - t.counted); // still open from the hands before
      if (t.streets.includes(3) && t.counted < t.mine && before > 0) cut = { ...t, before };
      else await p.waitForTimeout(400), await next.click();
    } else await p.waitForTimeout(360), await passive();
    await p.waitForTimeout(30);
  }
  ok(cut, `a hand ends before its last answers are there, and before one of an earlier hand (${cut?.before})`);
  if (cut) {
    await p.reload();
    await p.waitForSelector(".playdock");
    const want = allMade();
    const seen = () => p.evaluate(() => import("/js/store.js").then((m) => { const s = m.get("meta", "play").stats; return s.graded + s.ungraded; }));
    for (let i = 0; i < 90 && (await seen()) < want; i++) await p.waitForTimeout(1000);
    await p.waitForTimeout(2000); // time for one too many
    const twice = await p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").flatMap((s) => s.hands).filter((x) => x.d === "play").map((x) => [x.x.hand, x.s, x.x.line, x.x.did].join("|")).filter((x, i, l) => l.indexOf(x) !== i)));
    ok((await seen()) === want && !twice.length, `after a reload every decision of every hand is counted, and once (${await seen()} of ${want}, ${cut.before} waited from earlier hands, ${cut.mine - cut.counted} from the last; twice: ${twice.join(", ") || "none"})`);
    await p.click(".handsbtn");
    await p.locator(".playsheet .playhands button").last().click();
    await p.click(".playreplay [aria-label=Forward]");
    const notes = await p.evaluate(() => Promise.all([import("/js/store.js"), import("/js/model.js")]).then(([m, q]) => m.all("sessions").flatMap((s) => s.hands).filter((x) => x.d === "play" && q.counts(x.g)).length));
    ok(notes === (await table()).stats.graded, "the history holds every graded decision");
    ok(!/still working/.test(await p.locator(".playreplay").innerText()), "nothing waits for ever");
    const after = await table();
    ok(after.sid !== cut.sid, "after a reload answers go into a session of their own");
  }
  // Get up while the last answers are still being worked out: they belong to the session all the same.
  for (let i = 0; i < 3 && (await p.locator(".playsheet").count()); i++) await p.keyboard.press("Escape"), await p.waitForTimeout(500);
  let left = null;
  await p.evaluate(() => (window.slow = true));
  for (let i = 0; i < 300 && !left; i++) {
    await turn();
    if (await next.count()) {
      const t = await table();
      made.set(t.id, t.mine);
      if (t.streets.includes(3) && t.counted < t.mine) left = t;
      else await p.waitForTimeout(400), await next.click();
    } else await p.waitForTimeout(360), await passive();
    await p.waitForTimeout(30);
  }
  ok(left, "another hand ends before its last answers are there");
  if (left) {
    await p.click(".playquit");
    await p.locator(".playends button", { hasText: "Leave the table" }).click();
    await p.waitForSelector(".playsit");
    const want = allMade();
    const of = () => p.evaluate(() => Promise.all([import("/js/store.js"), import("/js/model.js")]).then(([m, q]) => m.all("sessions").filter((s) => s.mode === "play").reduce((n, s) => n + s.hands.filter((x) => q.counts(x.g)).length + s.play.ungraded, 0)));
    for (let i = 0; i < 90 && (await of()) < want; i++) await p.waitForTimeout(1000);
    ok((await of()) === want, `answers that come after leaving are kept (${await of()} of ${want})`);
    ok(!(await p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "play")))), "and the table stays left");
  }
  // A table saved by an older version, with an answer in its totals that was graded by nothing: it is left out when the table comes back.
  await p.evaluate(async () => {
    const s = await import("/js/store.js");
    const { preKey } = await import("/js/model.js");
    const a = { d: "play", c: [51, 46], b: [], p: "UTG", acts: ["f", "c", "r12"], a: 0, pot: 9, t: Date.now() };
    s.put("sessions", "play-old", { start: Date.now() + 1000, drill: "play", mode: "play", play: { n: 6, kind: "station", hands: 40, won: -12, evLost: 6.5, ungraded: 0, sq: 900 }, hands: [
      { ...a, k: preKey(["c", "f", "f", "f", "r4", "f"]), s: 0, f: [33, 33, 33], g: "best", l: null, n: "UTG", x: { hand: "old1" } },
      { ...a, k: "play|x", s: 2, b: [45, 24, 13, 0], f: [90, 5, 5], g: "blunder", l: 4, n: "UTG vs BB, raised pot", x: { hand: "old1" } },
      { ...a, k: "play|y", s: 2, b: [45, 24, 13, 0], f: [90, 5, 5], g: "mistake", l: 2.5, n: "UTG vs BB, raised pot", x: { hand: "old2", rg: 1 } }] });
    s.put("meta", "play", { v: 1, cfg: { n: 6, kind: "station", fast: false, auto: false, speed: "quick" }, no: 40, button: 0, run: [], sid: null, g: null, players: Array.from({ length: 6 }, (_, i) => ({ kind: i ? "station" : "you", stack: 10000 })),
      stats: { hands: 40, won: -12, sq: 900, seen: 40, vp: 20, pf: 5, evLost: 6.5, graded: 3, mistakes: 2, ungraded: 0, by: { best: 1, blunder: 1, mistake: 1 } } });
  });
  await p.waitForTimeout(800);
  await p.addInitScript(() => (globalThis.pokeyLate = "on")); // both are turns: seen with their grades, or nothing would be left to tell them apart
  await p.reload();
  await p.waitForSelector(".playstage .felt");
  await p.waitForTimeout(500);
  await p.locator(".handsbtn").click();
  const total = async () => (await p.locator(".playsheet .playstats div", { hasText: "given up" }).innerText()).replace(/\s+/g, " ").trim();
  await p.waitForSelector(".playsheet .playstats");
  const said = await total();
  ok(said === "2.5 bb given up", `a graded guess from before is not in the table's total (${said})`);
  ok(!errs.length, "no errors" + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
