// Which rule to give when several fit a hand equally well: the one the player has not read for longest. Rules are only ever
// weighed against others that are as true and as close to the hand, so variety never costs relevance.
//   told(d, code, [[id, text], ...], rest) -> [id, text], the same one however often the same decision is explained.
//   rest: say nothing rather than repeat one of the last so many rules, for places where the rule is only an addition
const KEY = "pokey-told";
const KEEP = 500; // a week or so: with fewer, a rule read yesterday counts as one never read
let recent = null;
const load = () => {
  if (recent) return recent;
  try {
    const l = JSON.parse(localStorage.getItem(KEY) || "[]");
    recent = Array.isArray(l) ? l.filter((x) => typeof x === "string").slice(-KEEP) : [];
  } catch {
    recent = [];
  }
  return recent;
};
export function told(d, code, list, rest = 0) {
  const l = list.filter((x) => x && x[1]);
  const mine = (d.told ??= {});
  if (mine[code] === "") return ["", ""];
  const old = l.find((x) => x[0] === mine[code]);
  if (old || !l.length) return old || ["", ""];
  const seen = load();
  // Never read comes before read long ago; among equals the first, which fits the hand most closely.
  const best = l.reduce((a, b) => (seen.lastIndexOf(b[0]) < seen.lastIndexOf(a[0]) ? b : a));
  if (rest && seen.slice(-rest).includes(best[0])) return [(mine[code] = ""), ""];
  mine[code] = best[0];
  seen.push(best[0]);
  if (seen.length > KEEP) seen.splice(0, seen.length - KEEP);
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch { /* private window: remembered until it is closed */ }
  return best;
}

const BY = "pokey-told-by";
/** For a hand that is read again after a reload: the rules its decision `id` was given come first, so that its words stay the same. Call what this returns once the words are there. */
export function sameRules(d, id) {
  let by = {};
  try { by = JSON.parse(localStorage.getItem(BY) || "{}") || {}; } catch { /* none are kept */ }
  if (by[id]) d.told = { ...by[id], ...d.told };
  return () => {
    if (!d.told || JSON.stringify(by[id]) === JSON.stringify(d.told)) return;
    const l = Object.entries({ ...by, [id]: d.told }).slice(-200);
    try { localStorage.setItem(BY, JSON.stringify(Object.fromEntries(l))); } catch { /* the words may change after a reload */ }
  };
}

/* ---------- rules that were on the screen in the last days ---------- */

const SHOWN = "pokey-rules";
const DAYS = 3;
const DAY = 864e5;
let rules = null;
const ruleId = (t) => t.replace(/[\d.]+/g, "#").slice(0, 70);
/**
 * Was this rule on the screen in the last three days? Then it is left out: the reason stands there without it. After a wrong answer (`wrong`) it always comes, for the same mistake twice is what a rule
 * is for. Whoever asks shows the rule when the answer is no, and that is remembered. The same hand opened again gives the same answer.
 */
export function restsRule(d, text, wrong, now = Date.now()) {
  if (!text) return false;
  const id = ruleId(text);
  const mine = (d.rests ??= {});
  if (wrong) mine[id] = false;
  else if (id in mine) return mine[id];
  if (!rules) try { rules = JSON.parse(localStorage.getItem(SHOWN) || "{}") || {}; } catch { rules = {}; }
  const spot = `${d.key}|${d.hero?.cards}`.slice(0, 120);
  const [at, where] = Array.isArray(rules[id]) ? rules[id] : [];
  if (!wrong && at && where !== spot && Math.abs(now - at) < DAYS * DAY) return (mine[id] = true);
  rules[id] = [now, spot];
  for (const k of Object.keys(rules)) if (!(Math.abs(now - rules[k]?.[0]) < 2 * DAYS * DAY)) delete rules[k];
  try {
    localStorage.setItem(SHOWN, JSON.stringify(rules));
  } catch { /* remembered until the page is closed */ }
  return (mine[id] = false);
}
/** For tests. */
export const forget = () => ((recent = []), (rules = {}), undefined);
