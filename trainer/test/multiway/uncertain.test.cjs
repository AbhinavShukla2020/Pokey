// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node uncertain.test.cjs [folder for pictures]
// Pots with three or more players in Practice: an answer closer than the solution can tell is "Uncertain", the text says why in one
// sentence, and a flop with four players is not graded while DOUBT (multiway-lib.js) has no line for it.
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
const dir = process.argv[2];
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
const CASES = [
  ["three", "btn-sb-bb-Kd8c5h", "0.0.0", 3, /Too close to call: .* With three players on the flop, this solution cannot tell differences under [\d.]+ bb/],
  ["four", "co-btn-sb-bb-Kd8c5h", "0", 4, /Uncertain: with four players on the flop, our solution is too rough to say which choice is right\. It would|With four players on the flop, this solution cannot tell/],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, id, place, many, text] of CASES) for (const [width, height, theme] of [[390, 844, "light"], [1280, 800, "dark"]]) {
    const p = await b.newPage({ viewport: { width, height }, colorScheme: theme });
    p.on("pageerror", (e) => ok(false, e.message));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    const found = await p.evaluate(async ([id, place, dark]) => {
      if (dark) document.documentElement.dataset.theme = "dark";
      (await import("/js/settings.js")).setSetting("playOut", false);
      const [D, L, W, M, C] = await Promise.all(["drills", "multiway-lib", "multiway", "model", "cards"].map((f) => import(`/js/${f}.js`)));
      const v = (await L.openPot(id)).place(place);
      const top = Math.max(...v.reach[v.p]);
      const c = [...v.hands].find(([c, x]) => v.reach[v.p][c] > top / 2 && !W.gradable(v, x) && x.ev.every((e) => Number.isFinite(e)))?.[0];
      if (c === undefined) return null;
      const make = async () => W.decision(v, [...C.COMBOS[c]].reverse(), { drill: "mw-bet" });
      D.drill("mw-bet").make = make;
      const d = await make();
      const i = d.ev.indexOf(Math.max(...d.ev));
      (await import("/js/app.js")).go("practice", { drill: "mw-bet" });
      return { many: v.many, grade: M.grade(d, i).grade, key: d.acts[i].t };
    }, [id, place, theme === "dark"]);
    ok(found?.many === many && found.grade === "unsure", `${name}: such a hand is there, and uncertain (${JSON.stringify(found)})`);
    await p.waitForFunction(() => document.querySelector(".pr-dock .act") && !document.querySelector(".pr-next"), null, { timeout: 60000 });
    await p.waitForTimeout(400);
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next", { timeout: 60000 });
    ok((await p.innerText(".pr-grade h3")) === "Uncertain", `${name} at ${width}: the grade says uncertain`);
    ok(text.test((await p.innerText(".pr-fb")).replace(/\s+/g, " ")), `${name} at ${width}: and why`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing sticks out");
    if (dir) await p.screenshot({ path: `${dir}/mm-${name}-${width}-${theme}.png` });
    await p.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
