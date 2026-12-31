# Where a play's gain comes from

`web/js/why-parts.js` says from which of the other player's hands, and by which answer of theirs, one play earns more than another, and what it costs. The idea is
described by GTOpen (Apache-2.0, `docs/agents/why.md`); nothing of its code or wording is used here.

## Definitions

The other player's possible hands `x` have shares `w(x)` that add up to 1 (the player's own cards taken out). Both strategies stay as solved. Then

    gain of A over B = sum over x and over the answers r to A of   w(x) * how often x answers r * (worth of A against x after r - worth of B against x)

One term belongs to one hand and one answer, so the terms can be put together in any way and still add up to the whole gain. They are grouped by

* the answer: `fold`, `call`, `raise` (all sizes together), or `end` where nobody answers any more (a fold, a call that ends the hand, a check behind);
* the side: `x` is worse than the player's hand, level with it, or better, by the cards as they lie.

The largest positive group is the gain that is named, the largest negative one the cost. What a group means:

| answer, side | plus | minus |
|---|---|---|
| fold, better | better hands give up | - |
| fold, worse | they would have bluffed after a check, and the player would have folded | they would have put more in after a check |
| call, worse | worse hands pay | they would have paid more after a check |
| call, better | they would have bet more after a check, and the player would have paid it | better hands take the bet |
| raise, worse | worse hands put in still more | the player is pushed off the better hand |
| raise, better | - | better hands win more |

After either play the player goes on in the **best** way against the other player's whole range, not by the stored average: a hand that never checks has no play stored for after
a check. The engine values a play the same way (`prospects`), so the parts add up to the difference of the values the app shows.

## When nothing is said

`split()` gives null, and the reason that was there before stays, when

* the range takes one of the two plays under 5% of the time (`RARE`): what others answer to it was never worked out. A fold, or a call that ends the hand, needs no answer;
* the line that led here was itself such a play;
* over 5% of the other player's hands have no answer worked out further on. This happens where every hand the player bets with shares a card with them: in one pot
  only hands with the ace of spades went all-in, so nobody knew what the other player's ace of spades would do, and the sum was off by more than the pot;
* a play's worth put together here is over 0.5% of the pot (and 0.02 bb) from the one the solution gives.

The words are used only when the largest part is more than the solution can be off (`margin`, at least 1% of the pot). Close, uncertain and wrong-size answers keep their words.

## Where the app holds enough

| decision | exact? | why |
|---|---|---|
| River solved on the device | **yes, built** | every decision of the street is read out after the solve (`Tree.solveNow`) |
| River of a pack (`web/data/late`) | **yes** | a pack keeps the whole street, and `Tree.fill` puts it in the same place: 12 of 12 river spots dealt from it could be split. The stored rivers in `test/tutor/claims/`, kept to 1/200, are at most 1% of the pot off, 0.01% in the middle; the limit above refuses what is further off |
| Turn solved on the device | **yes, built** | one request to the engine (`why`, `bot/src/solver/against.rs`) walks the solved turn once, rivers included, while the turn is still in it; `turnParts` in why-parts.js. Once another spot is there, the old words stay. It adds about 2% to the processor time of the solve (12 turns: 15 ms next to 850 in the middle, 5.4% at most) |
| Turn of a pack | **where its parts were made** | the rivers behind it are not stored, but `late-pack.mjs why` solves the turn once more (about 4 s of processor time), makes sure that it is the same solution, and keeps what the hand is worth after each answer: field `y` of the street, about 600 letters a hand (`packWhy` in late-ready.js). The rest stands in the street already. A hand without `y` keeps the old words |
| Turn report | no | the rivers behind it are not stored |
| Stored flop | no | first decisions only, nothing of what follows. How the value splits by answer is known, but not what the same hands would have done after a check |
| Three or more players | no | what one player's fold brings cannot be told from what the other one's does |
| Play against the table bot | no | decisions are built without a tree |

**Turns, measured.** For one hand and two plays, following only the hand's own best play, it takes 365 to 983 questions to the engine and 0.4 to 1.8 s on the laptop (five turns, a busy
machine; a phone was not measured). Two things speak against doing it like that: by the time a player answers, the engine mostly holds the next spot already, so the turn would have to
be solved again; and cards solved as the mirror image of another suit are refused and have to be turned over first. So the engine has one request of its own that walks
the same tree once. It is asked when Practice has a spot ready, before the solver goes on. `test/tutor/why-turn.test.mjs` compares it with the questions one by one.

## How exact it is

5,826 decisions on rivers dealt from `late-spots.json` and solved on the device, 7,641 plays that could be split, with the plain sum against the engine's value: half are within 0.006% of the pot, 99% within 0.11%,
the worst 0.66% (0.32 bb). A decision takes about 0.3 ms.

## Tests

`test/tutor/why-parts.test.mjs`: the parts add up on rivers solved in the test, rare plays give nothing, and `parts-truth.mjs`, which works it out in another way (hand by hand), finds the
same parts. `plain-claims.mjs` (`PARTS`) holds every sentence against `parts-truth.mjs`: which part is the largest, "mostly", "far less", and the hands named.
`why-turn.test.mjs`: on turns solved in the test the parts add up to the engine's values, and asking it one decision after another, hundreds of times, finds the same parts. Where the player
could as well go on in another way, single hands bring more or less while the sum stays, so there the part has to lie between the two. Asking that way cannot see how bets are answered that
the player's range never makes; the engine's own request can. The last test puts the same turns into the form of a pack and reads them back in other suits.

Turns solved ahead come without their rivers. `AGAIN=1 words-look.mjs` solves such a turn once more (`solvedAgain`) and checks the sentences on it. A sentence counts as "not checkable", neither true nor false, where the
second method does not bring each play to the value the solution gives.

## Rivers: do the words already say what decides?

Counted on 200 river hands of the pack (Dec 31): with the exact parts beside the text, the side that decides (worse hands that call or bet, better hands that fold or call) was named in 52 of 52 bets and checks that could be
compared, and facing a bet in 94 of 98 texts after a right answer and 91 of 98 after a wrong one. So nothing was added there but one sentence, for a call with a hand that is mostly behind. In the other 48 bets and checks no
comparison is possible, for 33 of them because the range hardly ever makes the other play; the other 15 were not looked into.
