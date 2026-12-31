// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node panel.test.cjs
// The panel beside the table: a finished hand is in it at once, as in the line above the table, and wrong plays whose cost nobody
// knows are not said to have cost "0.0".
const { chromium } = require("playwright");
let failed = 0;
const ok = (x, name) => { console.log((x ? "ok   " : "FAIL ") + name); if (!x) failed++; };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(process.env.URL || "http://localhost:8080/");
  await p.waitForTimeout(800);
  await p.evaluate(async () => {
    const s = await import("/js/store.js");
    s.put("meta", "play", { v: 1, cfg: { n: 6, kind: "mix", fast: false, auto: false, speed: "quick" }, no: 3, button: 0, run: [-1, -1, -1], sid: null, g: null, players: Array.from({ length: 6 }, (_, i) => ({ kind: i ? "station" : "you", stack: 10000 })),
      stats: { hands: 3, won: -3, sq: 3, seen: 3, vp: 3, pf: 0, evLost: 0, graded: 3, mistakes: 3, ungraded: 0, by: { mistake: 3 }, clean: 99 } });
  });
  await p.waitForTimeout(800);
  await p.goto((process.env.URL || "http://localhost:8080/") + "#play");
  await p.reload();
  await p.waitForSelector(".playside .playstats");
  const side = () => p.innerText(".playside").then((t) => t.replace(/\s+/g, " "));
  ok(/\u2013 bb given up/.test(await side()) && /mostly not known/.test(await side()), "no cost is made up for wrong plays without one: " + (await side()).slice(-420));
  // Stop every grade, so that nothing but the end of the hand can bring the panel up to date.
  for (let i = 0; i < 200 && !(await p.locator(".nexthand").count()); i++) {
    await p.locator(".playacts .act", { hasText: /^(Fold|Check)/ }).first().click({ timeout: 300 }).catch(() => {});
    await p.waitForTimeout(100);
  }
  const seen = await p.evaluate(() => [document.querySelector(".playside .playstats b").textContent, (document.body.innerText.match(/(\d+) hands/) || [])[1]]);
  ok(seen[0] === "4" && seen[1] === "4", `the hand that just ended is counted in both places (${seen.join(" and ")})`);
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  console.log(`${failed ? "failed" : "passed"}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
