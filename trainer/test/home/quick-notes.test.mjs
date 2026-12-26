// Run: node --test trainer/test/home/quick-notes.test.mjs   Quick notes and the session log: what is kept, what is asked, and that practice never sees it.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
after(stop);

const store = await load("store.js");
const N = await load("notes.js");
const H = await load("hand.js");
const { parse, className, classOf } = await load("cards.js");
const { analyse, activity, flatten } = await load("leaks.js");
const { kept, keyOf } = await load("own-hands.js");
const HOUR = 36e5;
const clear = () => store.all("meta").forEach((d) => store.remove("meta", d.id));

test("two cards are a note, and nothing else is made up", () => {
  clear();
  const id = N.saveNote({ when: 5, cards: parse("AhKd"), seat: undefined, text: "" });
  const kept = store.get("meta", id);
  assert.deepEqual(Object.keys(kept).sort(), ["at", "cards", "kind", "when"]);
  assert.match(id, /^[A-Za-z0-9_-]{1,128}$/); // what the server takes
  assert.deepEqual(N.told(N.notes()[0]), []);
  assert.deepEqual(N.tableOf(N.notes()[0]).ask, ["n", "seat", "blinds", "stacks"]);
});
test("what the session knows is not asked, the stacks always are", () => {
  clear();
  const s = N.saveSession({ start: Date.now(), sb: 2, bb: 5, n: 6, in: 500 });
  assert.equal(N.current().id, s);
  const t = N.tableOf({ cards: [1, 2], seat: "CO", session: s });
  assert.deepEqual([t.n, t.sb, t.bb, t.ask], [6, 2, 5, ["stacks"]]);
  assert.deepEqual(N.tableOf({ cards: [1, 2], seat: "UTG1", session: s }).ask, ["seat", "stacks"], "a seat six players do not have");
  assert.deepEqual(N.tableOf({ cards: [1, 2], seat: "CO" }).ask, ["n", "blinds", "stacks"]);
  assert.deepEqual(N.tableOf({ cards: [1, 2], seat: "CO", session: "live-gone" }).ask, ["n", "blinds", "stacks"], "a deleted session");
});
test("a note in words", () => {
  assert.deepEqual(N.told({ seat: "CO", did: "3bet", players: 2, won: -85, text: "he had a set" }), ["You were in CO.", "You 3-bet before the flop.", "Two players saw the flop.", "You lost $85.", "\"he had a set\""]);
  assert.deepEqual(N.told({ did: "limp", players: 0, won: 0 }), ["Nobody raised before the flop.", "There was no flop.", "You broke even."]);
  assert.equal(N.brief({ seat: "SB", did: "call", players: 5 }), "SB, called a raise, 5 or more to the flop");
});
test("a hand that does not fit its note is pointed out, never changed", () => {
  const see = (o, note, won = null) => {
    const hand = H.blank({ n: 8, hero: 7, sb: 1, bb: 2, cards: parse("AhKd"), ...o });
    assert.equal(H.problem(hand), "");
    return N.differs(note, { acts: H.actions(hand), n: 8, flop: H.follow(hand).h.street > 0, over: H.follow(hand).over, won });
  };
  const raised = { acts: "f f f f f r5 f c x".split(" "), board: parse("Ks8c5h") };
  assert.equal(see(raised, { did: "raise", players: 2 }), "");
  assert.match(see(raised, { did: "3bet" }), /3-bet\. Here you do not/);
  assert.match(see(raised, { did: "limp" }), /somebody does/);
  assert.match(see(raised, { players: 3 }), /3 players saw the flop\. Here it is 2/);
  assert.equal(see({ acts: ["f", "f"] }, { did: "3bet", players: 4 }), "", "not before the player had a chance to tell it");
  const three = { acts: "f f f f r5 r16 f f c x".split(" "), board: parse("Ks8c5h") };
  assert.equal(see(three, { did: "3bet", players: 2 }), "");
  assert.match(see(three, { did: "call" }), /called a raise/);
  const limped = { acts: "f f c f c c c x x x x x".split(" ").slice(0, 9), board: parse("Ks8c5h") };
  assert.equal(see(limped, { did: "limp", players: 5 }), "");
  const folded = { acts: "f f f f f r5 f f".split(" ") };
  assert.equal(see(folded, { did: "raise", players: 0, won: 3 }, 3), "");
  assert.match(see(folded, { won: -40 }, 3), /says \u2212\$40, this hand comes to about \+\$3/);
});
test("cards without suits stay without suits, and what stands in for them is no flush and no card of the board", () => {
  clear();
  N.saveNote({ when: 9, hand: "AKs", did: "allin" });
  N.saveNote({ when: 8, hand: "nonsense" });
  assert.equal(N.notes().length, 1);
  const [x] = N.notes();
  assert.equal(x.cards, undefined);
  assert.deepEqual(N.told(x), ["You had AK suited.", "You were all in before the flop."]);
  assert.equal(N.cardsSay({ hand: "T9o" }), "109 offsuit");
  assert.equal(N.cardsSay({ hand: "77" }), "77");
  for (const name of ["AKs", "AKo", "77", "T9s", "32o"]) for (let i = 0; i < 300; i++) {
    const deck = Array.from({ length: 52 }, (_, c) => c);
    const board = Array.from({ length: [0, 3, 4, 5][i % 4] }, () => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
    // Boards that leave no such hand, three sevens beside "77", cannot come about.
    const free = (r) => [0, 1, 2, 3].filter((x) => !board.includes("23456789TJQKA".indexOf(r) * 4 + x));
    if (!free(name[0]).some((x) => free(name[1]).some((y) => (name[2] === "s" ? x === y : x !== y)))) continue;
    const c = H.standIn(name, board);
    if (name === "77" && board.filter((x) => x >> 2 === 5).length > 2) { assert.equal(c, null); continue; } // three on the board: nobody can hold two more
    assert.ok(c, `${name} on ${board}`);
    assert.equal(className(classOf(...c)), name);
    assert.equal(new Set([...c, ...board]).size, board.length + 2);
    if (name[2] === "s" && board.length === 3) assert.ok(board.filter((b) => (b & 3) === (c[0] & 3)).length <= 1);
  }
  assert.equal(H.standIn("KKo".slice(0, 2), parse("KsKhKd")), null);
});
test("a finished note is a hand of its session, with its own time, and leaves the list", () => {
  clear();
  const s = N.saveSession({ start: Date.now() - HOUR, sb: 1, bb: 2, n: 8, in: 200 });
  const id = N.saveNote({ when: 1000, cards: parse("AhKd"), session: s });
  const hand = H.blank({ n: 8, hero: 7, sb: 1, bb: 2, cards: parse("AhKd"), acts: "f f f f f r5 f f".split(" ") });
  const one = { ...H.toHistory(hand, { id: "one", when: 1000 }), session: s }; // as keepOwn() writes it
  store.put("meta", "hh-one", { kind: "hands", created: 1, hands: [one] });
  const key = keyOf(one);
  N.saveNote({ ...N.notes()[0], done: key });
  assert.equal(N.toFinish().length, 0);
  assert.equal(N.noteOf(key).id, id);
  const [x] = kept();
  assert.deepEqual([keyOf(x), x.when, x.session], [key, 1000, s]);
  assert.deepEqual(H.fromHistory(x).hand.acts, hand.acts, "the added field is ignored by whoever reads the hand");
  N.dropSession(s);
  assert.equal(kept().length, 1, "hands outlive their session");
});
test("a session that was never ended does not catch tonight's hands", () => {
  clear();
  N.saveSession({ start: Date.now() - 30 * HOUR, sb: 1, bb: 2, n: 8, in: 200 });
  assert.equal(N.current(), undefined);
  assert.ok(N.openSession());
  assert.equal(N.totals().n, 0);
});
test("totals: money and hours, luck in dollars, no rate by the hour", () => {
  clear();
  const at = Date.now() - 100 * HOUR;
  N.saveSession({ start: at, end: at + 4 * HOUR, sb: 1, bb: 2, n: 8, in: 200, out: 350 });
  N.saveSession({ start: at + 10 * HOUR, end: at + 16 * HOUR, sb: 1, bb: 2, n: 8, in: 400, out: 0 });
  N.saveSession({ start: Date.now(), sb: 1, bb: 2, n: 8, in: 200 });
  const t = N.totals();
  assert.deepEqual([t.n, t.hours, t.net], [2, 10, -250]);
  assert.equal(Math.round(t.swing), Math.round(9 * 2 * Math.sqrt(30 * 10)));
  const words = N.honestly(t);
  assert.match(words, /10 h of poker says almost nothing about how well you play/);
  assert.match(words, /\$300/);
  for (const h of [1, 20, 100, 299, 500, 3000]) assert.doesNotMatch(N.honestly({ n: 9, hours: h, net: 9999, swing: 2000 }), /an hour you|you (win|make)|per hour|well played/i);
  assert.match(N.honestly({ n: 90, hours: 500, net: 9999, swing: 2000 }), /do not read one out of this/);
  assert.equal(N.lasted(2.5), "2 h 30 min");
  assert.equal(N.lasted(0.999), "1 h");
});
test("nothing of it is practice: no session, no day played, no answer, no score", () => {
  clear();
  N.saveSession({ start: Date.now(), sb: 1, bb: 2, n: 8, in: 200 });
  for (let i = 0; i < 5; i++) N.saveNote({ when: Date.now(), cards: [i, i + 10], did: "raise", won: 20 });
  const s = store.all("sessions");
  assert.equal(s.length, 0);
  assert.equal(flatten(s).length, 0);
  assert.equal(analyse(s).hands, 0);
  assert.equal(activity(s, (t) => String(t)).today || 0, 0);
  // Every reader of `meta` goes by kind or by the beginning of the id; these are the ones in use.
  assert.ok(store.all("meta").every((d) => ["note", "live"].includes(d.kind) && /^(note|live)-/.test(d.id)));
});
