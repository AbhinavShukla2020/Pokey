// Which sentences of the lessons are general advice that no solution stands behind, so that the page can say so.
// ADVICE is written by test/learn/sentences.mjs from the ledger of sentences; claims.test.mjs fails when it is out of date.
/** A text as sentences. */
export const cut = (t) => t.split(/(?<=[.?!])["”]?\s+(?=["A-Z0-9*])/).map((x) => x.trim()).filter(Boolean);
export const ADVICE = {
  "position": {"steps":{"0":[2],"3":[0],"4":[7]},"asks":[]},
  "ranges": {"steps":{"3":[4]},"asks":[]},
  "equity": {"steps":{"1":[1],"2":[3,4],"3":[1]},"asks":[]},
  "odds": {"steps":{"4":[7,8],"5":[1]},"asks":[]},
  "advantage": {"steps":{"0":[0,1],"3":[6]},"asks":[]},
  "cbet": {"steps":{"5":[4,6],"6":[0]},"asks":[]},
  "sizing": {"steps":{"5":[3,4]},"asks":[]},
  "facing": {"steps":{"4":[5],"6":[0,1,2]},"asks":[3]},
  "checkraise": {"steps":{"1":[2,3],"4":[0,1]},"asks":[]},
  "turn": {"steps":{"2":[0,1],"7":[0,1,2,3,4]},"asks":[]},
  "turndefence": {"steps":{"2":[3],"3":[0]},"asks":[]},
  "quiet": {"steps":{"3":[0,1,2],"4":[0]},"asks":[]},
  "checkedflop": {"steps":{"2":[2]},"asks":[]},
  "thinvalue": {"steps":{"3":[0,1],"4":[1,2,3]},"asks":[]},
  "betterbluff": {"steps":{"1":[2]},"asks":[]},
  "river": {"steps":{"1":[2,3],"2":[0,1,5],"4":[1],"5":[2]},"asks":[0,1,3]},
  "rivercall": {"steps":{"3":[0]},"asks":[]},
  "threebet": {"steps":{"1":[5],"2":[1],"4":[1,2]},"asks":[]},
  "stacks": {"steps":{"4":[3,4]},"asks":[]},
  "threebetpots": {"steps":{"1":[1,2],"4":[3],"5":[0,1,2]},"asks":[]},
  "limped": {"steps":{"1":[0],"3":[2,3,4],"4":[0,1],"5":[2]},"asks":[2]},
  "multi-order": {"steps":{"1":[0]},"asks":[]},
  "multi-defend": {"steps":{"2":[0,1]},"asks":[]},
  "adjust": {"steps":{"0":[2],"1":[1,2,3],"2":[0,1,2],"3":[0,1,2,3],"5":[0,1,2,3],"6":[0,1,2]},"asks":[0,1,2,3]},
};
/** Numbers of the sentences in this step that are advice, and whether that is all of them. */
export function adviceIn(id, step, words) {
  const l = ADVICE[id]?.steps[step] || [];
  return { list: l, all: l.length > 0 && l.length === words.flatMap(cut).length };
}
export const adviceAsk = (id, i) => !!ADVICE[id]?.asks.includes(i);
