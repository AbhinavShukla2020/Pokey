// Is the size of a bet right? The play (bet or check) and the size are two questions, and each has its own answer. Pure, no page.
//
//   sizeMark(d, i)     -> {mark: "wrong" | "fine" | "unsure", best: index of the best size or null, loss: bb behind it or null}
//   sizesOf(d, i)      -> the indices of all sizes of the play i, smallest first; fewer than two: there is no question of size
//   tooWhat(d, i, m)   -> "big" | "small" | "" for a mark "wrong"
//   gradeAnswer(d, i, {simple}) -> what grade() says, with play and size apart: `size` is the mark where there was a question of size and the play was right.
//                         A right play of a wrong size gets half of the points for the play and the other half by what the size costs
//   sizeKept(d, i, g)  -> what is kept with a stored answer: {sz: "w" | "f" | "u", sb: index of the best size, sl: bb behind it, pg: grade of the play}
//   scoreOf(a)         -> the points of a stored answer by the same rule, old ones too, or null where it counts for nothing
//
// Turns and rivers: read out of grade(), which has marked sizes there all along, so nothing is called wrong here that was not wrong before.
// Flops: always "unsure", and no best size is named (SIZES_SAY in model.js).
import { GRADES, counts, grade, isAggro, margin, readAct } from "./model.js";

const NONE = Object.freeze({ mark: "unsure", best: null, loss: null });
export const sizesOf = (d, i) => (d.acts?.[i] && isAggro(d.acts[i]) ? d.acts.map((_, j) => j).filter((j) => d.acts[j].t === d.acts[i].t).sort((a, b) => d.acts[a].to - d.acts[b].to) : []);
const right = (g) => counts(g) && g.score === 100;

export function sizeMark(d, i) {
  const all = sizesOf(d, i);
  if (all.length < 2 || !(d.street > 1) || !d.ev || d.multi || d.limits || d.marks || d.proxy || !right(grade(d, i, { simple: true }))) return NONE;
  const g = grade(d, i);
  if (!counts(g)) return NONE;
  const good = all.filter((j) => right(grade(d, j)));
  if (!good.length) return NONE;
  const best = good.reduce((x, y) => (d.freq[y] > d.freq[x] ? y : x));
  if (g.score === 100) return { mark: "fine", best, loss: Math.max(0, d.ev[best] - d.ev[i]) };
  const loss = Math.max(...all.map((j) => d.ev[j])) - d.ev[i];
  return loss > 0 && d.ev[best] > d.ev[i] ? { mark: "wrong", best, loss } : NONE;
}
export const tooWhat = (d, i, m) => (m?.mark !== "wrong" ? "" : d.acts[i].to > d.acts[m.best].to ? "big" : "small");

/* ---------- what it counts for ---------- */

const half = (score) => Math.round(50 + score / 2);
/** The size by its cost, on the lines of grade(). */
const costly = (d, loss) => ((x, m) => (x < Math.max(0.025, 2 * m) ? "inaccuracy" : x < Math.max(0.08, 3 * m) ? "mistake" : "blunder"))(loss / Math.max(1, d.pot), margin(d));

export function gradeAnswer(d, i, { simple = false } = {}) {
  const g = grade(d, i, { simple });
  if (simple || !d.street || sizesOf(d, i).length < 2) return g;
  const play = grade(d, i, { simple: true });
  if (!right(play)) return g;
  const size = sizeMark(d, i);
  if (size.mark === "fine") return { ...g, size };
  // Which size is best cannot be told: then the answer is as good as the play.
  if (size.mark === "unsure") return { ...play, size };
  const key = counts(g) && g.score < 100 ? g.grade : costly(d, size.loss);
  return { grade: key, loss: size.loss, share: size.loss / Math.max(1, d.pot), score: half(GRADES[key].score), size };
}
export const wrongSize = (g) => g?.size?.mark === "wrong";

export const sizeKept = (d, i, g) => (!g?.size ? {} : { sz: g.size.mark[0], ...(g.size.mark !== "unsure" && { sb: g.size.best, sl: Math.round(g.size.loss * 1000) / 1000 }), ...(g.size.mark === "unsure" && { pg: g.grade }) });

/** A stored answer from the time before sizes were kept, as far as it can be judged again: a turn or river of two players from Practice, answered with a size. */
const spot = (a) => {
  if (!(a.s > 1) || a.sm || a.sz || a.hint || a.d === "play" || a.np > 2 || /^(mw|play)\|/.test(a.k || "") || a.off === undefined || !Array.isArray(a.e) || a.e.length !== a.acts?.length || !Array.isArray(a.f)) return null;
  const all = a.f.reduce((x, y) => x + y, 0) || 1;
  return { street: a.s, board: a.b || [], pot: a.pot, toCall: a.tc || 0, acts: a.acts.map(readAct), freq: a.f.map((x) => x / all), ev: a.e, hero: { cards: a.c || [], seat: 0 }, view: { exploit: a.off } };
};
const again = (a) => { const d = spot(a); return d && sizesOf(d, a.a).length > 1 ? gradeAnswer(d, a.a) : null; };
/** The size mark of a stored answer: {mark, best, loss}, or null where there was no question of size. */
export const markOfStored = (a) => (a.sz ? { mark: { w: "wrong", f: "fine", u: "unsure" }[a.sz], best: a.sb ?? null, loss: a.sl ?? null } : again(a)?.size || null);
export function scoreOf(a) {
  const own = GRADES[a.g];
  if (!own) return null;
  const m = markOfStored(a);
  if (m?.mark === "unsure") return a.pg || !counts(a.g) ? 100 : own.score;
  if (!counts(a.g)) return null;
  if (m?.mark !== "wrong") return own.score;
  // `g` is the grade of the whole answer on turns and rivers. Where it is the play's alone (flops), the size is judged by its own cost.
  return own.score < 100 ? half(own.score) : a.sz ? half(GRADES[costly({ pot: a.pot, street: a.s, view: {} }, m.loss)].score) : own.score;
}
