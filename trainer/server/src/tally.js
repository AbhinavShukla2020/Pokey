// What one practice run or chat adds up to. The grades are those of GRADES in web/js/model.js: best and good count as right,
// an uncertain one counts neither way.
// A turn or river from the bot table whose flop was not stored counts neither way either (`hinted` in web/js/guessed-answers.js).
const hinted = (a) => a?.s > 1 && /^play\|/.test(a.k || "") && !a.x?.rg;
const SCORE = { best: 1, good: 1, inaccuracy: 0, mistake: 0, blunder: 0 };
export const isWrong = (a) => SCORE[a?.g] === 0 && !hinted(a);
const LATEST = 8.64e15;
const time = (...all) => all.find((t) => Number.isSafeInteger(t) && t >= 0 && t <= LATEST) ?? 0;

/** {n, graded, good, wrong, last}, or null for anything else. For a chat `n` is how many messages the person wrote. */
export function tallyOf(kind, doc) {
  if (doc?.gone === true) return null;
  if (kind === "sessions") {
    const hands = Array.isArray(doc.hands) ? doc.hands : [];
    if (!hands.length) return null;
    const graded = hands.filter((a) => a && Object.hasOwn(SCORE, a.g) && !hinted(a));
    const good = graded.filter((a) => SCORE[a.g]).length;
    return { n: hands.length, graded: graded.length, good, wrong: graded.length - good, last: time(hands.at(-1)?.t, doc.at) };
  }
  if (kind === "chats") {
    const turns = Array.isArray(doc.turns) ? doc.turns : [];
    return { n: turns.filter((t) => t?.role === "user").length, graded: 0, good: 0, wrong: 0, last: time(doc.at) };
  }
  return null;
}
