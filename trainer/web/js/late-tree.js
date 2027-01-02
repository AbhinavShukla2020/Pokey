// Turns and rivers that were solved from other charts than our flops (`charts`, late-ready.js) live in a tree of their own, never in the one our flop is played in:
//   apart(tree, charts)             -> that tree: our flop as the way there, its own turns and rivers. The same one every time; without `charts` the tree itself
//   bring(entry, tree, steps, opt)  puts the stored street of a decision into its tree, so that it is not solved here. opt: {charts, sure: it was graded with a stored street, so without one that is said}
// An entry with `lateCharts` (drills.js) is dealt, played on and looked at again in that tree: nobody who comes from the flop gets there.
import { lineKey } from "./flop-pool.js";
import { give, leadTo, readyList, readyLost, readyStreets } from "./late-ready.js";
import { libraryIndex } from "./tree.js";
import { parse } from "./cards.js";

const NO_STREET = "The stored turns and rivers could not be loaded, and this hand was graded with one of them. Check your connection.";
const STREET_GONE = "This hand was graded with a stored turn or river that the app no longer has, so it cannot be opened again.";

const others = new WeakMap(); // tree of a flop -> {charts: tree}
export function ownTree(tree, charts) {
  if (!charts || tree.lateCharts === charts) return tree;
  if (!others.has(tree)) others.set(tree, new Map());
  const l = others.get(tree);
  if (!l.has(charts)) l.set(charts, Object.assign(Object.create(Object.getPrototypeOf(tree)), tree, { cache: new Map(), busy: new Map(), given: undefined, beside: undefined, lateCharts: charts }));
  return l.get(charts);
}
export async function bring(entry, tree, steps, { charts = tree.lateCharts, sure = false } = {}) {
  const at = steps.flatMap((s, i) => (typeof s === "string" ? [steps.slice(0, i + 1).join(".")] : []));
  if (!at.length || at.every((k) => tree.given?.has(k))) return;
  const lost = () => Object.assign(new Error(NO_STREET), { lost: true });
  const l = await readyList();
  const here = at.some((k) => tree.given?.has(k)); // the turn is here already: a river behind it follows from it
  if (readyLost()) { if (here) return; throw lost(); }
  const line = lineKey(entry);
  const lines = new Map((await libraryIndex()).map((e) => [e.id, lineKey(e)]));
  const found = leadTo(l.filter((x) => lines.get(x.f) === line), parse(entry.board), steps);
  const best = found.find((y) => y.x.charts === charts);
  if (!best || (!sure && !best.own)) {
    if (here) return;
    if (sure || found.some((y) => y.own)) throw new Error(STREET_GONE); // also where other charts have taken its place since
    return;
  }
  give(tree, await readyStreets(best.x).catch((e) => Promise.reject(e.missing ? lost() : e)), best.p);
}
