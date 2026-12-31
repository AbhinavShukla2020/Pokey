// One line of the live lessons (lesson-show.js), by itself: Home's first hand needs it too, and must not fetch all the pictures of the lessons with it.
import { preflop } from "./engine.js";

const token = (a) => (a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t);
/** "f f R f R" to a real line: each R is the size the solver itself would use there, L its larger one, near what live tables open to. */
export async function lineOf(pattern, opt = {}) {
  const line = [];
  for (const t of pattern.split(" ").filter(Boolean)) {
    if (t !== "R" && t !== "L") {
      line.push(t);
      continue;
    }
    const pf = await preflop([...line], { ...opt, ...(t === "L" && { big: true }) });
    const a = !pf.over && (pf.acts.find((x) => x.t === "r" && !x.allin) || pf.acts.find((x) => x.t === "r"));
    if (!a) throw new Error("The solver has no raise here.");
    line.push(token(a));
  }
  return line;
}
