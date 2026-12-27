// Every verdict the app gives in the stored multiway pots, to see what a change of the table DOUBT (multiway-lib.js) does.
//   node test/multiway/verdicts.mjs              counts by street, players who saw it, and whether a bet is faced
//   node test/multiway/verdicts.mjs save FILE    the same, and every single verdict into FILE
//   node test/multiway/verdicts.mjs FILE         what is different now from FILE
// WEB=<url of another web/js/> looks at another copy of the app.
// An answer is one action with one hand that comes this way. "wrong" is what costs points, "right" what is graded and does not.
import fs from "node:fs";
import { load, stop } from "../tutor/app.mjs";

const [L, MW, M, C] = await Promise.all(["multiway-lib", "multiway", "model", "cards"].map((f) => load(`${f}.js`)));
const [save, file] = process.argv[2] === "save" ? [true, process.argv[3]] : [false, process.argv[2]];
const STREET = ["", "flop", "turn", "river"];
const of = (g) => (g.grade === "unsure" ? "-" : { best: "B", good: "G", inaccuracy: "i", mistake: "m", blunder: "b" }[g.grade]);
const all = {}; // place: one letter for each answer
const rows = {};
for (const e of await L.multiIndex()) {
  const pot = await L.openPot(e.id);
  for (const s of pot.streets) for (const x of s.nodes) {
    const v = pot.node(s.k, x.s);
    if (!v || v.acts.length < 2) continue;
    const r = (rows[`${STREET[v.street]}, ${v.many === 2 ? "2" : v.many === 3 ? "3" : "4+"} players, ${e.kind}, ${L.faced(v.acts) ? "facing a bet" : "no bet yet"}`] ??= { answers: 0, right: 0, wrong: 0, none: 0 });
    let text = "";
    for (const c of v.hands.keys()) {
      const d = MW.decision(v, [...C.COMBOS[c]].reverse());
      d.acts.forEach((_, i) => {
        const t = of(M.grade(d, i));
        text += t;
        r.answers++;
        r[t === "-" ? "none" : "BG".includes(t) ? "right" : "wrong"]++;
      });
    }
    all[`${v.street}|${v.many}|${e.id}|${v.key}`] = text;
  }
}
console.table(rows);
if (save) fs.writeFileSync(file, JSON.stringify(all));
else if (file) {
  const was = JSON.parse(fs.readFileSync(file));
  const diff = {};
  for (const k of new Set([...Object.keys(was), ...Object.keys(all)])) {
    const [s, many] = k.split("|");
    const [a, b] = [was[k] ?? "", all[k] ?? ""];
    const d = (diff[`${STREET[s]}, ${many} players`] ??= { answers: 0, changed: 0, "no longer graded": 0 });
    for (let i = 0; i < Math.max(a.length, b.length); i++) d.answers++, a[i] !== b[i] && (d.changed++, b[i] === "-" && d["no longer graded"]++);
  }
  console.table(diff);
}
stop();
