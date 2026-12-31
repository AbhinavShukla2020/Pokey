// What one practice run or chat adds up to. Answers are read by the app's own rules, from its own files (the web folder lies beside this one, in the image too):
// what no longer has a grade counts neither way (guessed-answers.js), and a right bet of a wrong size is not right (size-mark.js). What is stored stays as it is.
import { GRADES, counts } from "../../web/js/model.js";
import { noLonger } from "../../web/js/guessed-answers.js";
import { gradeStored } from "../../web/js/size-mark.js";

/** The points of a stored answer, or null where it counts neither way. */
function points(a) {
  if (!a || typeof a !== "object" || !Object.hasOwn(GRADES, a.g)) return null;
  try {
    if (noLonger(a)) return null;
    const own = gradeStored(a);
    if (own) return Object.hasOwn(GRADES, own.grade) && counts(own.grade) ? own.score : null;
  } catch {
    // A browser sends what it likes. What the rules cannot read goes by its grade alone, and never stops a save.
  }
  return counts(a.g) ? GRADES[a.g].score : null;
}
export const isWrong = (a) => ((p) => p !== null && p < 100)(points(a));
const LATEST = 8.64e15;
const time = (...all) => all.find((t) => Number.isSafeInteger(t) && t >= 0 && t <= LATEST) ?? 0;

/** {n, graded, good, wrong, last}, or null for anything else. For a chat `n` is how many messages the person wrote. */
export function tallyOf(kind, doc) {
  if (doc?.gone === true) return null;
  if (kind === "sessions") {
    const hands = Array.isArray(doc.hands) ? doc.hands : [];
    if (!hands.length) return null;
    const graded = hands.map(points).filter((p) => p !== null);
    const good = graded.filter((p) => p === 100).length;
    return { n: hands.length, graded: graded.length, good, wrong: graded.length - good, last: time(hands.at(-1)?.t, doc.at) };
  }
  if (kind === "chats") {
    const turns = Array.isArray(doc.turns) ? doc.turns : [];
    return { n: turns.filter((t) => t?.role === "user").length, graded: 0, good: 0, wrong: 0, last: time(doc.at) };
  }
  return null;
}
