// Lists every solved flop for the app: node index.mjs  (writes web/data/flops/index.json)
import fs from "node:fs";
import { Tree } from "./web/js/tree.js";
const dir = new URL("./web/data/flops/", import.meta.url).pathname;
const TITLES = {
  "btn-bb": ["BTN vs BB", "raised pot"], "co-bb": ["CO vs BB", "raised pot"], "utg-bb": ["UTG vs BB", "raised pot"],
  "hj-bb": ["HJ vs BB", "raised pot"], "utg-btn": ["UTG vs BTN", "raised pot"],
  "sb-bb": ["SB vs BB", "raised pot"], "limp-bb": ["SB vs BB", "limped pot"], "btn-bb3": ["BTN vs BB", "3-bet pot"],
  "btn-sb3": ["BTN vs SB", "3-bet pot"], "sb-bb3": ["SB vs BB", "3-bet pot"], "co-sb3": ["CO vs SB", "3-bet pot"], "co-btn3": ["CO vs BTN", "3-bet pot"], "btn-bb4": ["BTN vs BB", "4-bet pot"],
};
const order = Object.keys(TITLES);
const out = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".bin"))) {
  const b = fs.readFileSync(dir + f);
  const h = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)));
  // Averages come from the same code the app shows them with.
  const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const brief = async (steps) => {
    const n = await t.node(steps);
    return { acts: n.acts, mix: n.mix.map((x) => Math.round(x * 1000) / 1000), ev: Math.round(n.ev * 1000) / 1000 };
  };
  out.push({
    id: h.id, match: h.match, who: TITLES[h.match][0], pot_type: TITLES[h.match][1], line: h.line, seats: h.seats, board: h.board,
    pot: h.pot, stack: h.stack, exploit: Math.round(h.exploit * 1e4) / 1e4, ev: h.ev.map((x) => Math.round(x * 100) / 100), kb: Math.round(b.length / 1024),
    root: await brief([]), reply: await brief([0]),
  });
}
out.sort((a, b) => order.indexOf(a.match) - order.indexOf(b.match) || a.board.localeCompare(b.board));
fs.writeFileSync(dir + "index.json", "[\n" + out.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n");
console.log(out.length, "flops,", out.reduce((s, x) => s + x.kb, 0), "kB");
