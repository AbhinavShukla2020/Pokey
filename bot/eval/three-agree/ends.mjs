// How many players a stored three-player flop leaves for the turn, and through which play:   node ends.mjs     See ../THREE-AGREE.md.
const T = new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots = true;
const { load, stop } = await import(T + "test/tutor/app.mjs");
const L = await load("multiway-lib.js");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const NAME = ["SB", "BB", "UTG", "HJ", "CO", "BTN"];
const all = {};
for (const e of await L.multiIndex()) {
  const pot = await L.openPot(e.id).catch(() => null);
  if (!pot || pot.seats.length !== 3) continue;
  const o = { 1: 0, 2: 0, 3: 0, pair: {}, way: {} };
  const walk = (steps, w, inn, log) => {
    const v = pot.node(0, steps);
    const reach = v.reach[v.p];
    const t = sum([...v.hands].map(([c]) => reach[c]));
    v.acts.forEach((a, i) => {
      const f = sum([...v.hands].map(([c, y]) => reach[c] * y.freq[i])) / t;
      if (!(f > 1e-4)) return;
      const left = a.t === "f" ? inn.filter((p) => p !== v.p) : inn;
      const said = [...log, `${NAME[pot.seats[v.p]]} ${{ f: "folds", x: "checks", c: "calls", b: "bets", r: "raises", a: "all in" }[a.t] ?? a.t}`];
      const next = pot.streets[0].nodes.some((n) => n.s.join(".") === [...steps, i].join("."));
      if (next && left.length > 1) return walk([...steps, i], w * f, left, said);
      o[left.length] += w * f;
      if (left.length !== 2) return;
      const k = left.map((p) => NAME[pot.seats[p]]).join("+");
      o.pair[k] = (o.pair[k] || 0) + w * f;
      o.way[said.join(", ")] = (o.way[said.join(", ")] || 0) + w * f;
    });
  };
  walk([], 1, [0, 1, 2], []);
  all[e.id] = o;
  const pc = (x) => `${Math.round(100 * x)}%`;
  console.log(e.id.padEnd(22), `three ${pc(o[3])}, two ${pc(o[2])}, over ${pc(o[1])}`, Object.entries(o.pair).map(([k, x]) => `${k} ${pc(x)}`).join(" "), "|", Object.entries(o.way).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, x]) => `${k} ${pc(x)}`).join("; "));
}
stop();
process.exit();
