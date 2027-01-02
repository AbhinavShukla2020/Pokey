// The tutor's pictures and links in a real browser with a pretend Claude.
//   node trainer/test/tutor/gallery.mjs 8135 &   then
//   NODE_PATH=<folder with playwright>/node_modules node trainer/test/tutor/show.cjs [folder for screenshots]
// ONLY=word runs the tests whose name has that word.
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const assert = require("node:assert/strict");
const { entries } = require("../../web/js/stored.js");
const { fakeClaude, sessions } = require("./fakes.js");

const URL = process.env.APP || "http://localhost:8135/";
const shots = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function test(name, { size = [1280, 800], dark, claude = { chars: true, pace: 1 }, data = {}, at = "#home" } = {}, f) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: dark ? "dark" : "light", hasTouch: size[0] < 700 });
    await theme.choose(ctx, dark);
    // Hands and boards below are those of the sample flop, whatever else ships with the app.
    await ctx.route("**/data/flops/index.json", async (r) => r.fulfill({ json: entries(await (await r.fetch()).json()).filter((x) => x.id === "btn-bb4-Kd8c5h") }));
    const p = await ctx.newPage();
    p.bad = [];
    p.on("console", (m) => (m.type() === "error" || /tutor picture/.test(m.text())) && !/Failed to load resource/.test(m.text()) && p.bad.push(m.text()));
    p.on("pageerror", (e) => p.bad.push(String(e)));
    p.on("dialog", (d) => (p.bad.push("dialog"), d.dismiss()));
    if (claude) await p.addInitScript(fakeClaude, claude);
    await p.addInitScript((d) => {
      if (sessionStorage.done) return;
      sessionStorage.done = 1;
      for (const [k, v] of Object.entries(d)) localStorage.setItem("pokey:sessions:" + k, JSON.stringify(v));
    }, data);
    p.shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
    try {
      await p.goto(URL + at);
      await f(p);
      await theme.sees(p, dark);
      assert.deepEqual(p.bad, []);
      assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "sideways scroll");
      console.log("ok   " + name);
    } catch (e) {
      failed++;
      console.log("FAIL " + name + "\n     " + String(e.message).split("\n").slice(0, 14).join("\n     "), p.bad);
      await p.screenshot({ path: `${shots || "."}/fail.png` }).catch(() => {});
    }
    await ctx.close();
  }
  /** Opens the tutor on one of the gallery's decisions, in the real app. */
  const open = async (p, which) => {
    await p.waitForSelector("#rail");
    await p.waitForTimeout(300);
    await p.evaluate(async (which) => {
      const { decisions } = await import("/gallery.js");
      window.ctx = { kind: "decision", decision: Object.entries(await decisions()).find(([k]) => k.startsWith(which))[1], chosen: 0 };
      (await import("/js/tutor.js")).openTutor(window.ctx);
    }, which);
  };
  const settled = async (p) => {
    await p.waitForFunction(() => document.querySelector(".tsend")?.getAttribute("aria-label") === "Send" && !document.querySelector(".tutor .tv-wait"), null, { timeout: 40000 });
  };
  const ask = async (p, t) => { await p.fill(".tform textarea", t); await p.click(".tsend"); await settled(p); };
  const chats = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pokey:chats")).map((k) => JSON.parse(localStorage[k])));

  await test("heights: the place kept is the place taken", { at: "gallery.html?only=none" }, async (p) => {
    await p.waitForFunction(() => window.gallery, null, { timeout: 30000 });
    const off = await p.evaluate(async () => {
      const { render } = await import("/js/tutor-show.js");
      const out = [];
      for (const w of [328, 358, 388, 640]) for (const { chat, list } of Object.values(gallery.chats).slice(0, 3)) for (const m of list) {
        const box = document.createElement("div");
        box.className = "say";
        box.style.width = w + "px";
        document.body.append(box);
        box.append(render("One\n\n" + m + "\n\nTwo", { chat, index: 0 }));
        const slot = box.querySelector(".tv-slot");
        const was = slot.getBoundingClientRect().height;
        for (let i = 0; i < 400 && !slot.done && !slot.querySelector(".tv-gone"); i++) await new Promise((r) => setTimeout(r, 20));
        const now = slot.getBoundingClientRect().height;
        const wide = [...slot.querySelectorAll("*")].some((e) => e.getBoundingClientRect().right > slot.getBoundingClientRect().right + 1 && !e.closest(".tv-cap,.tv-sum,.grid13,.tv-title,.tv-sub"));
        if ((!slot.querySelector(".tv-gone") && Math.abs(now - was) > 1) || wide) out.push([w, m, was, now, wide]);
        box.remove();
      }
      return out;
    });
    // Offers to solve in place of a chart, and examples of which there is only one, are known to be shorter.
    assert.deepEqual(off.filter(([, m]) => !/then="call; 2c"|kind=(call|fold|close|value)/.test(m)), []);
  });

  await test("streaming: letter by letter, nothing of a marker shows and nothing above it moves", { at: "gallery.html?only=none" }, async (p) => {
    await p.waitForFunction(() => window.gallery, null, { timeout: 30000 });
    const r = await p.evaluate(async () => {
      const { render } = await import("/js/tutor-show.js");
      const chat = gallery.chats[1].chat;
      const text = 'First **words** here [see].\n\n1. One\n\n[[range who=them hand="A5s"]]\n\n2. Two\n\n- [[odds]]\n\n```\n[[hand hand="top pair"]]\n```\n\nBad [[nope a=1]] and [[range who=\n\nLast words.';
      const el = render("", { chat, index: 0, live: true });
      document.body.append(el);
      const leaks = [];
      let first;
      let kept = true;
      for (let i = 1; i <= text.length; i++) {
        render(text.slice(0, i), { chat, index: 0, live: i < text.length, into: el });
        const words = [...el.querySelectorAll(".md")].map((x) => x.textContent).join("|");
        if (/\[\[|\]\]|who=|hand=|nope|`|range/.test(words)) leaks.push([i, words]);
        const pic = el.querySelector(".is-range")?.closest(".tv-slot");
        if (i > text.indexOf("\n\n2.") && pic) kept &&= (first ??= pic) === pic;
        if (i % 7 === 0) await new Promise((r) => setTimeout(r, 4));
      }
      await new Promise((r) => setTimeout(r, 600));
      return { leaks, kept, kinds: [...el.querySelectorAll(".tv-slot")].map((x) => x.dataset.kind), start: el.querySelectorAll("ol")[1]?.start, words: [...el.querySelectorAll(".md")].map((x) => x.textContent), waiting: el.querySelectorAll(".tv-wait").length };
    });
    assert.deepEqual(r.leaks, []);
    assert.ok(r.kept, "a picture was drawn twice");
    assert.deepEqual(r.kinds, ["range", "odds", "hand"]);
    assert.equal(r.start, 2);
    assert.equal(r.waiting, 0);
    assert.match(r.words.join("|"), /see.*Bad.*Last words\./s);
  });

  await test("bad markers: a plain line or nothing, and never HTML", { at: "gallery.html?only=none" }, async (p) => {
    await p.waitForFunction(() => window.gallery, null, { timeout: 30000 });
    const r = await p.evaluate(async () => {
      const { render } = await import("/js/tutor-show.js");
      const x = '<img src=x onerror="alert(1)"><script>alert(2)</scr' + "ipt>";
      const y = x.replaceAll('"', "'");
      const out = {};
      const kinds = ["range", "ranges", "makeup", "plays", "hand", "nextcard", "equity", "odds", "line", "example", "study", "solve", "drill", "lesson", "past"];
      for (const { chat } of [gallery.chats[0], gallery.chats[1], gallery.chats.at(-1)]) for (const k of kinds) for (const a of ["who", "hand", "line", "then", "flop", "a", "b", "range", "board", "pot", "bet", "kind", "drill", "id", "what", "label", "stack", "oop", "name", "mistake"]) {
        const box = document.createElement("div");
        document.body.append(box);
        box.append(render(`[[${k} ${a}="${y}"${a === "label" || a === "name" ? ' range="AA" b="KK+" hero=BB' : ""}]]`, { chat, index: 0 }));
        for (let i = 0; i < 300 && box.querySelector(".tv-wait"); i++) await new Promise((r) => setTimeout(r, 20));
        if (box.querySelector("img,script,.tv-wait")) out[k + " " + a] = box.innerHTML.slice(0, 200);
        const words = box.querySelector(".tv-gone")?.textContent || "";
        if (words.length > 130 || /undefined|null|NaN|could not be drawn/.test(box.textContent)) out[k + " " + a] = box.textContent.slice(0, 200);
        box.remove();
      }
      return out;
    });
    assert.deepEqual(r, {});
  });

  await test("a chat: check_visual, the same example again, stored and reopened", {}, async (p) => {
    await open(p, "Flop");
    await ask(p, 'try: [[example kind=opposite]] draw: The solver splits these.\n\n[[example kind=opposite]]\n\nSo look at the kicker.');
    const seen = (await p.evaluate(() => window.fakeLog[0])).results[0].r;
    assert.match(seen, /Same kind of hand, opposite play/);
    const hands = () => p.locator(".tutor .is-example .tv-hands .card").evaluateAll((l) => l.map((c) => c.getAttribute("aria-label")));
    const first = await hands();
    for (const c of first) assert.ok(seen.includes(c), c + " was not what Claude was told");
    await ask(p, "draw: [[range who=them]]\n\nand\n\n[[nothing]]");
    const last = (await p.evaluate(() => window.fakeLog[1])).turns;
    assert.match(last.at(-1).content, /From the app, on screen in your last answer: Example/);
    assert.match(last[0].content, /Pictures and links/);
    assert.match(last[0].content, /Stored: BTN vs BB, 4-bet pot/);
    await p.waitForTimeout(600);
    const doc = (await chats(p))[0];
    assert.match(doc.turns[1].text, /\[\[example kind=opposite\]\]/);
    assert.ok(doc.turns[1].shown["example kind=opposite"].pick);
    await p.reload();
    await p.waitForSelector("#rail");
    await p.evaluate(async () => (await import("/js/tutor.js")).openChats());
    assert.doesNotMatch(await p.locator(".tpast").innerText(), /\[\[/);
    await p.click(".tpick");
    await p.waitForSelector(".tutor .is-example:not(.tv-wait)", { timeout: 20000 });
    await settled(p);
    assert.deepEqual(await hands(), first);
    assert.equal(await p.locator(".tutor .is-range .grid13").count(), 1);
    // Its flop is gone from the library: the words stay, the pictures become a line.
    await p.route("**/data/flops/index.json", (r) => r.fulfill({ json: [] }));
    await p.reload();
    await p.waitForSelector("#rail");
    await p.evaluate(async (id) => (await import("/js/tutor.js")).resume(id), doc.id || (await p.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("pokey:chats")).split(":").pop())));
    await p.waitForSelector(".tutor .tv-gone", { timeout: 20000 });
    await settled(p);
    assert.match(await p.locator(".tlog").innerText(), /So look at the kicker/);
    assert.match(await p.locator(".tutor .tv-gone").last().innerText(), /no longer stored/);
  });

  await test("an old chat without markers, and one whose hand is a topic", {}, async (p) => {
    await p.waitForSelector("#rail");
    await p.evaluate(async () => {
      const s = await import("/js/store.js");
      s.put("chats", "old1", { title: "Old", facts: ["x"], turns: [{ role: "user", text: "Why?" }, { role: "assistant", text: "Because of **fold equity**." }] });
      s.put("chats", "old2", { title: "Study", facts: ["x"], place: { line: ["f", "f", "r2.5"], stack: 100, players: 6 }, turns: [{ role: "user", text: "Show" }, { role: "assistant", text: "Here.\n\n[[range]]" }] });
      (await import("/js/tutor.js")).resume("old1");
    });
    assert.match(await p.locator(".tlog").innerText(), /fold equity/);
    await p.evaluate(async () => (await import("/js/tutor.js")).resume("old2"));
    await p.waitForSelector(".tutor .is-range:not(.tv-wait)");
    assert.match(await p.locator(".tutor .is-range").innerText(), /BTN against a CO open/);
  });

  // A mistake that has its grade today: aces folded on the button. Those on the sample flop have none any more.
  const at = Date.now() - 36e5;
  const miss = { start: at, drill: "open", mode: "endless", at, hands: [{ t: at, k: "pf|f f f", d: "open", s: 0, c: [51, 50], b: [], p: "BTN", a: 0, acts: ["f", "r2.5"], f: [0, 100], e: null, g: "blunder", l: null, pot: 1.5, n: "BTN first in" }] };
  for (const size of [[390, 844], [1280, 800]]) await test(`links at ${size[0]}: there and back to the same place`, { size, data: { ...sessions(), miss }, at: "#study" }, async (p) => {
    await open(p, "Preflop");
    const phone = size[0] < 700;
    await ask(p, "draw: [[lesson id=odds]]\n\nThen this:\n\n[[range]]\n\n[[example drill=open]]\n\n[[study]]");
    await ask(p, "draw: More.\n\n[[drill id=bb-defend]]\n\n[[past]]");
    const log = p.locator(".tlog");
    const visit = async (sel, screen, seen, back) => {
        const b = p.locator(sel).first();
      await b.scrollIntoViewIfNeeded();
      await p.waitForTimeout(100);
      const top = await log.evaluate((e) => e.scrollTop);
      await b.click();
      await p.waitForSelector(".tv-back", { state: "attached" });
      await p.waitForSelector(seen, { timeout: 20000 });
      assert.equal(await p.evaluate(() => location.hash), "#" + screen);
      assert.equal(await p.locator(".tutor").isVisible(), !phone);
      if (phone) {
        await p.waitForSelector(".tv-back");
        await p.shot("back-bar-" + screen);
        await back();
        await p.waitForSelector(".tutor:not([hidden])");
        await p.waitForTimeout(150);
      } else await p.goBack();
      await p.waitForSelector(".tv-back", { state: "detached" });
      assert.ok(Math.abs((await log.evaluate((e) => e.scrollTop)) - top) < 3, "the chat moved");
      assert.equal(await p.locator(".tutor .tv-wait").count(), 0);
    };
    const pill = () => p.click(".tv-back button >> nth=0");
    await visit(".is-lesson .tv-go", "learn", ".learn h1", () => p.goBack());
    await visit(".is-example .tv-go", "practice", ".practice .act", pill);
    await visit(".is-study .tv-go", "study", ".study .grid13", () => p.goBack());
    await visit(".is-range .tv-open", "study", ".study .grid13", pill);
    await visit(".is-drill .tv-go", "practice", ".practice .act", () => p.goBack());
    await visit(".is-past .tv-go", "practice", ".practice .pr.done", pill);
  });

  await test("Study opens at the exact node, and a hand without grades has no button to play it", {}, async (p) => {
    await open(p, "Flop");
    await ask(p, 'draw: [[study then="call; Th"]]\n\n[[example kind=call]]');
    await p.waitForSelector(".is-example li");
    assert.equal(await p.locator(".is-example .tv-go").count(), 0, "no grades in this pot, so Practice does not deal it and no button says so");
    await p.click(".is-study .tv-go");
    await p.waitForSelector(".study .spot-head h2");
    assert.match(await p.locator(".study").innerText(), /BB to act on the turn/);
  });

  await test("an example hand is dealt as shown", {}, async (p) => {
    await open(p, "Preflop");
    await ask(p, "draw: [[example kind=opposite]]");
    const row = p.locator(".is-example li", { has: p.locator(".tv-go") }).first();
    const cards = await row.locator(".card").evaluateAll((l) => l.map((c) => c.getAttribute("aria-label")));
    await row.locator(".tv-go").click();
    await p.waitForSelector(".practice .act");
    assert.deepEqual(await p.locator(".practice .mine .card").evaluateAll((l) => l.map((c) => c.getAttribute("aria-label"))), cards);
    assert.match(await p.locator(".practice .pr-spot").innerText(), /BTN/);
  });

  await test("solve: a river in the chat, with progress and the result, kept when reopened", {}, async (p) => {
    await open(p, "Turn");
    await ask(p, 'draw: Try it.\n\n[[solve then="check; check; 2c"]]');
    assert.match(await p.locator(".is-solve").innerText(), /Solve this river/);
    await p.click(".is-solve .btn.main");
    await p.waitForSelector(".is-solve .grid13", { timeout: 60000 });
    assert.match(await p.locator(".is-solve").innerText(), /BB to act on the river[^]*of the pot of perfect play[^]*All hands/);
    await p.shot("solved");
    await p.waitForTimeout(600);
    assert.ok((await chats(p))[0].turns[1].shown['solve then="check; check; 2c"'].done.mix.length);
    await ask(p, "draw: ok");
    assert.match(await p.evaluate(() => window.fakeLog.at(-1).turns.at(-1).content), /Solved K♦ 8♣ 5♥ 10♥ 2♣/);
    await p.reload();
    await p.waitForSelector("#rail");
    await p.evaluate(async () => { const m = await import("/js/tutor.js"); m.openChats(); });
    await p.click(".tpick");
    await p.waitForSelector(".is-solve .tv-acts", { timeout: 60000 });
    assert.match(await p.locator(".is-solve").innerText(), /Solved earlier/);
  });

  await test("solve: stopping it brings the offer back", {}, async (p) => {
    await open(p, "Flop");
    await ask(p, 'draw: [[solve then="call; 2c"]]');
    // Tapped from inside the page: Playwright waits for the page to hold still first, and by then the turn can be solved.
    await p.evaluate(async () => {
      document.querySelector(".is-solve .btn.main").click();
      const stop = () => [...document.querySelectorAll(".is-solve button")].find((x) => x.textContent === "Stop");
      for (let i = 0; i < 1000 && !stop(); i++) await new Promise((r) => setTimeout(r, 10));
      stop().click();
    });
    await p.waitForSelector(".is-solve .btn.main", { timeout: 10000 });
    assert.equal(await p.locator(".is-solve .grid13").count(), 0);
    assert.match(await p.locator(".is-solve").innerText(), /Solve this turn/);
  });

  await test("solve: ranges the tutor described are marked as an estimate", {}, async (p) => {
    await open(p, "Preflop");
    await ask(p, 'draw: [[solve board="Ah Kd 7c 2s 9h" pot=20 stack=60 oop="22+, ATs+, KTs+, AJo+" ip="77+, A9s+, KJs+, AQo+"]]');
    await p.click(".is-solve .btn.main");
    await p.waitForSelector(".is-solve .grid13", { timeout: 60000 });
    assert.match(await p.locator(".is-solve").innerText(), /tutor's estimate/);
  });

  await test("our own server: markers in pieces of any size, no tools needed", { claude: null }, async (p) => {
    await p.route("**/api/me", (r) => r.fulfill({ json: { user: { name: "x" }, tutor: true } }));
    await p.route("**/api/sync**", (r) => r.fulfill({ json: { now: 1, docs: [] } }));
    await p.route("**/api/doc", (r) => r.fulfill({ json: {} }));
    const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
    const text = 'They bet wide.\n\n[[range who=them hand="AKs"]]\n\nSo call.';
    await p.route("**/api/tutor", (r) => r.fulfill({ contentType: "text/event-stream", body: ": open\n\n" + text.match(/[^]{1,3}/g).map((t) => ev("text", { text: t })).join("") + ev("done", { content: [{ type: "text", text }], stop_reason: "end_turn", model: "claude-opus-5-6" }) }));
    await p.reload();
    await open(p, "Preflop");
    await ask(p, "What do they have?");
    assert.equal(await p.locator(".tutor .is-range .grid13").count(), 1);
    assert.doesNotMatch(await p.locator(".tlog").innerText(), /\[\[|who=/);
  });

  await test("quick replies", {}, async (p) => {
    await open(p, "Flop");
    await p.waitForSelector(".tchips button");
    const t = await p.locator(".tchips").innerText();
    assert.match(t, /What does BTN bet with here/);
    assert.match(t, /Show me a similar hand/);
    assert.match(t, /turn card I can solve/);
  });

  for (const [w, hh, dark] of [[390, 844, false], [390, 844, true], [360, 740, false], [360, 740, true], [1280, 800, false], [1280, 800, true]]) await test(`looks at ${w}${dark ? " dark" : ""}`, { size: [w, hh], dark }, async (p) => {
    await open(p, "Flop");
    let n = 0;
    for (const m of ["Most of their range is ahead of you, yet it is capped by the hands that would have raised.\n\n[[ranges]]\n\nSo look for hands that block the top.", "[[plays]]\n\nCompare:\n\n[[hand hand=\"8d6d, AKs, KQs\"]]", "[[nextcard]]\n\n[[odds]]", "[[line]]\n\n[[example kind=opposite]]", "[[makeup]]\n\n[[solve then=\"call; 2c\"]]\n\n[[drill id=bb-defend]]"]) {
      await ask(p, "draw: " + m);
      await p.waitForTimeout(500);
      await p.shot(`chat-${w}${dark ? "-dark" : ""}-${++n}`);
    }
  });

  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exitCode = failed ? 1 : 0;
})();
