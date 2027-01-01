// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node who-is-in.test.cjs [folder for pictures]
// A pot with three players on the page before the answer: who is in, who acts after the player, folds after the flop, and that only big mistakes are marked; and the summary of such a run.
const { chromium } = require("playwright");
const url = process.env.URL || process.env.APP || "http://localhost:8123/";
const dir = process.argv[2];
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
// pot, place, hand, who is in, seats with "after you", the last words of the history
const SPOTS = [
  ["btn-sb-bb-JcTd4c", "0.1.2.0", "2h2c", "Only BB is still in. You act last.", [], "BTN folds", "mw-flop"],
  ["btn-sb-bb-AhJd3d", "0.1.1.2", "6d6c", "Still in: BB and BTN. BB can still raise after you.", ["BB"], "BTN raises to 13.7 bb", "mw-flop"],
  ["co-btn-bb-Kd8c5h", "2.0.0.2", "AcQh", "Still in: CO and BTN. CO can still raise after you.", ["CO"], "BTN bets 6 bb", "mw-face"],
  ["co-btn-bb-Kd8c5h", "2.0.0.2.1", "AcJs", "Still in: BB and BTN. You act last.", [], "BB calls", "mw-face"],
];
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const c = await b.newContext({ viewport: { width, height }, hasTouch: width < 900, serviceWorkers: "block" });
    await c.addInitScript(() => (globalThis.pokeyAllSpots = true));
    const p = await c.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, `${width}: ${e.message}`));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(async () => (await import("/js/settings.js")).setSetting("playOut", false));
    for (const [pot, place, hand, who, after, last, drill] of SPOTS) {
      const at = `${width} ${pot} ${place}`;
      await p.evaluate(async ([pot, place, hand, drill]) => {
        const [D, M, L, A] = await Promise.all(["drills", "multiway", "multiway-lib", "app"].map((f) => import(`/js/${f}.js`)));
        const v = (await L.openPot(pot)).place(place);
        const one = M.decision(v, [0, 2].map((i) => "23456789TJQKA".indexOf(hand[i]) * 4 + "cdhs".indexOf(hand[i + 1])), { drill });
        D.drill(drill).make = async () => one;
        A.go("home");
        await new Promise((r) => setTimeout(r, 500));
        A.go("practice", { drill });
      }, [pot, place, hand, drill]);
      await p.waitForFunction(() => document.querySelector(".pr-dock .act:not([disabled])") && !document.querySelector(".pr-next"));
      await p.waitForTimeout(500);
      const text = async (q) => (await p.evaluate((x) => document.querySelector(x)?.textContent || "", q)).replace(/\s+/g, " ").trim();
      ok((await text(".pr-who")) === who, `${at}: "${await text(".pr-who")}"`);
      const marks = await p.evaluate(() => {
        const felt = document.querySelector(".felt").getBoundingClientRect();
        return [...document.querySelectorAll(".pr-after")].map((e) => { const r = e.getBoundingClientRect(); return [e.parentElement.querySelector("b").textContent, r.top >= felt.top && r.left >= 0 && r.right <= innerWidth && r.width > 0]; });
      });
      ok(JSON.stringify(marks.map((x) => x[0])) === JSON.stringify(after) && marks.every((x) => x[1]), `${at}: "after you" stands at ${after.join() || "no seat"}, and whole (${JSON.stringify(marks)})`);
      const end = await p.evaluate(() => [...document.querySelectorAll(".pr-streets>li:last-child ol>li:not(.you)")].at(-1).textContent.replace(/\s+/g, " "));
      ok(end === last, `${at}: the history ends with "${end}"`);
      ok(/^Only big mistakes are marked here\. Any other play gets no grade/.test(await text(".pr-bigonly")) === (drill === "mw-flop"), `${at}: what is marked is said before the hand`);
      if (dir) await p.screenshot({ path: `${dir}/who-${width}-${pot}-${place}.png` });
      await p.keyboard.press("2");
      await p.waitForSelector(".pr-next");
      ok(!(await p.locator(".pr-after:visible").count()), `${at}: gone after the answer`);
      if (drill === "mw-flop") {
        await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Finish").click());
        await p.waitForSelector(".pr-sum");
        const sum = await text(".pr-sum");
        ok(sum === "1spot1marked mistake", `${at}: the summary has no score (${sum})`);
      }
    }
    await c.close();
  }
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all good");
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.log("FAIL", e.message), process.exit(1)));
