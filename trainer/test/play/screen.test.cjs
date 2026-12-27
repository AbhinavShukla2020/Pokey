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
  // A table where opens are usually 4 bb: the sizes on offer start there.
  await p.evaluate(() => import("/js/store.js").then((m) => m.put("meta", "settings", { ...m.get("meta", "settings"), opens: 4 })));
  await p.click(".playsit");
  const taps = []; // what the dock still offers right after a tap
  const firsts = []; // the sizes offered before anybody has raised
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
    if (mine > 0 && g.counted.length === mine && firsts.length) {
      mid = { mine, graded: d.stats.graded + d.stats.ungraded, answers: (await answers()).length, id: g.id };
      break;
    }
    if (!g.h.street && !g.h.raises) firsts.push(await p.$$eval(".playsizes button", (l) => l.map((x) => +x.dataset.x)).then((l) => l[0] - 100 * g.h.log.filter((e) => e.t === "c").length));
    const tap = await p.evaluate(() => {
      const b = [...document.querySelectorAll(".playdock .act:not([disabled])")].find((x) => /call|check/i.test(x.textContent));
      if (!b) return null;
      b.click();
      return { left: document.querySelectorAll(".playdock button:not([disabled]), .playdock input:not([disabled])").length, say: document.querySelector(".playsay").textContent };
    });
    if (tap) taps.push(tap);
    await p.waitForTimeout(300);
  }
  ok(taps.length && taps.every((x) => x.left === 0 && /^You (call|check|limp)/.test(x.say)), "after a tap no button of the last decision is left to tap" + (taps.find((x) => x.left || !/^You/.test(x.say)) ? ": " + JSON.stringify(taps) : ""));
  ok(firsts.length && firsts.every((x) => x === 300), "raises on offer fit a table with big opens");
  ok(mid, "a hand goes on after a decision");
  if (mid) {
    await p.reload();
    await turn();
    await p.waitForTimeout(1500);
    const d = await saved();
    const g = JSON.parse(d.g);
    ok(g.id === mid.id, "the hand is still there after a reload");
    ok(d.stats.graded + d.stats.ungraded === mid.graded && (await answers()).length === mid.answers, `nothing is counted twice (${d.stats.graded + d.stats.ungraded} and ${mid.graded} graded, ${(await answers()).length} and ${mid.answers} answers)`);
    // Fold or check to the end: the look back holds every decision.
    for (let i = 0; i < 12 && !(await p.locator(".playdock .nexthand").count()); i++) {
      await turn();
      await p.locator(".playdock .act", { hasText: /fold|check/i }).first().click({ timeout: 2000 }).catch(() => {});
      await p.waitForTimeout(300);
    }
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("home")));
    await p.waitForSelector(".hm, .ld");
    await p.waitForTimeout(500);
    ok((await answers()).length + (await saved()).stats.ungraded >= mid.answers + 1, "the later decisions count too");
  }
  await p.waitForFunction(() => alive.size <= 1, null, { timeout: 90000 }).catch(() => {});
  ok((await p.evaluate(() => alive.size)) <= 1, "leaving the table stops its engines");
  ok(!errs.length, "no errors" + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
