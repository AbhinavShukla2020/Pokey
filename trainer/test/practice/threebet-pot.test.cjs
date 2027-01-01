// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node threebet-pot.test.cjs
// A 3-bet pot and a 4-bet pot as an ordinary player meets them: who raised last stands above the table and in the history, and after an answer that would go on it is said, once in a run, that the hand ends there.
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
(async () => {
  const b = await chromium.launch();
  for (const how of ["3-bet", "4-bet"]) for (const [width, height] of [[390, 844], [1280, 800]]) {
    const drill = `${how.replace("-", "")}-pots`;
    const c = await b.newContext({ viewport: { width, height }, hasTouch: width < 900 });
    await c.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await c.newPage();
    p.on("pageerror", (e) => ok(false, `${width}: ${e.message}`));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    // Only hands that are not folded: those a player would expect a turn after.
    await p.evaluate(async (id) => {
      const [D, M] = await Promise.all(["drills", "model"].map((f) => import(`/js/${f}.js`)));
      const d = D.drill(id);
      const make = d.make;
      d.make = async (...x) => { for (;;) { const s = await make.apply(d, x); const i = M.mainOf(s); if (!["f"].includes(s.acts[i].t) && !s.acts[i].allin) return (window.now = s), s; } };
      (await import("/js/app.js")).go("practice", { drill: id });
    }, drill);
    const said = [];
    for (let i = 0; i < 3; i++) {
      await p.waitForFunction(() => document.querySelector(".pr-rewatch") && document.querySelector(".pr-dock .act:not([disabled])") && !document.querySelector(".pr-next,.pr.playing"), null, { timeout: 90000 });
      await p.waitForTimeout(600);
      const top = await p.evaluate(() => document.querySelector(".pr-spot .soft").textContent);
      const line = (await p.evaluate(() => document.querySelector(".pr-how").textContent)).replace(/\s+/g, " ");
      const m = new RegExp(`^(You|[A-Z]+) ${how}\\. (.+)`).exec(top);
      ok(m && new RegExp(`${m[1]} ${how}s? to`, "i").test(line), `${width}: "${top}"`);
      ok(!/ checks, .* bets/.test(top), "  short enough for one line");
      const at = await p.evaluate(() => [...document.querySelectorAll(".pr-dock .act")].findIndex((x) => /^(Call|Check)/.test(x.textContent.trim())));
      await p.locator(".pr-dock .act").nth(at).click();
      await p.waitForSelector(".pr-next", { timeout: 60000 });
      await p.waitForTimeout(500);
      ok(!/turn|Play on/i.test(await p.innerText(".pr-on")), "  no button to a turn that does not come");
      const wide = await p.evaluate(() => { const e = document.querySelector(".pr-spot .soft"); return e.scrollWidth - e.clientWidth; });
      ok(wide <= 1, `  the line above the table is not cut (${wide})`);
      const order = await p.evaluate(() => { const [a, r, e] = [".co-body p, .co p", ".co-tip", ".pr-ends"].map((q) => document.querySelector(`.pr-fb ${q}`)?.getBoundingClientRect().top); return e === undefined || (a < e && r < e); });
      ok(order, "  the reason and the rule stand above what is said about the end of the hand");
      said.push(await p.locator(".pr-ends").count());
      if (said.at(-1)) ok((await p.innerText(".pr-ends")).includes(`after a ${how} only the flop`), "  and it names the right raise");
      if (how === "4-bet") ok(!/3-bet|reraised before/.test(await p.innerText(".pr-fb")), "  nothing in the answer calls it a 3-bet pot");
      if (process.env.PICS) await p.screenshot({ path: `${process.env.PICS}/${how}-${width}-${i}.png` });
      await p.waitForTimeout(400);
      await p.click(".pr-next");
    }
    ok(said.join() === "1,0,0", `${how} ${width}: that the hand ends here is said once (${said})`);
    await c.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
