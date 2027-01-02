// TSolver's opening charts for the first seats of a table of seven or eight, for Study alone:   node trainer/tsolver-nine.mjs NINE.json
// NINE.json is what bot/eval/tsolver/tables-spots.py got from TSolver's own command line (`tslove-cli presets`, set 9max-100bb-a0-nl500). Writes web/data/tsolver-nine.json: shares as it gives them, to two decimals, and nothing of ours.
// Its maker allows publishing its numbers, as the owner of this app reports it. js/nine.js reads the file.
import fs from "node:fs";
const SET = "9max-100bb-a0-nl500", SEAT = { 7: "UTG1", 6: "UTG2" };
const open = JSON.parse(fs.readFileSync(process.argv[2], "utf8"))[SET].open;
const text = (r) => Object.entries(r).filter(([, w]) => w >= 0.005).map(([h, w]) => (w > 0.995 ? h : `${h}:${Math.round(w * 100) / 100}`)).join(",");
fs.writeFileSync(new URL("web/data/tsolver-nine.json", import.meta.url), JSON.stringify({
  source: "TSolver 1.1", set: SET, seats: 9, stack: 100, to: 2.5, rake: { percent: 5, cap: 0.6 }, callers: 1,
  behind: Object.fromEntries(Object.entries(SEAT).map(([n, seat]) => [n, { seat, open: text(open[seat]) }])),
}, null, 1) + "\n");
