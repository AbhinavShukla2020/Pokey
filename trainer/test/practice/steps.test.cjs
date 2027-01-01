// NODE_PATH=<playwright>/node_modules URL=... node steps.test.cjs   Every step of hands played out on the table, at six, seven and eight seats and five
// widths: nothing lies on anything else, each bet lies in front of who made it, and what nobody touched stays where it is. ALL=1 prints every fault, SHOTS=<folder> keeps one picture of each kind.
const { chromium } = require("playwright");
const { look } = require("../eight/tables.cjs");
const { hands, walk } = require("../eight/steps.cjs");
const url = process.env.URL || "http://localhost:8123/";
const only = process.env.ONLY?.split(",").map(Number);
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const all = hands();
  for (const [w, h, felts = [0]] of [[360, 640, [224, 317, 0]], [390, 664, [248, 0]], [390, 844, [350, 390, 0]], [768, 1024], [1280, 800], [1440, 900]].filter(([w]) => !only || only.includes(w))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce", serviceWorkers: "block" });
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    await p.goto(url);
    await p.waitForSelector(".su-game");
    await p.click(".su-game:nth-child(3)");
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "open" })).then(() => 0));
    await p.waitForSelector(".pr .act", { timeout: 60000 });
    // On a phone the table takes what the words leave: as low as on a river, as on a flop, and as high as here.
    for (const low of felts) for (const money of [false, true]) {
      await p.evaluate(([m]) => import("/js/settings.js").then((s) => (s.setSetting("money", m), s.setSetting("stakes", m ? "live $1/$2" : "NL10"))), [money]);
      for (const n of (process.env.SEATS || "6,7,8").split(",").map(Number)) {
        const felt = low === 224 && n === 6 ? 259 : low; // six seats never get a table that low
        const { bad, seen } = await p.evaluate(walk, [all.filter((d) => d.seats.length === n), look.toString(), felt]);
        const kinds = new Map();
        for (const [at, what, name] of bad) kinds.set(what, [...(kinds.get(what) || []), `${at} in ${name}`]);
        // Seven or eight seats on the lowest table: there is not always room in front of whoever bet. Nothing may lie on anything all the same.
        const near = low === 224 && n > 6 && bad.length <= 0.08 * seen && !bad.some(([, x]) => / on /.test(x));
        if (near && bad.length) console.log(`     ${bad.length} bets of ${seen} steps lie where there is room, not in front of their player`);
        ok(!bad.length || near, `${n} seats at ${w}x${h}${felt ? `, the table ${felt} px high` : ""}, ${money ? "dollars" : "big blinds"}: ${seen} steps${bad.length ? `, ${bad.length} faults\n` + [...kinds].sort((x, y) => y[1].length - x[1].length).slice(0, process.env.ALL ? 999 : 6).map(([k, l]) => `       ${l.length}x ${k}: ${l[0]}`).join("\n") : ""}`);
      }
    }
    ok(!errs.length, `no errors at ${w}x${h} ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  // "Replay" under an answer: the small table. Six seats, and eight where the phone is large; lower tables let a bet move when the pot gets longer.
  for (const [w, h, ns] of [[390, 844, [6]], [430, 932, [6, 8]], [1280, 800, [6, 8]]].filter(([w]) => !only || only.includes(w))) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce", serviceWorkers: "block" })).newPage();
    await p.goto(url);
    await p.waitForSelector(".su-game");
    await p.click(".su-game:nth-child(3)");
    await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("playOut", false), m.setSetting("coach", "ask"))));
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "cbet-ip" })).then(() => 0));
    await p.waitForSelector(".pr:not(.playing) .pr-dock .act", { timeout: 60000 });
    await p.waitForTimeout(500);
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    await p.waitForTimeout(700);
    for (const money of [false, true]) {
      await p.evaluate(([m]) => import("/js/settings.js").then((s) => (s.setSetting("money", m), s.setSetting("stakes", m ? "live $1/$2" : "NL10"))), [money]);
      for (const n of ns) {
        const { bad, seen } = await p.evaluate(walk, [all.filter((d) => d.seats.length === n), look.toString(), 0]);
        ok(!bad.length, `${n} seats at ${w}x${h} under an answer, ${money ? "dollars" : "big blinds"}: ${seen} steps${bad.length ? `, ${bad.length} faults: ${bad.slice(0, 4).map((x) => x.join(" ")).join(" | ")}` : ""}`);
      }
    }
    await p.context().close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
