// NODE_PATH=<playwright>/node_modules URL=... [SHOTS=dir] node other.test.cjs [webkit]   Study: "What if they play differently?" on a river.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[process.argv[2] || "chromium"].launch();
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = (t) => `${t} at ${w}`;
    const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(120000);
    p.on("pageerror", (e) => ok(false, at(e.stack)));
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-flops button");
    const go = (steps) => p.evaluate(async (steps) => (await import("/js/app.js")).go("study", { mode: "flops", id: "btn-bb-Ks8c3d", steps }), steps);
    await go([0, 1, 1, "5h", 0]);
    await p.waitForFunction(() => /to act on the turn/.test(document.querySelector(".wk-more")?.textContent || ""));
    ok(!(await p.locator(".other-open").count()), at("not before the river"));
    await go([0, 1, 1, "5h", 0, 0, "Jc", 1]);
    const open = p.locator(".other-open");
    await open.waitFor();
    const before = await p.evaluate(() => JSON.stringify({ ...localStorage }));
    await open.scrollIntoViewIfNeeded();
    if (shots) await p.screenshot({ path: `${shots}/${w}-other-button.png` });
    const dlg = p.locator("dialog.other");
    await open.click();
    ok(await dlg.isVisible() && (await p.locator(".other-how .btn").count()) === 4, at("one tap opens the four ways"));
    for (const name of ["Never bluffs", "Folds more", "Calls more", "Bets only strong hands"]) {
      await dlg.getByRole("button", { name, exact: true }).click();
      await p.waitForFunction(() => document.querySelectorAll(".other-play").length === 2 && !document.querySelector(".other-body.busy"));
      await p.waitForTimeout(300);
      const text = await dlg.innerText();
      ok(/Only against a player who really does this/.test(text) && /nothing here is graded/.test(text) && !/NaN|undefined/.test(text), at(`${name}: the answer, and that it is for this player only`));
      ok(await dlg.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), at(`${name}: nothing sticks out`));
      if (shots) { await dlg.evaluate((e) => (e.scrollTop = 0)); await p.screenshot({ path: `${shots}/${w}-other-${name.split(" ")[0]}.png` }); await dlg.evaluate((e) => (e.scrollTop = 1e6)); await p.screenshot({ path: `${shots}/${w}-other-${name.split(" ")[0]}-2.png` }); }
    }
    await dlg.getByRole("button", { name: "Folds more", exact: true }).click();
    await p.waitForSelector(".other-risk");
    const risk = await p.locator(".other-risk").innerText();
    ok(/^If BB does this only half as much, .*\. Against somebody who plays like the solver it earns .* less than the solver's play\.$/.test(risk), at(`how much depends on being right: ${risk}`));
    await dlg.getByRole("button", { name: "Bets only strong hands", exact: true }).click();
    await p.waitForFunction(() => /leaves out the weakest/.test(document.querySelector(".other").textContent) && !document.querySelector(".other-body.busy"));
    const was = await p.locator(".other-play.now .num").innerText();
    await dlg.getByRole("button", { name: "Very strong" }).click();
    await p.waitForFunction((t) => document.querySelector(".other-play.now .num")?.innerText !== t, was);
    ok(true, at("another step, another answer"));
    await dlg.getByRole("button", { name: "Close" }).click();
    await dlg.waitFor({ state: "detached" });
    ok(true, at("closed, it is gone"));
    const [was0, now0] = [JSON.parse(before), await p.evaluate(() => ({ ...localStorage }))];
    const wrote = Object.keys({ ...was0, ...now0 }).filter((k) => was0[k] !== now0[k] && !/meta[:/]study$/.test(k)); // Study's own list of spots looked at
    ok(!wrote.length, at(`nothing is written down${wrote.map((k) => ` | ${k}: ${was0[k]} -> ${now0[k]}`).join("").slice(0, 600)}`));
    ok(!(await dlg.count()), at("and nothing of it stays"));

    // Where who holds what is in doubt, the dialog says so itself, over the answer: the page behind it is out of sight.
    const doubt = async (name, words) => {
      await open.waitFor();
      await open.click();
      await dlg.getByRole("button", { name: "Folds more", exact: true }).click();
      await p.waitForFunction(() => document.querySelector(".other-body")?.children.length && !document.querySelector(".other-body.busy, .other-body .progress"));
      await p.waitForSelector(".other-play");
      const note = dlg.locator(".notice");
      ok((await note.count()) === 1 && words.test(await note.innerText()), at(`${name}: it says so once: ${(await note.allInnerTexts()).join(" | ")}`));
      const [n, y] = [await note.boundingBox(), await dlg.locator(".other-play").first().boundingBox()];
      ok(n && n.height > 10 && n.y < y.y, at(`${name}: before the answer`));
      ok(/take the figures as rough/.test(await dlg.locator(".other-ours").innerText()), at(`${name}: and again beside the figures`));
      const [t, c] = [await dlg.locator("h2").boundingBox(), await dlg.getByRole("button", { name: "Close" }).boundingBox()];
      ok(c.y < t.y + t.height && c.x >= t.x + t.width - 1, at(`${name}: Close stands beside the title`));
      if (shots) { await dlg.evaluate((e) => (e.scrollTop = 0)); await p.screenshot({ path: `${shots}/${w}-other-${name}.png` }); await dlg.evaluate((e) => (e.scrollTop = 1e6)); await p.screenshot({ path: `${shots}/${w}-other-${name}-2.png` }); }
      await dlg.getByRole("button", { name: "Close" }).click();
      await dlg.waitFor({ state: "detached" });
    };
    // A river reached by a line the solver seldom takes.
    const seldom = await p.evaluate(async () => {
      const [{ openFlop }, { offLine }] = await Promise.all(["tree.js", "model.js"].map((f) => import("/js/" + f)));
      const t = await openFlop("btn-bb-Ks8c3d");
      for (const kinds of [["b", "c", "5h", "x", "x", "Jc"], ["x", "b", "c", "5h", "b", "c", "Jc"], ["x", "b", "r", "c", "5h", "x", "x", "Jc"]]) {
        const st = [];
        for (const k of kinds) { if (k.length === 2) { st.push(k); continue; } const v = await t.node([...st]); const i = v.acts.findIndex((a) => a.t === k); if (i < 0) break; st.push(i); }
        const v = await t.node([...st]);
        if (v.street === 3 && offLine({ street: 3, view: v })) return st;
      }
    });
    ok(seldom, at(`a line the solver seldom takes: ${seldom}`));
    if (seldom) { await go(seldom); await doubt("seldom", /seldom takes the line/); }
    // A river whose ranges are only an estimate, opened as Study opens one from a hand on a flop that is not stored.
    await p.evaluate(async () => {
      const [{ openFlop }, { go }] = await Promise.all(["tree.js", "app.js"].map((f) => import("/js/" + f)));
      const { frame: f } = await (await openFlop("btn-bb-Ks8c3d")).node([0, 1, 1, "5h", 0, 0, "Jc"]);
      const names = ["Big blind", "Button"];
      go("study", { mode: "solver", solve: true, steps: [0], spot: { board: f.board, names, title: "Your hand", pot: f.pot, stacks: f.stacks, ranges: f.reach, rake: true, own: true, hint: true, flop: [], flopRaise: [], turn: [], turnRaise: [], river: [0.5, 1], riverRaise: [1] } });
    });
    await doubt("estimate", /only an estimate/);
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
