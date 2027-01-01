// Counts sentences that are true and still weak, in the rows read-look.mjs keeps. The other checkers ask whether a sentence is false; this asks whether it helps.
//   JSONL=x.jsonl node test/tutor/read-look.mjs 300 22 && node test/tutor/weak-words.mjs x.jsonl [examples per kind]
// It is a count to compare before and after a change of words, no pass or fail: each kind was named by reading, and the patterns only find it again.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** A sentence that names a hand next to the player's own and what it does. */
export const LINE = /(?:^|[.:] )(?:Even \S+ is |Do not go much lower|\S+ is (?:good enough|a fold|only close|close|enough)\b[^.]* here|Being (?:suited|offsuit) makes the difference|(?:Pairs|Suited|Offsuit) [^.]* are clearly worth|From \S+ (?:up|down))/;
const made = (r) => r.street > 0 && !r.fact?.draw && /pair|set|trips|^(?:two|a) /.test(r.made || "");
export const KINDS = {
  "rule and low-stakes note say the same habit": (s) => !!s.low && /tips it|how often they bluff|what they pay you later|how often (?:worse|better) hands/.test(s.tip || ""),
  "rule that tells nothing": (s) => /^(?:In a close spot take|Close spots cost little|When two choices are worth the same|Folding is not giving up|Where two choices are this close|When a solution is not sure|Not every choice has)/.test(s.tip || ""),
  "good price but more bets, and not why this hand": (s) => s.code === "later" && !LINE.test(s.text) && !/cards? improve your hand|do not help you|give you a set|on the turn (?:leaves|puts) you/.test(s.text),
  "a 3-bet before the flop, and no hand where it ends": (s, r) => /^three (?:call|fold)$/.test(s.code) && !LINE.test(s.text),
  "no clear reason, beside one": (s) => /We see no clear reason/.test(s.text) && /Most of your hands bet here|You (?:reraised|4-bet) before/.test(s.text),
  "too long for a phone": (s) => (s.text || "").length > 420,
  "clumsy: comes too close to checking to be called wrong": (s) => /comes too close to/.test(s.text || ""),
  "low-stakes note says: like the solver": (s) => /^Play it like the solver/.test(s.low || ""),
  "low-stakes fold note where bluffs do not matter": (s, r) => s.lowRule === "fold" && r.fact?.equity2 !== undefined && r.fact.equity2 > r.fact.equity - 0.01,
  "how we work instead of why": (s) => /[Ww]ith our ranges|other good ranges|more exact check|hold up with all|holds up with all/.test(s.text),
  "opening hand, and no hand where it ends": (s, r) => r.street === 0 && s.code === "both" && !LINE.test(s.text),
  "rule that speaks for the other play": (s, r) => s.right && ((/^Call/.test(s.answer) && /^The bigger the bet, the more often|^Whoever reraised before the flop has many big pairs/.test(s.tip || "")) || (r.street > 0 && r.fact && !r.fact.draw && /^Bluff with hands that can win in two ways/.test(s.tip || ""))),
  "the same thing said twice": (s) => /best hand there is right now\. No hand beats/.test(s.text),
  "a very strong hand called often ahead": (s, r) => (r.beats ?? 0) >= 0.9 && /often ahead/.test(s.text),
  "only a little less, beside a clear verdict": (s) => s.counts && /only a little less/.test(s.text),
};
export function weigh(rows) {
  const out = Object.fromEntries(Object.keys(KINDS).map((k) => [k, { right: 0, wrong: 0, eg: [] }]));
  const last = [];
  let again = 0, rules = 0;
  for (const r of rows) for (const s of r.said) {
    for (const [k, f] of Object.entries(KINDS)) if (f(s, r)) { out[k][s.right ? "right" : "wrong"]++; out[k].eg.push([r, s]); }
    if (!s.right || !s.tip) continue;
    rules++;
    if (last.slice(-10).includes(s.tip)) again++;
    last.push(s.tip);
  }
  const line = rows.filter((r) => made(r) && r.said[0]?.counts && ["later", "price", "neither", "callOnly"].includes(r.said[0].code));
  // Calls and folds that are clear, with a pair or better: whether a neighbour exists is known where read-look.mjs kept it (`next`).
  const pairs = rows.filter((r) => r.street > 0 && r.call > 0 && made(r) && r.said[0]?.counts && r.said[0].score === 100 && /^(?:Call|Fold)/.test(r.said[0].answer) && !["same", "lean"].includes(r.said[0].code));
  const shown = pairs.filter((r) => LINE.test(r.said[0].text));
  return { out, again, rules, pairs: { all: pairs.length, shown: shown.length, room: pairs.filter((r) => r.next && !shown.includes(r)).length, none: pairs.filter((r) => r.next === "" && !shown.includes(r)).length }, line: [line.filter((r) => LINE.test(r.said[0].text)).length, line.length] };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = readFileSync(process.argv[2], "utf8").trim().split("\n").map((x) => JSON.parse(x));
  const n = Number(process.argv[3] || 0);
  const { out, again, rules, line, pairs } = weigh(rows);
  console.log(`${rows.length} hands\n${"".padEnd(52)} right  wrong`);
  for (const [k, v] of Object.entries(out).sort((a, b) => b[1].right + b[1].wrong - a[1].right - a[1].wrong)) {
    console.log(`${k.padEnd(52)} ${String(v.right).padStart(5)}  ${String(v.wrong).padStart(5)}`);
    for (const [r, s] of v.eg.slice(0, n)) console.log(`    #${r.k} ${r.cards} on ${r.board || "-"}, ${s.answer}: ${s.text}\n       Remember: ${s.tip}\n       Low: ${s.low || "-"}`);
  }
  console.log(`rule read within the last ten right answers: ${again} of ${rules}\nclear answers with a made hand that name a hand next to it: ${line[0]} of ${line[1]}\nclear calls and folds with a pair or better: ${pairs.all}, a neighbour named in ${pairs.shown}, left out for want of room ${pairs.room}, none to name ${pairs.none}`);
}
