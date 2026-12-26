# Pokey trainer

Learn no-limit hold'em by playing hands and hearing why. It runs in the browser, on a phone or a computer, and works out its answers with a solver of its own.

## Start it

    cd trainer/server
    npm install
    npm start

Then open http://localhost:8080. It needs Node 22.13 or newer. Accounts, use from a phone and hosting are in `server/README.md`, the iPhone app in `ios/README.md`.

## What it does

* **Practice.** Hands without end, a short session for today, drills, and missed ideas that come back after some days. At first only the kinds of spot
  the solver is most reliable in are dealt; a setting brings all of them.
* **Reasons first.** After every answer the tutor says in plain words what decides the hand, and gives a rule to remember. The numbers are one tap away.
* **At low stakes.** Below the solver's answer: what to do differently with this hand against players who call too much and rarely bluff. A judgement, kept
  apart from the grade.
* **Say why first.** If you like, give your reason before you see the answer. The tutor checks the reason as well as the play.
* **Honest.** A mistake is called a mistake. A hand that is close is called "Close" and does not count. Where the solver itself is not sure, it says so.
* **Play.** A cash table against bots, with every decision looked at that the solver can judge.
* **My hands.** Note a hand at the table in a few taps and finish it later, tell it in words, or import it. It is graded and explained, and mistakes you repeat are pointed out.
* **Study, Learn, Progress.** Ranges and solved flops, opening hands on one page to print, lessons, and what gets better.
* **Tutor.** A chat with Claude about any hand. Only this needs access to the Claude API; everything else works without it.

It is black by default; light is in the settings.

Being worked on: reliable practice against the bigger raises of live games, and flops with three players.

## What it does not know

* The charts before the flop come from the solver playing itself. They are rough for borderline hands and rare lines.
* Pots with three or more players are solved less exactly than pots with two.
* It teaches the best play against good opponents, not how to beat one particular player.

## For whoever works on it

* `HANDOFF.md`: where things stand, the tests, the solver jobs, publishing.
* `CONTRACT.md`: how the pieces fit, and the house rules.
* `LOW-STAKES.md`: what the advice "At low stakes" assumes about players, with sources, and how it was checked.
* `BACKLOG.md`: what could come next, and the research behind it.
