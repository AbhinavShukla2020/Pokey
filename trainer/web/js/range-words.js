// What a painted range got wrong, in plain words: the reason first, hardly a number. No page, no Claude.
//
//   explain(l, r, foe) -> [{title, why, ...}]   for a range judged by judge() in range-score.js
//
// The reason is not guessed from the kind of hand. Some of the very hands that went wrong are put to because() (because.js), which reads the reason out of
// the solution, and the one given is what holds for most of them. Where they have no reason in common the words say so.
import { CLASS } from "./cards.js";
import { kindOf, mainOf } from "./model.js";
import { because, meet } from "./because.js";
import { findings, manyOf, withHand } from "./range-score.js";

const DID = { fold: "fold", check: "check", call: "call with", raise: "raise" };
const WANT = { fold: "fold them", check: "check them", call: "just call with them", raise: "raise them", on: "play on with them" };
const verb = (kind, bet) => (kind === "raise" && bet ? "bet" : DID[kind]);
const want = (kind, bet) => (kind === "raise" && bet ? "bet them" : WANT[kind]);

/**
 * What because() found, said of many hands: by what the solver does, then by the code of the reason. `o` is the other player. Each stands for the same
 * limits as the sentence in because.js that has this code, and test/range/words.test.mjs works them out again.
 */
export const WHY = {
  check: {
    neither: () => "They want a cheap showdown. Worse hands fold to a bet and better ones stay, so all a bet does is lose more when you are behind.",
    folds: (o) => `As bluffs they do not work here: ${o} does not fold often enough.`,
    foldsOnly: () => "Hardly anything worse calls, so the bet lives on folds, and there are not enough of them.",
    chase: () => "You beat plenty of hands, and a bet chases those away. Check and keep them in.",
    trap: (o) => `Check, and ${o} bets worse hands for you. Your bet takes that chance away.`,
    worth: () => "They are worth more than the pot in the middle. A fold is the last thing you want.",
    free: () => "A check sees the next card for free. A bet gives that up and does not get enough folds in return.",
    raised: (o) => `${o} raises too often, with hands you are in trouble against. A check keeps the pot small.`,
    raisedOften: (o) => `${o} raises too often, with hands you are in trouble against. A check keeps the pot small.`,
    noEdge: () => "They are ahead of what calls right now, but not by the end. A bet builds a pot you lose more often than you win.",
    wait: () => "There is no hurry. The hands that would fold seldom catch up, so let them stay.",
  },
  raise: {
    value: () => "Worse hands pay. If you do not put the money in, you leave it on the table.",
    thin: () => "A few more worse hands than better ones stay in. That is enough to put money in, and you let it go.",
    raise: () => "Worse hands still call a raise. If you do not raise, you leave that money on the table.",
    bluff: (o, w) => `A ${w} makes ${o} fold better hands. That is worth more than anything these hands win without it.`,
    semi: (o, w) => `A ${w} can win right away, because better hands fold. When it is called, you can still improve.`,
    twoWays: (o, w) => `A ${w} can win right away, because better hands fold. When it is called, you still win a fair share.`,
    deny: () => "The hands that fold could still have beaten you. Make them leave.",
    take: () => "You are ahead now, and the hands that fold could still have caught up. End it while you are ahead.",
    wanted: () => "You do not mind a call: with the betting still to come it is worth more to you than the fold.",
    favourite: () => "Even when you are called you win more often than not by the end. Build the pot.",
  },
  on: {
    pays: () => "They win more often than the price asks. Folding them hands over the pot.",
    implied: () => "The price is a little short, but what you win later when they get there makes up for it.",
  },
  fold: {
    price: () => "They do not win often enough for this price. Paying to find out is the mistake.",
    later: () => "The price only looks good. More bets are coming, and these hands do not survive them.",
    raiseCosts: () => "A call would have been close. It is the raise that burns money.",
  },
  call: {
    callOnly: () => "A raise folds out the worse hands and keeps the better ones in. Just call.",
    keep: () => "A raise chases away most of the hands you beat. Call and keep them in.",
    worth: () => "They are worth more than the pot in the middle. A raise that gets a fold wins you less.",
    folds: (o) => `A raise needs folds that ${o} does not give you. The price is good, so just call.`,
    bluffRaise: () => "They are good enough to call. A raise turns them into a bluff for no reason.",
    raiseNoEdge: () => "They are ahead for now, but not by the end against what stays in after a raise. Keep the pot small and call.",
    waitCall: () => "There is no hurry to raise. The hands that would fold seldom catch up, so let them stay.",
  },
};
const NONE = "No single reason stands out. Played the other way they simply earn more.";
/** How many hands are looked at, all of different ranks. */
const LOOK = 6;

/** The hands that cost most, one for each pair of ranks, so that a reason does not rest on four suits of one hand. */
function examples(f) {
  const seen = new Set();
  return f.hands.filter((x) => !seen.has(CLASS[x.c]) && seen.add(CLASS[x.c])).slice(0, LOOK);
}
/** [{x, d, code}]: what because() says about each. */
export async function codesOf(l, f) {
  return Promise.all(examples(f).map(async (x) => {
    const d = withHand(l.d, x.c);
    const i = x.at ? x.at[x.i] : x.i; // without sizes: the size that is worth most to this hand
    await meet(d);
    const m = d.meet;
    if (f.to === "on") return { x, d, main: "on", code: !m?.need ? "none" : m.equity > m.need ? "pays" : m.kept > m.need ? "implied" : "none" };
    return { x, d, code: because(d, i)?.code || "none", main: kindOf(d.acts[mainOf(d)]) };
  }));
}

const SIZE = {
  bigger: { value: "Worse hands also pay the bigger one. With the small size you win less from them.", other: "The small size does too little here." },
  smaller: { value: "The bigger one mostly gets called by hands that beat you. The smaller one keeps worse hands in.", other: "The big size risks more than it gains." },
};
function sizeWhy(f, looked) {
  const says = looked.map(({ x, d }) => {
    const [good, did] = [d.meet?.bets[x.ev.indexOf(Math.max(...x.ev))], d.meet?.bets[x.i]];
    return good?.aim === "value" && did && (f.size === "bigger" ? good.beats > 0.5 : did.beats < good.beats - 0.03 && did.beats < 0.5) ? "value" : "other";
  });
  return SIZE[f.size][says.filter((s) => s === "value").length > says.length / 2 ? "value" : "other"];
}

const wordOf = (l) => (l.acts.some((a) => a.t === "b") ? "bet" : "raise");
/** {f, why, code, x: the hand to show, d: its decision}. */
async function reasonFor(l, f, foe) {
  const looked = await codesOf(l, f);
  const word = wordOf(l);
  if (f.size) return { f, why: `The ${word} is right, the size is not. ${sizeWhy(f, looked)}`, x: looked[0].x, d: looked[0].d, code: "size" };
  const by = new Map();
  for (const y of looked) if (y.main === f.to && WHY[f.to][y.code]) by.set(y.code, [...(by.get(y.code) || []), y]);
  const [code, same] = [...by].sort((a, b) => b[1].length - a[1].length)[0] || [];
  const holds = !!code && same.length * 2 > looked.length;
  const y = holds ? same[0] : looked[0];
  return { f, why: holds ? WHY[f.to][code](foe, word) : NONE, x: y.x, d: y.d, code: holds ? code : "none" };
}
const listed = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and also ${l.at(-1)}`);
/** The two or three biggest misunderstandings: [{title, why, code, x, d, part, kinds, from, to}]. The same mistake for the same reason with several kinds of hands is one of them. */
export async function explain(l, r, foe, most = 3) {
  const all = await Promise.all(findings(l, r, 6).map((f) => reasonFor(l, f, foe)));
  const out = [];
  for (const y of all) {
    const same = out.find((z) => z.code === y.code && z.f.from === y.f.from && z.f.to === y.f.to && z.f.size === y.f.size);
    if (same) same.with.push(y.f);
    else out.push({ ...y, with: [y.f] });
  }
  const bets = wordOf(l) === "bet";
  return out.map(({ f, with: fs, ...y }) => {
    const names = listed(fs.map((z) => manyOf(z.kind)));
    const always = fs.every((z) => z.always);
    const title = fs.every((z) => z.half) ? `You mixed your ${names}. The solver would ${want(f.to, bets).replace(/ (them|with them)$/, (t) => ` all of${t.replace(" with", "")}`)}.` : f.size ? `You ${wordOf(l)} too ${f.size === "bigger" ? "small" : "big"} with ${names}.`
      : always ? `You ${verb(f.from, bets)} your ${names}. The solver would ${want(f.to, bets)}.` : `You ${verb(f.from, bets)} too many ${names}.`;
    return { ...y, title, from: f.from, to: f.to, size: f.size, kinds: fs.map((z) => z.kind), part: fs.reduce((t, z) => t + z.part, 0), hands: fs.flatMap((z) => z.hands) };
  }).sort((a, b) => b.part - a.part).slice(0, most);
}
