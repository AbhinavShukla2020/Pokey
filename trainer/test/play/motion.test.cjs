// NODE_PATH=<playwright>/node_modules URL=... node motion.test.cjs   Cards and chips in Play move briefly, and not at all
// when the phone asks for less motion.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const LONGEST = 500; // ms, delays included
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[process.env.ENGINE || "chromium"].launch();
  for (const less of [false, true]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: less ? "reduce" : "no-preference", hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    await p.goto(url);
    await p.waitForSelector(".su-game");
    await p.click(".su-game:nth-child(2)");
    await p.evaluate(async () => {
      const s = await import("/js/store.js");
      s.put("meta", "play", { v: 1, cfg: { n: 6, kind: "station", fast: false, auto: false, speed: "quick" }, no: 0, button: 0, stats: {}, run: [], sid: null, g: null, players: Array.from({ length: 6 }, (_, i) => ({ kind: i ? "station" : "you", stack: 10000 })) });
      // Every movement at the table, looked for in each frame; the dots of a player thinking go on for as long as they think.
      window.moves = {};
      const look = () => {
        for (const a of document.getAnimations()) {
          const el = a.effect?.target;
          const t = a.effect?.getComputedTiming();
          if (!el?.closest?.(".playstage") || !t || t.endTime < 20) continue;
          const name = `${a.animationName || a.transitionProperty || "moved"} ${String(el.className).split(" ")[0]}`;
          window.moves[name] = Math.max(window.moves[name] || 0, t.endTime);
        }
        requestAnimationFrame(look);
      };
      look();
      await (await import("/js/app.js")).go("play");
    });
    for (let hands = 0; hands < 3; ) {
      await p.waitForSelector(".playdock .playacts .act, .playdock .nexthand");
      if (await p.locator(".playdock .nexthand").count()) {
        hands++;
        await p.waitForTimeout(700);
        await p.evaluate(() => document.querySelector(".playdock .nexthand")?.click());
      } else await p.evaluate(() => [...document.querySelectorAll(".playacts .act")].find((e) => /call|check/i.test(e.innerText))?.click());
      await p.waitForTimeout(40);
    }
    const all = Object.entries(await p.evaluate(() => Object.fromEntries(Object.entries(window.moves).map(([k, v]) => [k, v === Infinity ? -1 : Math.round(v)]))));
    const said = all.map(([k, v]) => `${k} ${v < 0 ? "endless" : v}`).join(", ");
    if (less) ok(!all.length, `less motion: nothing moves${all.length ? `: ${said}` : ""}`);
    else ok(["put pile", "deal deal", "moved award", "flip card"].every((k) => all.some(([x]) => x === k)) && all.every(([, v]) => v <= LONGEST), `cards and chips move for at most ${LONGEST} ms: ${said}`);
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
