// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node uncertain-day.test.cjs
// Today's session with uncertain answers on purpose, some in the middle and one as the last spot. Each is ticked off, counts neither
// as right nor as wrong, and the session ends and stays ended.
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on("pageerror", (e) => ok(false, e.message));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-day");
  await p.evaluate(async () => {
    const [D, store, U] = await Promise.all(["drills", "store", "util"].map((f) => import(`/js/${f}.js`)));
    const d = D.drill("open");
    const make = d.make;
    let n = 0;
    // All but the first spot made are in doubt, whatever the charts are today.
    d.make = async (...x) => { const s = await make.apply(d, x); s.unsure = n++ ? "against the price" : null; return s; };
    store.put("meta", "daily", { kind: "daily", day: U.day(), size: 4, todo: Array.from({ length: 4 }, () => ({ t: "drill", id: "open" })), done: 0, right: 0, ticks: {}, why: [], repeats: 0, past: [] });
    (await import("/js/app.js")).go("practice", { mode: "daily" });
  });
  const day = () => p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "daily")));
  const grades = [];
  for (let i = 0; i < 4; i++) {
    await p.waitForFunction(() => document.querySelector(".pr-dock .act") && !document.querySelector(".pr-next"), null, { timeout: 60000 });
    await p.waitForTimeout(400);
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next", { timeout: 60000 });
    grades.push(await p.innerText(".pr-grade h3"));
    const t = await day();
    ok(t.done === i + 1 && t.todo.length === 3 - i, `spot ${i + 1} is ticked off (${grades[i]}; ${t.done} done, ${t.todo.length} left)`);
    if (i === 3) ok(/summary/i.test(await p.innerText(".pr-next")), "after the last one, though uncertain, comes the summary");
    await p.waitForTimeout(400);
    await p.keyboard.press("Space");
  }
  const doubts = grades.filter((g) => /^(Uncertain|Close|Good, it is close)$/.test(g)).length; // what counts neither way; the first spot can be a close one
  ok(doubts >= 2 && grades[3] === "Uncertain", `uncertain in the middle and at the end: ${grades.join(", ")}`);
  await p.waitForSelector(".pr-work, .co-run", { timeout: 60000 });
  const t = await day();
  const ticks = Object.values(t.ticks);
  // A close first spot has a grade where two choices are worth the same, and none where the hand was measured to be close: both read "Good, it is close".
  const none = ticks.filter((x) => x.right === null).length;
  ok(ticks.length === 4 && (none === doubts || (none === doubts - 1 && grades[0] === "Good, it is close" && t.right === 1)) && t.right === ticks.filter((x) => x.right).length, "uncertain ones are kept as neither right nor wrong");
  await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", {})));
  await p.waitForSelector(".pr-day");
  const text = await p.innerText(".pr-day");
  ok(/is done/.test(text) && text.includes(`${t.right} of ${4 - none} right`), `the list says it is done: ${text.replace(/\s+/g, " ").slice(0, 80)}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
