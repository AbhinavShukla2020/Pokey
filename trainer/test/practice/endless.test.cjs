// NODE_PATH=<playwright>/node_modules node endless.test.cjs   Endless: both, only before the flop, or only after it.
// SHOTS=<folder> keeps pictures, light and dark, three widths.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const open = async (before) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
    // Kept to the most reliable spots, as it ships, also on a test server that opens every drill.
    await ctx.addInitScript(() => Object.defineProperty(window, "pokeyAllSpots", { get: () => false, set() {} }));
    await before?.(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.errs = [];
    p.on("pageerror", (e) => p.errs.push(e.stack));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-endless");
    p.set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    await p.set("playOut", false); // the question at once; playout.test.cjs has the hand that leads up to it
    p.hands = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").sort((x, y) => x.start - y.start).flatMap((s) => s.hands)));
    /** Answer n decisions; gives how many cards lay on the table at each. */
    p.answer = async (n) => {
      const boards = [];
      while (boards.length < n) {
        await p.waitForFunction(() => document.querySelector(".act, .pr-opts .btn, .pr-review"));
        if (await p.$(".pr-review")) {
          await p.keyboard.press("Space");
          await p.waitForFunction(() => !document.querySelector(".pr-review"));
          continue;
        }
        // Now and then Endless asks which of two hands is the better one: answered like a hand, but no decision of its own.
        if (await p.$(".pr-opts")) {
          await p.keyboard.press("1");
          await p.waitForSelector(".pr-next");
          await p.keyboard.press("Space");
          await p.waitForFunction(() => !document.querySelector(".pr-next") || document.querySelector(".pr-review"));
          continue;
        }
        boards.push(await p.locator(".board .card").count());
        await p.keyboard.press("c");
        if (!(await p.$(".pr-next"))) await p.keyboard.press("1"); // first to open there is no call
        await p.waitForSelector(".pr-next");
        await p.keyboard.press("Space");
        await p.waitForFunction(() => !document.querySelector(".pr-next") || document.querySelector(".pr-review"));
      }
      return boards;
    };
    return p;
  };
  const pictures = async (p, n, check) => {
    for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) for (const t of ["light", "dark"]) {
      await p.setViewportSize({ width: w, height: h });
      await p.set("theme", t);
      await p.waitForTimeout(150);
      if (t === "light") await check?.(w);
      if (out) await p.screenshot({ path: `${out}/${n}-${w}-${t}.png` });
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await p.set("theme", "light");
  };
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const pressed = (p, q) => p.textContent(`${q} [aria-pressed=true]`);

  const p = await open();
  await p.set("coach", "ask");
  ok((await pressed(p, ".pr-endless")) === "Mixed", "Endless begins with every street");
  await p.click(".pr-endless >> text='Flop'");
  ok((await p.$(".pr-endless")) && /from the flop on. Turns and rivers have no grade/.test(await p.textContent(".pr-big")), "choosing does not start a run, and the card says what comes");
  await pictures(p, "card", async (w) => {
    const m = await p.evaluate(() => {
      const box = (e) => e.getBoundingClientRect();
      const [card, seg, text, art] = [".pr-endless", ".pr-endless .seg", ".pr-big > span:last-child", ".pr-big .mine .card"].map((q) => box(document.querySelector(q)));
      const inside = seg.left >= card.left && seg.right <= card.right && seg.bottom <= card.bottom && text.bottom <= seg.top && text.right <= art.left + 6;
      return { inside, tall: [...document.querySelectorAll(".pr-endless .seg button")].every((x) => box(x).height >= (innerWidth > 980 ? 32 : 44)) };
    });
    ok(m.inside && m.tall && (await wide(p)), `${w} px: the choice sits on the card under its text ${JSON.stringify(m)}`);
  });
  await p.click(".pr-endless >> text=Mixed");
  ok(/Mixed spots, one after another/.test(await p.textContent(".pr-big")), "back to both says so too");
  await pictures(p, "card-both");
  await p.click(".pr-endless >> text='Flop'");
  await p.waitForTimeout(600);
  await p.reload();
  await p.waitForSelector(".pr-endless");
  ok((await pressed(p, ".pr-endless")) === "Flop", "the choice is remembered");

  // Postflop only.
  await p.click(".pr-big");
  await p.waitForSelector(".act");
  ok((await p.textContent(".pr-name")) === "Flop", "the run is named after it");
  const after = await p.answer(24);
  ok(after.every((n) => n >= 3), "24 decisions, all after the flop: " + after.join(" "));
  ok(after.some((n) => n > 3), "with turns and rivers among them");

  // To preflop in the middle of a run, with the keyboard only.
  await p.waitForFunction(() => document.querySelector(".act, .pr-opts .btn, .pr-review"));
  await p.focus(".pr-bar [aria-label='Practice settings']");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".pr-menu:not([hidden])");
  ok(/^Spots/.test(await p.textContent(".pr-menu .pr-set")), "the first line of the run's settings has the choice");
  await pictures(p, "menu", async (w) => {
    const fits = await p.evaluate(() => {
      const row = document.querySelector(".pr-menu .pr-set");
      const [r, word, seg] = [row, row.firstChild, row.lastChild].map((e) => e.getBoundingClientRect());
      const top = document.elementFromPoint(seg.left + 20, seg.top + 20);
      return word.right <= seg.left && seg.right <= r.right + 1 && r.right <= innerWidth && row.lastChild.scrollWidth <= row.lastChild.clientWidth && row.contains(top);
    });
    ok(fits && (await wide(p)), `${w} px: the choice fits in the settings, in one line and in view`);
  });
  await p.keyboard.press("Tab"); // on a phone the sheet begins with Done
  await p.keyboard.press("Tab");
  await p.keyboard.press("Tab");
  ok((await p.evaluate(() => document.activeElement.textContent)) === "Preflop", "the tab key leads to it");
  await p.keyboard.press("Enter");
  ok((await p.evaluate(() => document.activeElement.textContent)) === "Preflop", "and the focus stays there");
  await p.keyboard.press("Escape");
  await p.evaluate(() => document.activeElement.blur());
  // A hand under way is played out first.
  const n0 = (await p.hands()).length;
  let before = await p.answer(16);
  while (before[0] > 2) before.shift();
  ok(before.length > 6 && before.every((n) => n === 0), "then only spots before the flop: " + before.join(" "));
  ok((await p.hands()).length > n0, "graded and stored as usual");
  ok((await p.textContent(".pr-name")) === "Preflop", "and the name follows");
  // Nothing outside trust.js, hands and questions alike.
  const dealt = await p.evaluate(async () => {
    const [S, D, T, M, W] = await Promise.all([import("/js/store.js"), import("/js/drills.js"), import("/js/trust.js"), import("/js/model.js"), import("/js/which-hand.js")]);
    // A question about two hands was measured as a pair and has no hand of its own to look up: there the three 3-bets measured that way decide (bot/eval/WHICH-HAND.md).
    const l = S.all("sessions").flatMap((s) => [...s.hands, ...(s.asks || [])]);
    return { n: l.length, only: T.onlySure(), odd: l.filter((a) => !(D.isSure(a) || (/^f:/.test(a.k) && a.s > 1 && !M.counts(a.g)) ||  (a.y === "which" && a.k.startsWith("pf|") && ["btn-bb3", "btn-sb3", "co-btn3"].some((x) => W.spotOf(x).line.join(" ") === M.readPreKey(a.k).line.join(" "))))).map((a) => `${a.d || a.y} ${a.k}`) };
  });
  ok(dealt.only && dealt.n >= 40 && !dealt.odd.length, `all ${dealt.n} spots are ones the solver is sure of ${dealt.odd.slice(0, 3).join("; ")}`);
  ok(!p.errs.length, "no errors " + p.errs.slice(0, 2));
  await p.context().close();

  // No flop and no pot is stored: it says so, and Both is one button away.
  const q = await open(async (ctx) => {
    for (const x of ["multi", "flops"]) await ctx.route(`**/data/${x}/*`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  });
  await q.set("endless", "post");
  await q.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { mode: "endless" })));
  await q.waitForSelector(".pr-stage >> text=There is no solved flop to practise on yet");
  ok(!(await q.$(".act")), "Postflop with no flop stored says so");
  await pictures(q, "solving", async (w) => ok((await wide(q)) && (await q.isVisible("text=Also deal spots before the flop")), `${w} px: with a way out`));
  await q.focus("text=Also deal spots before the flop");
  await q.keyboard.press("Enter");
  const t = Date.now();
  await q.waitForSelector(".act, .pr-opts .btn"); // a hand to play, or a question about two hands
  ok(Date.now() - t < 3000 && !(await q.locator(".board .card").count()), "which deals a spot before the flop at once");
  ok((await q.textContent(".pr-name")) === "Endless", "the run is Endless again");
  ok(!q.errs.length, "no errors " + q.errs.slice(0, 2));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
