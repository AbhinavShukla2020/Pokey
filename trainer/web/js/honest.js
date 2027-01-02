// How the tutor judges: bluntly about the play, never about the person, and never surer than the solver is.
//
//   HONEST          the rules every talk with Claude begins with (RULES in tutor-facts.js)
//   BLUNT           the same in short, for a request that goes without RULES
//   ruling({...})   a whole hand: how many decisions were wrong and what they cost, whoever won the pot
//   verdict(d, i)   "Folding is a big mistake here.": the first sentence under a wrong answer, "" where there is nothing to call wrong.
//                   An open that was measured to be close (close-opens.js) is called close there, and no mistake
import { againstChart, closeness, openOf } from "./close-opens.js";
import { openRaise } from "./bb-exact.js";
import { byPrice, closeSize, counts, grade, kindOf, labelOf, mainOf } from "./model.js";

export const HONEST = `Being honest, brutally so:
- Verdict first. When the player made or proposes a play, the first sentence says whether it is right, wrong or too close to call. Call a mistake a mistake, say in plain words what it costs, a little or a lot, as far as the facts show it, and then why. No warm-up and no cushion: never "good try", "nice idea", "an easy one to miss" or "but overall you did well".
- There is no verdict to give where the facts say that this kind of decision has no grade. Say that plainly in the first sentence, in place of the verdict: no "probably right", no "close", no cost. What the solution plays is then what it plays, not proof.
- Praise only what the facts show to be right, in half a sentence. When the play is right and the reason for it is wrong, say both.
- Judge each reason the player gives with one of four verdicts, the same the app uses: "Right." (true, and what decides this hand), "True, but not what matters.", "Wrong." or "Can't tell." (the facts do not settle it). Never let a true remark that changes nothing pass for a good reason.
- When they push back, weigh the argument and nothing else. Repeating it, being sure of it or having played for years is no argument, so the verdict stays, in new words. A better argument or a fact you did not have changes it: then say that you were wrong and which point changed it.
- A result proves nothing. A bad play that won is still bad and a good one that lost is still good: say so whenever they argue from who won.
- On a run or on all their results, start with the biggest problem, by what it costs. Do not dress up a small sample or a flat result: a few hands prove nothing either way, and no change is no progress.
- Be as honest about what you do not know. Where the facts call the answer uncertain, an estimate or too close, "Can't tell." is the verdict, and flops with three or more players are estimates at best. Being blunt never makes an unsure answer sound sure.
- Blunt about the play, never about the person: no insults, no sarcasm, no scolding, no guesses at what they were thinking.`;

export const BLUNT = "Be blunt about the play and never about the person: name the problem first, without praise or a cushion, and claim no more than the lines above show. What has no grade is neither right nor wrong, and costs nothing that anybody knows.";

const ING = { fold: "Folding", check: "Checking", call: "Calling", raise: "Raising" };
/** The verdict and what follows it, without naming the play twice in a row. */
export const under = (said, more) => (said && more ? `${said} ${more.replace(/^The solver does prefer \w+ here, but we cannot point to one clear reason\./, /, though/.test(said) ? "For that we cannot point to one clear reason." : "$&").replace(/^(?:Folding|Checking|Just calling) (throws|is too careful|gives|misses|passes)/, "It $1")}` : said || more || "");
const DOES = { fold: "folds", check: "checks", call: "calls" };
/** Another size would be fine and yet something else is the main play: both in one thought, so that what follows does not seem to take it back. */
function sizeSay(d, i, top) {
  const [mine, best] = [kindOf(d.acts[i]), kindOf(d.acts[top])];
  const noun = d.acts[i].t === "b" ? "bet" : "raise";
  const often = (k) => d.freq.reduce((n, f, j) => n + (kindOf(d.acts[j]) === k ? f : 0), 0);
  const but = often(best) > often(mine) ? `the solver ${DOES[best]} more often` : d.ev && d.ev[top] >= Math.max(...d.ev) ? `${ING[best].toLowerCase()} earns a little more` : `the solver ${DOES[best]} too`;
  const others = d.acts.map((a, j) => [j, grade(d, j)]).filter(([j]) => j !== i && kindOf(d.acts[j]) === mine);
  const which = (l) => { const side = new Set(l.map(([j]) => (d.acts[j].to > d.acts[i].to ? "bigger" : "smaller"))); return side.size > 1 ? "Another size" : `A ${[...side][0]} ${noun}`; };
  const fine = others.filter(([, g]) => counts(g) && g.score === 100);
  const open = others.filter(([, g]) => !counts(g)); // not proven worse, and not proven fine
  if (!fine.length && open.length) return `This size is a mistake here. ${which(open)} would be close, but not this one.`;
  // With several players: each size is graded a mistake by itself, one of them by a hair. Then betting is what is wrong, and no size.
  if (d.multi && !fine.length && others.length && often(mine) < 0.1) return `${noun === "bet" ? "Betting" : "Raising"} is a mistake here.`;
  if (!fine.length) return often(mine) >= 0.1 ? `This size is a mistake here. The solver does ${noun} this hand now and then, though ${but}.` : "This size is a mistake here.";
  return `This size is a mistake here. ${which(fine)} is fine, though ${but}.`;
}
/** `simple`: sizes are graded as one, as the practice screen can be set to. A wrong size is no wrong play: the words for that are elsewhere. */
export function verdict(d, i, { simple } = {}) {
  if (d.proxy || !d.acts?.[i]) return "";
  const top = d.multi ? d.ev.indexOf(Math.max(...d.ev)) : mainOf(d);
  const [k, best] = [kindOf(d.acts[i]), kindOf(d.acts[top])];
  const near = closeness(d, i);
  if (near?.say && grade(d, i, { simple }).tied) return near.say;
  const [g, whole] = [grade(d, i, { simple }), grade(d, i, { simple: true })];
  // Another size is fine, this one is not. After the flop, where a bet is the best play, plain.js has its own words for that.
  if ((k !== best || !d.street) && k === "raise" && counts(g) && g.score < 100 && whole.score === 100 && (counts(whole) || (d.street && k !== best))) return k === best ? `This size is a mistake here, but ${d.acts[i].t === "b" ? "betting" : "raising"} itself is not.` : sizeSay(d, i, top);
  if (k === best || [g, whole].some((x) => !counts(x) || x.score === 100)) return "";
  const act = d.acts[i].t === "b" ? "Betting" : ING[k];
  // Without a value nobody knows what it costs, only how often the solver does it. Where even that is graded mildly, the chart is not sure enough.
  const often = d.freq.reduce((n, f, j) => n + (kindOf(d.acts[j]) === k ? f : 0), 0);
  // The solver may call too much against a 3-bet from a blind: that a call is wrong there is certain all the same, the rest is not.
  const plenty = d.street > 0 && k === "fold" && d.meet?.equity > d.meet?.need + 0.4; // a fold that throws away this much is wrong whoever calls too often
  const loose = d.wide && !(k === "call" && best === "fold") && !plenty && !byPrice(d); // what the price settles holds for far other hands too
  if (g.slip) return `${never(often) && best === "fold" ? "The chart always folds this hand here. " : ""}${act} is only a small slip here: by our own count it costs about ${g.loss.toFixed(2)} bb each time.`;
  if (g.loss === null) return loose ? `${act} is probably a mistake here.` : g.grade !== "inaccuracy" ? `${act} is a mistake here.` : often >= 0.15 ? `${act} is probably a small mistake here.` : often >= 0.04 ? `${act} is wrong here most of the time.` : `${act} is probably a mistake here.`;
  const size = g.grade === "inaccuracy" && never(often) && !openOf(d) ? "mistake" : g.grade;
  // Flops with three and more players are solved roughly.
  return `${act} is ${d.multi && d.street === 1 ? "very likely " : loose ? "probably " : ""}a ${{ inaccuracy: "small mistake", mistake: "mistake", blunder: "big mistake" }[size]} here.`;
}

/** The heading over an answer. Close is only said where that was measured: else the words below it would say "Not sure". Never "close call": that is an action here. */
export const headingOf = (d, i, g) => (g.tied === "rough" && openRaise(d, i) ? `${labelOf(g)} about a ${openRaise(d, i)}` : closeSize(d, i, g) ? "Good, the size is close" : !g.close ? labelOf(g) : g.also ? "Good, the chart does both" : closeness(d, i)?.rough ? "Good, the chart does both" : "Good, it is close");

/**
 * Is the price of this play only roughly known? One the solution never takes moves by 1 to 2% of the pot between equally exact solutions:
 * then the cost is said with "about", and nothing is made of a small mistake against an ordinary one. Dear ones stay dear. No grade changes.
 */
export const never = (freq) => freq < 0.001;

/** How the hand was played, before who won it. `lost` in bb, over the decisions whose cost is known; `near`: how many more were too close to call. */
export function ruling({ bad, near = 0, judged, lost, won, gone, cost = (x) => `${x.toFixed(2)} bb` }) {
  if (!judged) return "None of your decisions can be graded, so there is no verdict on this hand." + againstChart(near);
  const open = againstChart(near);
  const luck = bad && won ? " Winning the pot does not change that." : !bad && gone ? " Losing the pot does not change that." : "";
  if (!bad) return `No mistakes in ${judged === 1 ? "the one graded decision" : `${judged} graded decisions`}.${open}${luck}`;
  return `${bad} of ${judged} graded decision${judged === 1 ? "" : "s"} ${bad === 1 ? "was" : "were"} wrong${lost >= 0.005 ? `, and you gave up about ${cost(lost)} where the cost is known` : ""}.${open}${luck}`;
}
