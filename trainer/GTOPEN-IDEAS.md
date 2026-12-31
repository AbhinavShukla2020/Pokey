# What GTOpen does that we do not, and what is worth having

GTOpen v1.132.2 (0ab9a974, Apache-2.0), read and used on December 30, 2026. Ideas only: no code, text or numbers of it are in here or in the app.
Compared with `next2` at cd644564 by looking at our code. For whom: a low-stakes player who wants the basics, reasons before numbers, practice that is hard and reliable.

**Used in the browser:** one river and one small turn solved (under a second each), equity curve, compare, the reasons view, a report over all river cards, one decision locked and solved again; the Preflop Lab with two players at 25 bb; My Hands with three made-up hands; practice on the turn with close hands (one hand); one round of reading a player.
**Only read about:** flop reports, sizes on the river of an own hand, leaks, trend and charts of many hands, practice of own leaks, whole hands from a flop, three and four players, tournaments. What is said of those rests on its documents and code.

## The ten, by what they teach this player

| # | What it does | Who has it here |
|---|---|---|
| 1 | Splits what a bet earns more than a check into its reasons, exactly | why-exact |
| 2 | Deals decisions of your own hands again, mistakes mixed with right ones | **nobody: built here** |
| 3 | A whole hand from the flop on, every decision priced as it comes | whole-hands |
| 4 | River: what every bet size would have earned, and who folds and calls against it | size-late, size-coach |
| 5 | Your real hands beside the solver with the same cards, as counts and as a chart | nobody |
| 6 | One hand followed over the turn and the river | nobody (turn half exists) |
| 7 | Watch a stranger, say what kind of player it is, see what gave them away | nobody |
| 8 | What each mistake in your hands costs over time: getting fixed or not | nobody |
| 9 | The same line, one card higher or lower | nobody |
| 10 | Two spots or reports side by side, only the reasons that change | study-compare |

**1. Exact reasons.** *Player gets:* "this bet earns because worse hands call", with the hands named, and the parts add up. *Reliable:* yes on stored flops, turns and rivers with two players, as exact as the solution; not where the check is hardly ever played, since it was never worked out. *Work:* large. *Files:* `because.js`, `study-why.js`, `plain.js`.

**2. Your own spots again.** *Player gets:* the decisions that went wrong at a real table, asked again without a hint, among as many that went right. The most personal practice there is, and "you folded this again" stays in the mind. *Reliable:* as the grades of My hands; nothing is judged anew. *Work:* small. *Files:* `own-again.js` (new), `handhistory.js`, `more.js`, `own-hands.js`. *Limit:* only hands with a grade: before the flop, and after it where the flop is stored.

**3. Whole hands.** *Player gets:* how an early choice makes the later one hard. *Reliable:* only from sure decisions on (`trust.js`). *Work:* large, under way. *Files:* `whole-hand.js`, `practice.js`, `drills.js`.

**4. Sizes on the river, with who pays.** *Player gets:* not "75%" but "at this size second pair still calls, at the next it folds". *Reliable:* only if the test of size-late passes; before that show who folds and calls and give no verdict. *Work:* medium. *Files:* `size-mark.js`, `size-view.js`, `study-solver.js`.

**5. Your table beside the solver.** Progress already has "You and the solver" for practice answers (`habits()` in `skills.js`); real hands have only leaks. *Player gets:* "in the big blind you folded 7 in 10, the solver 5 in 10 with the same cards", and those cards on a chart. *Reliable:* the comparison is fair, but few hands prove little: say nothing below the limits of `lean.js`, and give no rate per hour. *Work:* small to medium; `habitsView()` can draw it. *Files:* `own-hands.js`, `skills.js`, `progress-parts.js`, `handhistory.js`. **The next one to build.**

**6. One hand to the river.** We show one hand on all 49 turn cards (`next-card.js`). Missing: what it does after that, on the river. *Player gets:* a plan before betting: "bet, bet again on these cards, stop on those". *Reliable:* turns yes (in sevenths); rivers need new solves, and a third bet rests on two earlier ones. *Work:* large (solving and data; files on the site are scarce). *Files:* `next-card.js`, `next-card-view.js`, `next-card.mjs`.

**7. Read the player.** *Player gets:* the habit of watching when out of a hand, which live tables give much time for. *Reliable:* not with our data: we have assumptions about low-stakes players (`LOW-STAKES.md`), no measured types, and theirs come from online games of 2009. As a lesson in what to look for it is honest, as a percentage it is not. It is also about exploiting, which this player put second. *Work:* medium. *Files:* `low-players.js`, a new module.

**8. Leaks then and now.** *Player gets:* proof that work pays, or the plain news that it does not. *Reliable:* weak. Our own test says so: 10% of simulated players who changed nothing looked "fixed" (`leaks.js`). Needs hundreds of hands. *Work:* small, but only after 5. *Files:* `own-hands.js`, `patterns.js` (`compareSets`).

**9. One card further.** Study walks by keys and picks a card from a board of all of them; no step to the neighbouring card. *Player gets:* sees that a ten is a different turn from a nine. *Reliable:* yes. *Work:* very small; a turn is solved each time (seconds), rivers are quick. *Files:* `study-walk.js` (its key list and one pair of buttons for the phone).

**10. Side by side.** *Player gets:* the difference, not two pages to remember. *Reliable:* yes for stored flops. *Work:* under way. *Files:* `study-flops.js`, `study-walk.js`, `study-preflop.js`.

Looked at and left out: tournaments and bounties, straddles, side games, four players, their own preflop games (we would have to trust an estimate of the flop), spreadsheets, a search for the one best size on a flop (our flops cannot tell sizes apart, `menu.js`), solving on from a rare line (who holds what there stays unsettled).
Already here under other names: equity curve, strong and weak hands side by side, blockers, equity realised, turn cards, locking a decision and the answer to it, filters, a quiz on the open spot, stepping through an own hand, close spots.

## Three things we do better

1. **We say when we do not know.** They put a price on every choice of a solve and warn about lines under 5%. We grade only what kept its answer under other ranges and sizes, and say "not judged" for the rest.
2. **Reasons in sentences, then a rule for next time.** Theirs names the reason and the hands behind it in a short phrase for each kind of hand, which is good, and stops there. Ours says why for this one hand, what to remember and what changes at low stakes, each sentence checked against the solution.
3. **It teaches from the first minute.** Theirs is a workshop: without a solve, a game or a file most pages are empty. Ours has solved flops and charts ready, chooses what to practise, brings mistakes back, and works on a phone without a computer running.

## What is confusing there and must not come here

- **Words nobody explains:** OOP and IP, EQR, iter 90, "2.5x a", node locking, "Least exploitable". We write seats and plain words.
- **Nothing works by itself.** Before the flop, practice wants a game from the Preflop Lab; after it, an open solve. That lab has some thirty fields before the first chart. Never let a tool stand in front of the learning.
- **Practice that asks nothing.** My turn solve had no turn bets in its menu. Practice, set to close hands, dealt aces with a single button, "Check", and called it a right answer. A question needs a right and a wrong play.
- **A rate from three hands.** My three made-up hands gave "40.9 bb per 100 hands" in the first line. No rate from a small sample, ever.
- **A wrong count that looks finished:** a hand whose flop was still being solved read "All as the solve" with 0.0 lost. What is not judged yet has to say so in the same place.
- **One open solve for everybody.** Building a tree throws away the solve that is open, after one question. Our solves are kept by spot.
- **A verdict on people to the percent** (reading the player: "88%", "110 bb/100"). It is worked out from the very numbers the stranger was dealt with, so it is surer than any real table can be.
- **Everything on one page:** chart, curve, actions, locking, two size searches and six tabs at once. Study shows one thing and leaves the rest a tap away.

## Built from this list: "Your own spots again"

My hands has a card for it once there is at least one mistake and one right decision to mix. Up to ten decisions, one a hand, half of them mistakes; the right ones are picked to look like the mistakes. Only fold, check, call, bet or raise is asked, no size. After the answer: right or wrong, what you did at the table, the reason, and the numbers folded away. Missed ones come back the next day, others after three weeks. No average or level counts it.
Safeguards: a decision is dealt only if today's rules say the same of the old play as its kept grade, and if there is both a right and a wrong answer. A raise against a river bet has no verdict unless it was the play at the table. Flops solved on the device, estimates, guessed sizes and hands of a running session are left out.
