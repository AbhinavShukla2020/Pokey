// Which rule to give when several fit a hand equally well: the one the player has not read for longest. Rules are only ever
// weighed against others that are as true and as close to the hand, so variety never costs relevance.
//   told(d, code, [[id, text], ...], rest) -> [id, text], the same one however often the same decision is explained.
//   rest: say nothing rather than repeat one of the last so many rules, for places where the rule is only an addition
const KEY = "pokey-told";
const KEEP = 60;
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
/** For tests. */
export const forget = () => ((recent = []), undefined);
