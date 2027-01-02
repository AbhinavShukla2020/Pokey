// NODE_PATH=<playwright>/node_modules node drills.test.cjs [spots per preflop drill] [per postflop drill] [real]
// Deals spots from every drill in a real browser and checks them. "real" skips the stand-in flops.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
(async () => {
  const [n0 = 200, n1 = 25] = process.argv.slice(2).filter((x) => +x).map(Number);
  const only = process.env.ONLY?.split(",");
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  if (!process.argv.includes("real")) await fake(ctx, url);
  const p = await ctx.newPage();
  const noise = [];
  p.on("console", (m) => m.type() === "error" && !/ERR_|404|Failed to load/.test(m.text()) && noise.push(m.text()));
  p.on("pageerror", (e) => noise.push(String(e)));
  await p.goto(url);
  const ids = await p.evaluate(() => import("/js/drills.js").then(async (m) => (await m.flopsIn, m.DRILLS.filter((d) => !d.multi && d.available !== false).map((d) => [d.id, d.street, d.lines ? 0 : 1]))));
  console.log(ids.length, "drills");
  let bad = 0;
  for (const [id, , post] of ids) {
    if (only && !only.includes(id)) continue;
    const r = await p.evaluate(async ([id, n, budget]) => {
      const D = await import("/js/drills.js");
      const M = await import("/js/model.js");
      const bad = [];
      const seen = new Set();
      const times = [];
      const titles = {};
      let hard = [0, 0, 0];
      const samples = [];
      const from = performance.now();
      const d = D.drill(id);
      const same = (a, b, tol) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);
      for (let i = 0; i < n && performance.now() - from < budget; i++) {
        const t = performance.now();
        let x;
        try {
          x = await d.make({});
        } catch (e) {
          bad.push("make: " + e.message);
          continue;
        }
        times.push(performance.now() - t);
        const say = (w) => bad.push(`${w} at ${x.key} ${x.hero.cards}`);
        const s = x.freq.reduce((a, b) => a + b, 0);
        if (Math.abs(s - 1) > 1e-6 || x.freq.some((f) => !(f >= 0 && f <= 1))) say("frequencies");
        if (x.ev && (x.ev.length !== x.acts.length || x.ev.some((e) => !Number.isFinite(e)))) say("ev");
        const cards = [...x.hero.cards, ...x.board];
        if (new Set(cards).size !== cards.length || cards.some((c) => !(c >= 0 && c < 52))) say("duplicate cards");
        if (x.board.length !== [0, 3, 4, 5][x.street]) say("board");
        const me = x.seats[x.hero.seat];
        const facing = x.toCall > 0;
        for (const a of x.acts) {
          if ((a.t === "f") && !facing) say("fold for free");
          if (a.t === "x" && facing) say("check facing a bet");
          if (a.t === "c" && !facing) say("call nothing");
          if (a.t === "b" && Math.max(...x.seats.map((q) => q.bet)) > 0) say("bet into a bet");
          if ((a.t === "b" || a.t === "r") && !(a.to > Math.max(...x.seats.map((q) => q.bet)) && a.to <= me.bet + me.stack + 0.02)) say("size " + a.to);
        }
        if (x.trail && x.trail.some((q) => q.a && q.mix < 0.03)) say("rare action on the way");
        if (x.trail) {
          const o = 1 - x.view.player;
          const add = (r) => r.reduce((a, b) => a + b, 0);
          if (add(x.view.reach[o]) < 0.02 * add(x.tree.start.reach[o])) say("opponent almost never here");
        }
        if (me.folded || !me.hero || x.seats.filter((q) => !q.folded).length < 2) say("seats");
        if (d.street && x.view.reach[x.view.player].filter((w) => w > 0).length < 5) say("tiny range");
        if (D.explain(x, 0).some((t) => /NaN|undefined|null/.test(t)) || D.rangeSummary(x).some((t) => /NaN|undefined|null/.test(t))) say("words");
        if (post(i)) {
          const a = JSON.parse(JSON.stringify(M.attempt(x, 0)));
          const y = await D.replay(a).catch((e) => (say("replay " + e.message), null));
          if (y && !(y.key === x.key && y.title === x.title && y.sig === x.sig && y.pot === x.pot && same(y.freq, x.freq, 1e-6) && JSON.stringify(y.acts) === JSON.stringify(x.acts) && JSON.stringify(y.history) === JSON.stringify(x.history))) say("replay differs");
          if (!/^[A-Za-z0-9_-]{1,128}$/.test(D.cardId(a))) say("card id " + D.cardId(a));
        }
        titles[x.title] = (titles[x.title] || 0) + 1;
        hard[x.hard]++;
        seen.add(x.sig);
        if (samples.length < 1) {
          await D.rangeEquity(x);
          samples.push([x.key, x.title, x.acts.map((a, i) => M.actLabel(a, { pot: x.pot }) + " " + x.freq[i].toFixed(2)).join(" / "), ...D.explain(x, 0), await D.flips(x), ...D.rangeSummary(x)].join("\n      "));
        }
      }
      function post(i) { return i % 3 === 0; }
      times.sort((a, b) => a - b);
      return { n: times.length, bad, uniq: seen.size, med: times[times.length >> 1] | 0, max: times[times.length - 1] | 0, titles: Object.keys(titles).length, hard, samples };
    }, [id, post ? n1 : n0, post ? 25000 : 10000]);
    bad += r.bad.length;
    console.log(`${id}: ${r.n} spots, ${r.uniq} different, ${r.titles} titles, ${r.med} ms median, ${r.max} ms worst, easy/mid/hard ${r.hard}, ${r.bad.length} bad`, r.bad.slice(0, 4));
    console.log(`${r.bad.length ? "FAIL" : "ok  "} ${id}: every spot dealt is in order`);
    if (process.env.SHOW) console.log("      " + r.samples.join("\n"));
  }
  // Whole hands, with choices the solver would never make mixed in, and look-alikes of old answers.
  const r = await p.evaluate(async () => {
    const D = await import("/js/drills.js");
    const M = await import("/js/model.js");
    const bad = [];
    const n = { hands: 0, decisions: 0, proxy: 0, rough: 0, solvedAgain: 0, fold: 0, showdown: 0, offLine: 0, alike: 0, same: 0 };
    const from = performance.now();
    while (performance.now() - from < 45000 && n.hands < 25) {
      let strange = false; // has the player done what the solver never does?
      try {
        const h = await D.fullHand();
        n.hands++;
        for (let k = 0; h.state.decision && k < 12; k++) {
          const d = h.state.decision;
          n.decisions++;
          n.proxy += !!d.proxy;
          n.rough += !!d.rough;
          n.solvedAgain += /^live/.test(d.tree.id);
          if (Math.abs(d.freq.reduce((a, b) => a + b, 0) - 1) > 1e-6 || new Set([...d.hero.cards, ...d.board]).size !== 2 + d.board.length) bad.push("hand " + d.key);
          if (h.state.steps.length && k % 2) {
            const y = await D.replay(JSON.parse(JSON.stringify(M.attempt(d, 0))));
            if (y.key !== d.key || y.freq.some((f, i) => Math.abs(f - d.freq[i]) > 0.02)) bad.push("hand replay " + d.key + " " + y.freq + " / " + d.freq);
          }
          const ok = d.acts.map((a, i) => i).filter((i) => d.acts[i].t !== "f");
          const i = Math.random() < 0.5 ? ok[Math.floor(Math.random() * ok.length)] : d.freq.indexOf(Math.max(...d.freq));
          strange ||= !!d.proxy || d.freq[i] < 0.01;
          await h.act(i);
        }
        const s = h.state;
        n[s.over]++;
        const all = [...s.villain, ...s.board];
        if (!(s.pot > 0 && Number.isFinite(s.net) && new Set(all).size === all.length) || (s.over === "showdown" && s.board.length !== 5)) bad.push("end " + JSON.stringify([s.pot, s.net, all]));
        h.stop();
      } catch (e) {
        // After such a choice there can be nothing left to judge by. Without one there always is.
        if (e.offLine && strange) n.offLine++;
        else bad.push("hand: " + e.message);
      }
    }
    for (const id of ["vs-3bet", "bb-defend", "vs-cbet", "cbet-ip"]) for (let i = 0; i < 8; i++) {
      const d = D.drill(id).available && (await D.drill(id).make());
      if (!d) continue;
      const a = JSON.parse(JSON.stringify(M.attempt(d, 0)));
      const y = await D.similar(a, { now: true });
      n.alike++;
      n.same += y.sig === d.sig && String(y.hero.cards) === String(d.hero.cards);
      if (y.street !== d.street || y.acts.some((x) => x.t === "f") !== d.acts.some((x) => x.t === "f")) bad.push("not alike " + d.key + " " + y.key);
    }
    return { n, bad };
  });
  bad += r.bad.length;
  console.log("full hands and look-alikes:", JSON.stringify(r.n), r.bad.length, "bad", r.bad.slice(0, 5));
  console.log(`${r.bad.length ? "FAIL" : "ok  "} full hands and look-alikes`);
  if (noise.length) console.log("console:", noise.slice(0, 5));
  await browser.close();
  console.log(bad || noise.length ? "FAILED" : "all good");
  process.exit(bad || noise.length ? 1 : 0);
})();
