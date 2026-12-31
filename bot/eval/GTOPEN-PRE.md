# Our charts before the flop beside GTOpen's Preflop Lab

Written down before anything was run, December 30, 2026. GTOpen v1.132.2 (0ab9a974), Apache-2.0, read and used as a second opinion only: none of its numbers goes into the app, the library or a training run.

**Asked:** where do two programs built in different ways give different answers in the same six-seat game, what is the difference worth in bb, and which verdicts of Practice would turn? **A difference is a question.** It is settled by exact flop solves of our own, never by taking their answer.

## The game, the same in both

Ours is the live chart (md5 a112a276), read out through the app's engine; theirs is a config for its server.

| | Ours | Theirs |
|---|---|---|
| Seats, stacks | 6, 100 bb each, blinds 0.5 and 1, no ante | the same |
| Rake | 5% up to 4 bb, none without a flop | `rake_pct` 5, `rake_cap` 4, `no_flop_no_drop` |
| First raise | 2.5; small blind 3 | `open_raises` 2.5, by seat 3 for the small blind |
| Limps | only the small blind | `limp`, `no_limp_seats` the other four that could |
| Big blind over a limp | 4.2 | its size 3 and `limper_extra` 1.2 |
| 3-bet | 3x in position, 4x out of it, and 0.9 of the open for each caller (7.5, 10, 9.75, 12.25) | `raise_mults` 3, `raise_mults_oop` 4, `caller_extra` 0.9 |
| 4-bet and 5-bet | 2.2x in position, 2.4x out of it (22, 18, then 39.6) | `fourbet_mults` 2.2, `fourbet_mults_oop` 2.4 |
| All-in | a raise to 40% of the stack or more is the all-in | `allin_threshold` 0.4, `max_raises` 5, so the last raise is always the all-in |

**What cannot be matched**
- *All-in straight over a 3-bet to 9 or 10.* Our charts offer it there. Theirs has one switch for all-ins everywhere, first raises included, so it stays off. Frequency and price of our all-in are reported, not compared.
- *Callers of a 3-bet.* Our 4-bet adds 0.7 of the bet for each, theirs 0.9. Only squeezed pots are touched, and those are not compared.
- *Limps of others.* Our charts were trained with them on the menu (as something others do), theirs is solved without. The first four seats fold or raise in both.
- *Rake on the way.* Both leave it out before the flop. Theirs takes it as its net learned it from solved flops, ours from the final pot.

## What each program does not solve

- **Theirs plays no street after the flop.** A flop of two players is worth what a net trained on solved flops says for the two ranges; their own figure for an earlier version (v2) is 0.5% of the pot off on average for a hand class, against 64 exact flops, in one game. Three players: a second net. Four and more: checked down. It works with 169 hand classes, and corrects for cards held by others to first order.
- **Ours plays every street, coarsely.** After the flop hands are put into 200 groups for each street, with one or two bet sizes, and the training is by sampling, so rare lines are noisy.
- Neither is proven for more than two players: a small gap says that nobody gains alone *inside that model*.
- So a hand that lives on its later streets (small pairs, suited connectors) is where grouping can mislead us, and where a net's average can mislead them. Expect differences there first.
- For some spots we have a **third witness**: calls and first raises priced on exact flops (what `close-opens.json`, `bb-exact.json` and `vs-threebet.json` in the app hold). Where a mark is clear and theirs disagrees, the mark is the better evidence. Where only our chart speaks, the question is open.

## How the difference is measured

For every hand class in a spot: **what our play gives up by their prices**, the sum over our actions of how often we take each times (their best action less that action), in bb each time the hand gets there. Our charts carry no prices of their own today (`worth.json` is empty), so the other way round is possible only where a hand has a measured mark. How often each program raises is shown beside it, but decides nothing: two actions of equal worth may be mixed in any way.

**Large**, settled now:
- a hand: at least **0.10 bb** in first raises and answers to one raise (pots of 5.5 to 7 bb), at least **0.30 bb** facing a 3-bet (pots of 15 to 21 bb). That is about three times the average error they give for their net, 0.5% of such a pot;
- *and* at least three times what the same hand moves between two runs of theirs: half and full number of rounds, and the net before this one (v3 for v4). A hand that moves more is called unsettled on their side;
- a spot: our whole range gives up at least **0.02 bb** each time the spot comes up.

Below half of that the two **agree**. In between is noted, no more.

**A verdict turns** if Practice calls a play right that is large behind by their prices, or wrong while their prices put it large ahead. It is *questioned* if Practice calls a play wrong that their prices put within 0.02 bb of the best (0.06 facing a 3-bet). Verdicts come from `grade()` as the app gives them, measured marks included; what it leaves without a grade cannot turn.

**Not read:** lines that come up less than once in 10,000 hands, hands that hardly ever get to a spot (under 2% of the class), and the small blind's split between limping and raising hand by hand: they say themselves that it is not determined. For the small blind first in, only playing against folding is compared.

**Spots:** first in from all five seats; one raise against every later seat (15 pairs); the raiser against one 3-bet (the same 15); small blind limp and the big blind's answer.

**Checks on us before anything is believed:** the menu of every compared spot has the same actions and sizes; the order of the 169 classes is tested on AA, 72o, AKs and AKo; a fold is worth exactly minus what the seat has in; theirs opens AA and folds 72o from the first seat.

## Time and memory

Counted by a script of ours with the rules above, not taken from a run:

| Game | Decisions | Ends with 2 / 3 / 4+ players | Strategy memory |
|---|---|---|---|
| 6 seats | 17,557 | 6,778 / 6,648 / 4,126 | about 50 MB |
| Button and blinds | 60 | 45 / 13 / 0 | under 1 MB |
| Blinds alone | 10 | 9 / 0 / 0 | under 1 MB |

Their figure for a six-seat game of 105,536 decisions is 2.6 to 3.0 s a round on four threads of an M1 Max, before a change that made another of their games more than three times as fast. Ours is a sixth of that size: about 0.45 s a round on four such threads, so **0.3 to 0.9 s on two threads here**. The nets, asked every 50 rounds for some 13,000 flops, come on top; no figure for a processor was found, and the first 50 rounds will show it. 1,000 rounds are then **5 to 15 minutes**, 4,000 rounds **20 to 60**, and the three runs together one to three hours. So six seats are not too much. The two small games go first all the same: a minute, and they show whether the settings mean what we think.

They stop by the gap (what the seats could still gain, added up). Target 0.01 bb, at most 4,000 rounds.

## How it is run

`gto-server` on a port of its own at 127.0.0.1, in a working folder of its own with a **copy** of their `cache` files, so that no save, setting or cache file of the user's copy is touched; sharing is off by default and stays off. Two threads, `slot.sh` with PRIO=1, only on mains and with the lid open. The game is saved every 500 rounds under a new name, and every spot is written to a file as it is read. The user's own server on 3737 is left alone.

**Added while it ran, before any six-seat answer was read:** the tree has exactly the 17,557 decisions counted. The speed estimate was wrong: with the Mac at a load of 30 to 50 a round takes 4.3 s, not 0.3 to 0.9. The server was paused by hand at 01:13 to free the Mac, the script gave up waiting five minutes later, and that ended the run; no fault of theirs. Round 320 is saved and the run goes on from there once the Mac is free. "Half the rounds" is now the answer kept at 500, 1,000 or 2,000 rounds that is nearest to half of where the solve ends.
