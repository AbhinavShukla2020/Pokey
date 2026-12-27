// Stand-in solved flops for tests: real preflop ranges and the real file format, but made-up flop strategies.
// Lets every drill run before (or without) the hour-long library job. Used only through route interception.
const TITLES = {
  "btn-bb": ["BTN vs BB", "raised pot", "f f f r2.5 f c", [1, 5], ["Kd8c5h", "9s8s6d"]], "utg-btn": ["UTG vs BTN", "raised pot", "r2.5 f f c f f", [2, 5], ["Ad8d5c"]],
  "sb-bb": ["SB vs BB", "raised pot", "f f f f r3 c", [0, 1], ["Kh9c4s"]], "limp-bb": ["SB vs BB", "limped pot", "f f f f c x", [0, 1], ["Kd7s3c"]],
  "btn-bb3": ["BTN vs BB", "3-bet pot", "f f f r2.5 f r11 c", [1, 5], ["7c5d2h", "8h4h3c"]], "sb-bb3": ["SB vs BB", "3-bet pot", "f f f f r3 r9 c", [0, 1], ["Ah7h2c"]],
};
/** Runs in the page: returns {index, bins: {id: base64}}. */
async function build(TITLES) {
  const E = await import("/js/engine.js");
  const C = await import("/js/cards.js");
  const index = [];
  const betting = { allin: 1, bet: [[0.33, 0.75], [0.5, 1], [0.75, 1.3]], raise: [[0.75], [0.75], [0.75]], raises: 2 }; // the full menu, or the app leaves them out
  const bins = {};
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [match, [who, pot_type, l, seats, flops]] of Object.entries(TITLES)) for (const flop of flops) {
    const line = l.split(" ");
    const pf = await E.preflop(line);
    if (!pf.over) throw new Error("not over: " + l);
    const board = C.parse(flop);
    const reach = seats.map((s) => C.COMBOS.map((c, i) => (c.some((x) => board.includes(x)) ? 0 : pf.seats[s].reach[C.CLASS[i]])).map((x) => (x < 0.06 ? 0 : x)));
    const hands = reach.map((r) => r.map((x, i) => [x, i]).filter(([x]) => x > 0).map(([, i]) => i));
    const pot = pf.pot;
    const stack = Math.min(...seats.map((s) => pf.seats[s].stack));
    const r2 = (x) => Math.round(x * 100) / 100;
    const nodes = [];
    const data = [];
    const add = (s, p, acts) => {
      const freq = acts.map(() => []);
      const ev = acts.map(() => []);
      for (const c of hands[p]) {
        const g = C.read(C.COMBOS[c], board).group / 8;
        const w = acts.map((a) => Math.max(0, (a.t === "f" ? 0.7 - 2 * g : a.t === "c" || a.t === "x" ? 0.6 : g * 1.5) + rnd() * 0.6 - 0.2) ** 2 + 1e-3);
        const t = w.reduce((x, y) => x + y);
        const f = w.map((x) => Math.round((x / t) * 200));
        const base = g * pot;
        acts.forEach((a, i) => (freq[i].push(f[i]), ev[i].push(Math.round((a.t === "f" ? 0 : base - (1 - w[i] / t) * 0.1 * pot) * 100))));
      }
      nodes.push({ s, p, acts, off: data.length, mix: [] });
      freq.flat().forEach((x) => data.push(x));
      ev.flat().forEach((x) => data.push(x & 255, (x >> 8) & 255));
    };
    const sizes = [0.33, 0.75].map((k) => r2(k * pot));
    const bets = [{ t: "x" }, ...sizes.map((to) => ({ t: "b", to }))];
    const face = (s, p, b) => {
      const to = r2(b + 0.75 * (pot + 2 * b));
      add(s, p, [{ t: "f" }, { t: "c" }, { t: "r", to }]);
      add([...s, 2], 1 - p, [{ t: "f" }, { t: "c" }]);
    };
    add([], 0, bets);
    sizes.forEach((b, i) => face([i + 1], 1, b));
    add([0], 1, bets);
    sizes.forEach((b, i) => face([0, i + 1], 0, b));
    const id = `${match}-${flop}`;
    const head = new TextEncoder().encode(JSON.stringify({ id, match, betting, line, seats, board: flop, pot, stack, exploit: 0.006, hands, weights: hands.map((h, p) => h.map((c) => Math.round(reach[p][c] * 1000))), nodes, ev: [0, 0] }));
    const out = new Uint8Array(4 + head.length + data.length);
    new DataView(out.buffer).setUint32(0, head.length, true);
    out.set(head, 4);
    out.set(data, 4 + head.length);
    let t = "";
    out.forEach((x) => (t += String.fromCharCode(x)));
    bins[id] = btoa(t);
    index.push({ id, match, betting, who, pot_type, line, seats, board: flop, pot, stack, exploit: 0.006, ev: [0, 0], kb: 1 });
  }
  return { index, bins };
}
const { entries } = require("../../web/js/stored.js");
/** Serve the stand-ins, together with whatever is really in the library, to every page of a context. `sized`: only flops whose bet sizes are graded: by the rule in menu.js those with two on the river, which no stored flop has. */
exports.fake = async (ctx, url, { sized } = {}) => {
  const p = await ctx.newPage();
  await p.goto(url);
  const real = entries(await p.evaluate(() => fetch("data/flops/index.json").then((r) => r.json()))).filter((x) => !sized || x.betting?.bet?.[2]?.length === 2);
  const { index, bins } = await p.evaluate(`(${build})(${JSON.stringify(TITLES)})`);
  await p.close();
  const extra = index.filter((x) => !real.some((y) => y.id === x.id));
  await ctx.route("**/data/flops/*", (r) => {
    const f = r.request().url().split("/").pop();
    if (f === "index.json") return r.fulfill({ json: [...real, ...extra] });
    const id = f.replace(".bin", "");
    return extra.some((x) => x.id === id) ? r.fulfill({ body: Buffer.from(bins[id], "base64") }) : r.continue();
  });
};
