// Flops of 3-bet and 4-bet pots that are graded only where several solutions agree. data/agree.json has the verdicts, written by trainer/agree.mjs; rule and limits: bot/eval/THREEBET-AGREE.md, FOURBET-AGREE.md.
//
//   agreeIn()          resolves once the file is here, or is known not to be. An empty or missing file changes nothing anywhere
//   hasAgreed(id)      is there something in it about this stored flop ("btn-bb3-Kd8c5h")?
//   withAgreed(tree, id)   puts the verdicts on a stored flop (tree.js). From then on its flop is graded by them alone, and its turns and rivers not at all (`agreed` in model.js)
//
// The file: {about, voters, flops: {id: {sum, at: {"0.1": {fold: "0120..", call: "..", raise: ".."}}}}}. `at` goes by the decisions of the flop (places of the actions, as in its .bin file), then by the kind of
// play (kindOf), then one digit for every hand in the order of the .bin file: 1 right, 2 wrong, 0 no grade. A decision that is not there has no grades. Suits may be swapped: the order stays.
// `sum` is that of the numbers of the very solution it was made from. After the flop was solved again the verdicts say nothing about it, and it has no grades until they are made anew.
import { json } from "./files.js";

let book = {};
let run;
/** Takes the contents of such a file. Tests and agree.mjs hand theirs over here. */
let known = false;
export const useAgreed = (x) => void ((book = x?.flops || {}), (boards = null), (known = true));
export const agreeIn = () => (run ??= json(new URL("../data/agree.json", import.meta.url).href, "A list of verdicts").then(useAgreed, (e) => void (e.away ? (run = undefined) : (known = true)))); // without a connection it is asked for again
export const hasAgreed = (id) => Object.hasOwn(book, id);
const PERMS = ["cdhs", "cdsh", "chds", "chsd", "csdh", "cshd", "dchs", "dcsh", "dhcs", "dhsc", "dsch", "dshc", "hcds", "hcsd", "hdcs", "hdsc", "hscd", "hsdc", "scdh", "schd", "sdch", "sdhc", "shcd", "shdc"];
/** A flop by its cards alone, the same in all suits and orders. */
const plain = (board) => ((l) => PERMS.map((p) => l.map((c) => c[0] + p["cdhs".indexOf(c[1])]).sort().join("")).sort()[0])(board.match(/../g) || []);
let boards = null;
/** The same for a pot by its name and any flop, in whatever suits it was dealt. Until the file is here nobody can say, and then it is taken to be one: an old answer does not vanish for a moment. */
export function agreedOn(match, board) {
  if (!known) return void agreeIn(), true;
  boards ??= new Set(Object.keys(book).map((id) => ((i) => `${id.slice(0, i)}|${plain(id.slice(i + 1))}`)(id.lastIndexOf("-"))));
  return boards.has(`${match}|${plain(board)}`);
}
/** FNV-1a over the numbers of a flop file, behind its head. */
export function sumOf(buf, base) {
  let x = 0x811c9dc5;
  for (const b of new Uint8Array(buf, base)) x = Math.imul(x ^ b, 0x01000193);
  return x >>> 0;
}
export function withAgreed(tree, id) {
  if (!hasAgreed(id)) return tree;
  const { sum, at } = book[id];
  return Object.assign(tree, { agreed: true, votes: sum === sumOf(tree.buf, tree.base) ? at : {} });
}
const SAYS = [0, 1, -1];
/** A verdict as its digit in a file. */
export const codeOf = (v) => String(SAYS.indexOf(v ?? 0));
/** The verdicts of hand number i of a decision: {check: 1, raise: -1}. */
export const votesOf = (kinds, i) => Object.fromEntries(Object.entries(kinds).map(([k, l]) => [k, SAYS[l[i]] || 0]));
