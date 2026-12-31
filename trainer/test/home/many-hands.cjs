// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ [ENGINE=webkit] node many-hands.cjs [2000 5000]   Measures My hands with many hands: room in the browser, time to open, to filter, to keep. No test, only figures.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const { ENGINE = "chromium" } = process.env;
(async () => {
  const { many } = await import("./many-hands.mjs");
  const b = await pw[ENGINE].launch();
  for (const n of process.argv.length > 2 ? process.argv.slice(2).map(Number) : [400, 2000, 5000]) {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    p.setDefaultTimeout(120000);
    p.on("pageerror", (e) => console.log(String(e)));
    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    const out = await p.evaluate(async ([hands]) => {
      const [store, own, { fromHistory }] = await Promise.all(["store.js", "own-hands.js", "hand.js"].map((f) => import("/js/" + f)));
      const used = () => Object.keys(localStorage).reduce((t, k) => t + k.length + localStorage[k].length, 0);
      const before = used();
      let t = performance.now();
      let lost = 0;
      const put = (id, d) => (store.put("meta", id, d), store.status.full && lost++);
      for (let i = 0; i < hands.length; i += 40) put("hh-m" + i, { kind: "hands", created: 1, hands: hands.slice(i, i + 40) });
      const o = { hands: hands.length, keepMs: Math.round(performance.now() - t), handsChars: used() - before };
      // Every hand that can be worked out after the flop, with answers as long as the usual ones.
      const v = (n) => `3${n > 6 ? "t" : ""}|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`;
      const said = { text: "You have top pair with a good kicker. Many worse hands call this bet, and few better ones are left in the range.".repeat(2), tip: "Bet good pairs while worse hands still pay you." };
      const list = own.waiting(own.kept());
      const at = used();
      for (const { hand: h, key } of list) {
        const x = hands.find((y) => y.site + y.id === key);
        const spots = x.acts.flatMap((a, i) => (a.p === x.hero && a.s ? [{ at: i, from: "solver", i: 0, g: { grade: i % 3 ? "best" : "mistake", score: i % 3 ? 100 : 25, loss: i % 3 ? 0 : 1.2345, share: 0.1234 }, pot: 12.3456, call: 5, m: 0.005, acts: [{ t: "f" }, { t: "c", to: 5 }, { t: "r", to: 16.25 }], f: [0.0312, 0.9012, 0.0676], e: [0, 1.6123, 1.4123], exploit: 0.0002, why: "", said }] : []));
        put("hs-" + key.replace(/[^\w-]/g, ""), { kind: "solved", v: v(h.n), over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots });
      }
      Object.assign(o, { workedOut: list.length, answersChars: used() - at, all: used(), documentsWithoutRoom: lost });
      t = performance.now();
      const { go } = await import("/js/app.js");
      go("more", { page: "hands" });
      while (!document.querySelector(".hands .hand-row")) await new Promise((r) => setTimeout(r, 5));
      o.listMs = Math.round(performance.now() - t);
      while (!document.querySelector(".hh-sum .bignums")) await new Promise((r) => setTimeout(r, 5));
      o.gradedMs = Math.round(performance.now() - t);
      while (document.querySelector(".hh-habits").hidden) await new Promise((r) => setTimeout(r, 20));
      o.patternsMs = Math.round(performance.now() - t);
      t = performance.now();
      document.querySelector(".hf-bar .chip-btn").click();
      o.filterMs = Math.round(performance.now() - t);
      t = performance.now();
      const s = document.querySelector(".hf-bar select");
      s.value = "cost";
      s.dispatchEvent(new Event("change"));
      o.sortMs = Math.round(performance.now() - t);
      // How much a site may keep here.
      let room = used();
      for (let i = 0; i < 400; i++) try { localStorage["fill" + i] = "x".repeat(50000); room += 50000; } catch { break; }
      o.browserRoom = room;
      return o;
    }, [many(n)]);
    console.log(ENGINE, JSON.stringify(out));
    await p.context().close();
  }
  await b.close();
})();
