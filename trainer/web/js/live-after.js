// After a live session: what luck does to a result, and what the solver says about the hands that were noted. The two are never put into one figure.
import { counts } from "./model.js";
import { WRONG } from "./hand-filter.js";
import { grades, keyOf, waiting, worst } from "./own-hands.js";
import { dollars } from "./table-money.js";
import { hours, lasted, net, stakesSay, totals } from "./notes.js";

/** One session's result against what luck alone does in that time, in words; "" while it runs. No rate per hour, on purpose. */
export function luckSay(s) {
  const won = net(s);
  if (won === null) return "";
  const { swing } = totals([s]);
  const about = swing >= 100 ? Math.round(swing / 25) * 25 : Math.max(5, Math.round(swing / 5) * 5);
  const usual = `In ${lasted(hours(s))} at ${stakesSay(s)}, luck alone usually moves a result by about ${dollars(about)}, up or down. That is a rough estimate.`;
  const far = swing ? Math.abs(won) / swing : 0;
  return `${usual} ${far <= 1 ? "Yours is within that." : far <= 2 ? "Yours is more, which luck alone does about every third session." : "Yours is far more, which is rare for luck alone, but a deep stack or a wild table does it too."} One session says nothing about how well you play.`;
}

/** What is known about one hand: {key, list, bad}; `bad` is its worst graded decision when that was wrong, `n` how many were graded. */
async function one(x) {
  const list = (await grades(x)).filter((d) => counts(d.grade));
  const w = worst(list);
  return { key: keyOf(x), n: list.length, wrong: list.filter((d) => WRONG.includes(d.grade)).length, bad: w && WRONG.includes(w.grade) ? w : null };
}
/** {by: Map of key to one(), n graded decisions, wrong, open: hands to be worked out after the flop} */
export async function playOf(hands) {
  const all = [];
  for (const x of hands) all.push(await one(x));
  return { by: new Map(all.map((x) => [x.key, x])), n: all.reduce((t, x) => t + x.n, 0), wrong: all.reduce((t, x) => t + x.wrong, 0), open: waiting(hands) };
}

/** A hand in one line: the play first, and where the money went the other way that is called luck. won: dollars, or null. */
export function handSay(k, won, open = false) {
  if (!k?.n) return open ? "Not worked out yet" : "Not graded";
  if (k.bad) return won > 0 ? "A mistake, and lucky to win" : "A mistake";
  return `${open ? "No mistake so far" : "No mistake found"}${won < 0 ? ", lost anyway" : ""}`;
}
/** All of them together. */
export function playSay({ n, wrong }) {
  if (!n) return "Nothing is graded yet.";
  return `${wrong ? `${wrong} of ${n} graded decisions ${wrong === 1 ? "was" : "were"} wrong.` : n === 1 ? "The one graded decision was right." : `All ${n} graded decisions were right.`} You note the hands you remember, often the big ones, so this is not how you played all night.`.replace("1 of 1 graded decisions was", "The one graded decision was");
}
