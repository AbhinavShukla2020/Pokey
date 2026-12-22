// NODE_PATH=<playwright>/node_modules node screen.test.cjs   Plays at the table, reloads in the middle of a hand, and leaves.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  // Count the workers alive in the page.
  await ctx.addInitScript(() => {
    const W = window.Worker;
    window.alive = new Set();
    window.Worker = class extends W {
      constructor(...a) { super(...a); alive.add(this); }
      terminate() { alive.delete(this); super.terminate(); }
    };
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
  p.on("pageerror", (e) => errs.push(e.stack));
  const saved = () => p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "play")));
  const answers = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").flatMap((s) => s.hands)));
  const turn = () => p.waitForFunction(() => document.querySelector(".playdock .act:not([disabled])") || document.querySelector(".playdock .nexthand"));
  await p.goto(url + "#play");
  await p.click(".playsit");
  // Play until a hand goes on after the first decision, then reload in the middle of it.
  let mid = null;
  for (let i = 0; i < 60 && !mid; i++) {
    await turn();
    if (await p.locator(".playdock .nexthand").count()) {
      await p.click(".playdock .nexthand").catch(() => {});
      continue;
    }
    const d = await saved();
    const g = JSON.parse(d.g);
    const mine = g.h.log.filter((e) => e.p === g.hero).length;
    if (mine > 0 && g.counted.length === mine) {
      mid = { mine, graded: d.stats.graded + d.stats.ungraded, answers: (await answers()).length, id: g.id };
      break;
    }
    await p.locator(".playdock .act", { hasText: /call|check/i }).first().click().catch(() => {});
    await p.waitForTimeout(300);
  }
  ok(mid, "a hand goes on after a decision");
  if (mid) {
    await p.reload();
    await turn();
    await p.waitForTimeout(1500);
    const d = await saved();
    const g = JSON.parse(d.g);
    ok(g.id === mid.id, "the hand is still there after a reload");
    ok(d.stats.graded + d.stats.ungraded === mid.graded && (await answers()).length === mid.answers, "nothing is counted twice");
    // Fold or check to the end: the look back holds every decision.
    for (let i = 0; i < 12 && !(await p.locator(".playdock .nexthand").count()); i++) {
      await turn();
      await p.locator(".playdock .act", { hasText: /fold|check/i }).first().click({ timeout: 2000 }).catch(() => {});
      await p.waitForTimeout(300);
    }
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("home")));
    await p.waitForSelector(".hm");
    await p.waitForTimeout(500);
    ok((await answers()).length + (await saved()).stats.ungraded >= mid.answers + 1, "the later decisions count too");
  }
  await p.waitForFunction(() => alive.size <= 1, null, { timeout: 90000 }).catch(() => {});
  ok((await p.evaluate(() => alive.size)) <= 1, "leaving the table stops its engines");
  ok(!errs.length, "no errors" + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
