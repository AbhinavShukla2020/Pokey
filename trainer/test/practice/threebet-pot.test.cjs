// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node threebet-pot.test.cjs
// A 3-bet pot and a 4-bet pot as an ordinary player meets them: who raised last stands above the table and in the history, and after an answer that would go on it is said, once in a run, that the hand ends there.
// And every line such a pot can put above the table, in big blinds and in dollars, fits a phone 360 and 390 wide without losing who acted last and how much.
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
      d.make = async (...x) => { for (;;) { const s = await make.apply(d, x); const i = M.mainOf(s); if (!["f"].includes(s.acts[i].t) && !s.acts[i].allin) return s; } };
      (await import("/js/app.js")).go("practice", { drill: id });
    }, drill);
    const said = [];
    const over = []; // the answers after which nobody would wait for a turn: a call of an all-in, and the hand is shown
    for (let i = 0; i < 3; i++) {
      await p.waitForFunction(() => document.querySelector(".pr-rewatch") && document.querySelector(".pr-dock .act:not([disabled])") && !document.querySelector(".pr-next,.pr.playing"), null, { timeout: 90000 });
      await p.waitForTimeout(600);
      const top = await p.evaluate(() => document.querySelector(".pr-spot .soft").textContent);
      const line = (await p.evaluate(() => document.querySelector(".pr-how").textContent)).replace(/\s+/g, " ");
      const m = new RegExp(`^(You|[A-Z]+) ${how}\\. (.+)`).exec(top);
      ok(m && new RegExp(`${m[1]} ${how}s? to`, "i").test(line), `${width}: "${top}"`);
      ok(!/ checks, .* bets/.test(top), "  short enough for one line");
      const at = await p.evaluate(() => [...document.querySelectorAll(".pr-dock .act")].findIndex((x) => /^(Call|Check)/.test(x.textContent.trim())));
      over.push(/all-in$/.test(top) && /^Call/.test((await p.locator(".pr-dock .act").nth(at).innerText()).trim()));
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
    // With the first answer that leaves cards to come, and never again. After an all-in that is called the cards do come.
    const first = over.indexOf(false);
    ok(said.every((n, i) => n === +(i === first)), `${how} ${width}: that the hand ends here is said once (${said}${over.some(Boolean) ? `; all-in and called: ${over.map(Number)}` : ""})`);
    await c.close();
  }
  for (const width of [360, 390]) {
    const c = await b.newContext({ viewport: { width, height: 800 }, hasTouch: true });
    await c.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await c.newPage();
    p.on("pageerror", (e) => ok(false, `${width}: ${e.message}`));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(async () => (await import("/js/app.js")).go("practice", { drill: "4bet-pots" }));
    await p.waitForFunction(() => document.querySelector(".pr-rewatch") && document.querySelector(".pr-dock .act:not([disabled])") && !document.querySelector(".pr.playing"), null, { timeout: 90000 });
    // On a phone the line stands there from the answer on: before it, the story under the table says it all.
    await p.waitForTimeout(600);
    await p.locator(".pr-dock .act").nth(await p.evaluate(() => [...document.querySelectorAll(".pr-dock .act")].findIndex((x) => /^(Call|Check)/.test(x.textContent.trim())))).click();
    await p.waitForSelector(".pr-next", { timeout: 60000 });
    const r = await p.evaluate(async () => {
      const [D, L, T, P, S, C] = await Promise.all(["drills", "flop-pool", "tree", "practice", "store", "cards"].map((f) => import(`/js/${f}.js`)));
      // One flop of every pot reraised before the flop: the sizes are the same on all of its flops.
      const pots = new Map((await T.libraryIndex()).filter((e) => e.line.filter((t) => /^r/.test(t)).length > 1).map((e) => [e.match, e]));
      const [line, title] = [".soft", "b"].map((q) => document.querySelector(`.pr-spot ${q}`));
      const games = [["bb", { money: false }], ...["live $1/$2", "live $1/$3", "live $2/$5", "live $5/$10", "NL10", "NL25", "NL50"].map((x) => [x, { money: true, stakes: x }])];
      const was = S.get("meta", "settings") || {};
      const out = { room: line.clientWidth, pots: pots.size, seen: 0, cut: [], lost: [], long: ["", 0] };
      for (const e of pots.values()) {
        const t = await L.openBook(e);
        for (const path of t.stored.keys()) {
<<<<<<< HEAD
          if (!/^[\d.]*$/.test(path)) continue; // the sample flop of the tests has turns as well
=======
>>>>>>> b8fab0b8
          const n = await t.node(path ? path.split(".").map(Number) : []);
          const at = [...C.COMBOS.keys()].find((k) => n.at(k));
          if (at === undefined) continue;
          const d = await D.replay({ k: `${e.id}|${path}`, c: [...C.COMBOS[at]].reverse() });
          for (const [name, set] of games) {
            S.put("meta", "settings", { ...was, ...set });
            const text = P.story(d);
            line.textContent = text;
            title.textContent = d.title;
            out.seen++;
            const over = Math.max(line.scrollWidth - line.clientWidth, title.scrollWidth - title.clientWidth);
            if (over > 1) out.cut.push(`${name}: ${d.title} / ${text} (${over})`);
            if (text.length > out.long[1]) out.long = [text, text.length];
            const last = d.history.at(-1);
            const [, who, does] = /^(\S+) (checks|bets|raises)/.exec(last) || [];
            if (!/^(You|\S+) [34]-bet\. /.test(text) || (who ? !new RegExp(`\\. ${who.replace("+", "\\+")} ${does}${does === "checks" ? "$" : does === "bets" ? " \\$?\\d" : " to \\$?\\d"}`).test(text) || /all-in/.test(last) !== /all-in/.test(text) : !/you act first$/.test(text))) out.lost.push(`${name}: ${text} (${last})`);
          }
        }
      }
      S.put("meta", "settings", was);
      return out;
    });
    console.log(`     ${r.room} px, ${r.seen} lines of ${r.pots} pots, the longest: "${r.long[0]}"`);
    ok(r.room > 200 && r.pots >= 10 && r.seen > 500, `${width}: every pot with a reraise is looked at`);
    ok(!r.cut.length, `${width}: none of them is cut${r.cut.length ? `, but ${r.cut.length}: ${r.cut.slice(0, 5).join("; ")}` : ""}`);
    ok(!r.lost.length, `${width}: each says who reraised, who acted last and how much${r.lost.length ? `, but not ${r.lost.slice(0, 5).join("; ")}` : ""}`);
    await c.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
