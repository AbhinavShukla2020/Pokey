// NODE_PATH=<playwright>/node_modules URL=... node table.test.cjs   The table in Practice on a phone, for two, six, seven and
// eight, before the flop and with a board, before and after an answer: nothing lies on a bet, the pot, the dealer button or a
// card, nothing sticks out of the felt and no writing is under 13 px. ONLY=6 looks at tables of six alone.
const { chromium } = require("playwright");
const { LINES, SMALL, BOARDS, put, clashes } = require("../eight/tables.cjs");
const url = process.env.URL || "http://localhost:8123/";
const only = +process.env.ONLY || 0;
const all = [...SMALL, ...LINES, ...BOARDS].filter((l) => !only || l[1] === only);
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  // The last number is the strip a phone keeps for its own gestures at the bottom.
  // The last size is seen as it is until the font has come.
  for (const [w, h, strip, plain] of [[360, 640, 0], [360, 740, 0], [390, 844, 0], [390, 844, 34], [430, 932, 34], [390, 844, 34, true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" });
    if (plain) await ctx.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(e.stack));
    if (strip) await (await ctx.newCDPSession(p)).send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: strip } });
    await p.goto(url);
    await p.waitForSelector(".su-game");
    await p.click(".su-game:nth-child(2)");
    for (const money of [true, false]) {
      await p.evaluate((m) => import("/js/settings.js").then((s) => s.setSetting("money", m)), money);
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("home")).then(() => 0));
      await p.waitForSelector(".pr", { state: "detached" });
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "open" })).then(() => 0));
      await p.waitForSelector(".pr .act", { timeout: 30000 });
      for (const done of [false, true]) {
        if (done) {
          await p.waitForTimeout(350);
          await p.keyboard.press("1");
          await p.waitForSelector(".pr-next");
        }
        const bad = new Map();
        for (const l of all) {
          await put(p, l);
          const r = await clashes(p);
          if (process.env.SHOTS) await p.locator(".felt").screenshot({ path: `${process.env.SHOTS}/${w}x${h}-${strip}-${money ? "usd" : "bb"}-${done ? "done" : "ask"}-${l[0].replace(/\W+/g, "_")}.png` });
          if (r.out.length || r.small < 13) bad.set(l[1], [...(bad.get(l[1]) || []), `${l[0]} (felt ${r.felt}): ${r.out.join("; ")}${r.small < 13 ? ` writing of ${r.small} px` : ""}`]);
        }
        for (const n of [2, 6, 7, 8]) if (!only || n === only) ok(!bad.has(n), `${w}x${h}${strip ? " with a strip" : ""}${plain ? " without the font" : ""}, ${n} seats, ${money ? "dollars" : "big blinds"}, ${done ? "answered" : "asked"}${bad.has(n) ? "\n       " + bad.get(n).join("\n       ") : ""}`);
      }
    }
    await ctx.close();
  }
  ok(!errs.length, "no errors on the page" + (errs.length ? "\n" + errs.slice(0, 4).join("\n") : ""));
  await b.close();
  console.log(failed ? `${failed} failed` : "all good");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
