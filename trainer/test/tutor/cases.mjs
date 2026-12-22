// What the tutor is tested on. set "a" was used while improving it, set "b" was only used afterwards,
// set "c" after the last changes that set "b" led to.
//   k, c, chose   a solved decision: stored key, cards, the action taken (start of its label), null when none
//   hand          a hand played at the table with no solution: deals, actions, what the player did
//   topic         a question with no hand behind it
//   ask           the question; without one the page's own short explanation after a practice spot is asked for
export const CASES = [
  // Before the flop
  { id: "a01", set: "a", k: "pf|f f f r2.5 f", c: "Kh7c", chose: "Call" },
  { id: "a02", set: "a", k: "pf|f f f r2.5 f", c: "Ad5d", chose: "Raise", ask: "Isn't A5 suited a good 3-bet bluff here because of the ace blocker?" },
  { id: "a03", set: "a", k: "pf|r2.5 f f", c: "KdJc", chose: "Call", ask: "Why is folding better than calling?" },
  { id: "a04", set: "a", k: "pf|f f f", c: "Kc7d", chose: "Fold" },
  { id: "a05", set: "a", k: "pf|f f f r2.5 f r11", c: "AhQc", chose: "Call", ask: "What makes this spot close?" },
  // Stored flops
  { id: "a06", set: "a", k: "btn-bb-Kd8c5h|0", c: "7c6c", chose: "Bet 33%" },
  { id: "a07", set: "a", k: "btn-bb-Kd8c5h|0", c: "AcKh", chose: "Bet 33%", ask: "Why would I check top pair top kicker? I want value." },
  { id: "a08", set: "a", k: "btn-bb-Kd8c5h|0.1", c: "QhJc", chose: "Call" },
  { id: "a09", set: "a", k: "btn-bb-Kd8c5h|0.1", c: "7d6d", chose: "Call" },
  { id: "a10", set: "a", k: "btn-bb-9s8s6d|0", c: "KhKd", chose: "Bet 75%", ask: "I bet to protect my kings from draws. Is that wrong?" },
  { id: "a11", set: "a", k: "btn-bb-9s8s6d|0.1", c: "QdJc", chose: "Fold" },
  { id: "a12", set: "a", k: "btn-bb-Ah7h2c|0", c: "KsKc", chose: "Bet 33%" },
  { id: "a13", set: "a", k: "utg-btn-As9c4s|", c: "AdKc", chose: "Bet 33%", ask: "Why check here when I raised and hit the ace?" },
  { id: "a14", set: "a", k: "btn-bb3-7c5d2h|", c: "JhJs", chose: "Check" },
  { id: "a15", set: "a", k: "btn-bb4-Kd8c5h|0.1", c: "AsQh", chose: "Call" },
  // Turns, solved on the spot
  { id: "a16", set: "a", k: "btn-bb-Kd8c5h|0.1.1.Ts.0", c: "Kc7c", chose: "Bet 50%" },
  { id: "a17", set: "a", k: "btn-bb-Kd8c5h|0.1.1.Ts.0.2", c: "Kh9c", chose: "Fold" },
  { id: "a18", set: "a", k: "btn-bb-9s8s6d|0.2.1.2h.0", c: "Jd7d", chose: "Bet 100%", ask: "Why such a big bet?" },
  { id: "a19", set: "a", k: "btn-bb-9s8s6d|0.2.1.2h.0", c: "AcKd", chose: "Bet 100%" },
  // Rivers
  { id: "a20", set: "a", k: "btn-bb-Kd8c5h|0.1.1.Ts.0.2.1.3c.0", c: "7h6h", chose: "Check", ask: "Why should I bluff with seven high here?" },
  { id: "a21", set: "a", k: "btn-bb-Kd8c5h|0.1.1.Ts.0.2.1.3c.0", c: "AhJs", chose: "Bet 75%" },
  { id: "a22", set: "a", k: "btn-bb-9s8s6d|0.2.1.2h.0.2.1.Kd.0.2", c: "Ts9d", chose: null, ask: "What does BTN have here, and how do I decide?" },
  { id: "a23", set: "a", k: "btn-bb-9s8s6d|0.2.1.2h.0.2.1.Kd.0", c: "QhQc", chose: "Bet 75%" },
  // Several players, no solution
  { id: "a24", set: "a", hand: { hero: 5, cards: "AhQd", acts: "f f f r2.5 c c", board: "Qs8s5c", then: "x x", did: "b5" } },
  { id: "a25", set: "a", hand: { hero: 1, cards: "7s6s", acts: "f r2.5 f c f c", board: "Ks9s4d", then: "x b5 c", did: "c" }, ask: "Was calling right, or should I have raised?" },
  // Questions in words
  { id: "a26", set: "a", topic: "Do I always have to defend at least the MDF so I can't be bluffed?" },
  { id: "a27", set: "a", topic: "I keep hearing range advantage and nut advantage. What's the difference and how does it change my flop bet?" },
  { id: "a28", set: "a", topic: "playing 1/2 live i had kings on the button, some guy limps, i make it 12, both blinds and the limper call. flop comes A 8 3 rainbow and they all check to me. do i bet?" },
  { id: "a29", set: "a", topic: "I had AQ on a Q72 flop heads up, bet flop and turn (turn was a 5), then he raised me all in on the turn for like 80bb more into 45bb. easy call?" },
  { id: "a30", set: "a", topic: "How should I think about flush draws multiway?" },

  // Held back until the changes were made
  { id: "b01", set: "b", k: "pf|f r2.5 f r8 f f", c: "AcJd", chose: "Call" },
  { id: "b02", set: "b", k: "pf|f f r2.5 f f", c: "6h5h", chose: "Call", ask: "Why does the solver raise this so often?" },
  { id: "b03", set: "b", k: "pf|c f f", c: "KsJs", chose: "Call" },
  { id: "b04", set: "b", k: "sb-bb-Jd4h2c|", c: "AsKd", chose: "Check" },
  { id: "b05", set: "b", k: "co-bb-TsTd6c|0", c: "Ah5h", chose: "Bet 33%" },
  { id: "b06", set: "b", k: "co-bb-TsTd6c|0.1", c: "8h7h", chose: "Fold" },
  { id: "b07", set: "b", k: "btn-bb-QhJd4c|0", c: "Th9h", chose: "Check" },
  { id: "b08", set: "b", k: "btn-bb-QhJd4c|0.2", c: "Jc9c", chose: "Fold", ask: "Second pair against a big bet, isn't that a fold?" },
  { id: "b09", set: "b", k: "btn-bb3-Ah7h2c|", c: "KhQh", chose: "Check" },
  { id: "b10", set: "b", k: "btn-bb-QhJd4c|0.1.1.4h.0", c: "KcQs", chose: "Check" },
  { id: "b11", set: "b", k: "sb-bb-Jd4h2c|1.1.8s", c: "Ah3h", chose: null, ask: "Should I keep betting here?" },
  { id: "b12", set: "b", k: "btn-bb-QhJd4c|0.1.1.4h.0.2.1.7d.0", c: "Kh9h", chose: "Check" },
  { id: "b13", set: "b", k: "btn-bb-QhJd4c|0.1.1.4h.0.2.1.7d.0.2", c: "QdTc", chose: "Fold" },
  { id: "b14", set: "b", hand: { hero: 0, cards: "KdQd", acts: "f f r2.5 c c c", board: "Kh7h4c", then: "", did: "b7" }, ask: "Should I lead here or check?" },
  { id: "b15", set: "b", hand: { hero: 4, cards: "9c9d", acts: "c f r4 f c c c", board: "Th6s2d", then: "x x x", did: "b10" } },
  { id: "b16", set: "b", topic: "What's a good rule for when to bluff the river?" },
  { id: "b17", set: "b", topic: "limped pot 5 ways i have 87s on a 9 6 2 board with two of my suit, someone bets half pot and gets a call. what's my play" },
  { id: "b18", set: "b", topic: "Why do solvers check so much out of position after raising preflop?" },

  // Written after the last changes
  { id: "c01", set: "c", k: "pf|f f r2.5 f f", c: "KhTd", chose: "Call" },
  { id: "c02", set: "c", k: "pf|f f f f", c: "9d5d", chose: "Fold", ask: "Should I really be playing this from the small blind?" },
  { id: "c03", set: "c", k: "utg-btn-As9c4s|", c: "QdQh", chose: "Bet 33%" },
  { id: "c04", set: "c", k: "btn-bb-Ah7h2c|0.1", c: "7s6s", chose: "Fold" },
  { id: "c05", set: "c", k: "btn-bb-9s8s6d|0.2", c: "AsTs", chose: "Call", ask: "Do I raise or call with a hand this strong?" },
  { id: "c06", set: "c", k: "co-bb-TsTd6c|0", c: "8c8d", chose: "Check" },
  { id: "c07", set: "c", k: "btn-bb-Ah7h2c|0.1.1.Qd.0", c: "Ad9c", chose: "Bet 50%", ask: "Is this still a value bet on the turn?" },
  { id: "c08", set: "c", k: "btn-bb-QhJd4c|0.1.1.2s.0.2", c: "KdTd", chose: "Call" },
  { id: "c09", set: "c", k: "btn-bb-Ah7h2c|0.1.1.Qd.0.2.1.8s.0.2", c: "Ac5s", chose: null, ask: "Can I fold top pair on this river?" },
  { id: "c10", set: "c", hand: { hero: 5, cards: "TsTc", acts: "f f f r2.5 c c", board: "Jd6c3h", then: "x x", did: "b4" }, ask: "Is betting tens here good with two players in?" },
  { id: "c11", set: "c", hand: { hero: 1, cards: "8d7d", acts: "f r2.5 f c f c", board: "Kd9d4c", then: "x b5 c", did: "c" } },
  { id: "c12", set: "c", topic: "how do i know when im pot committed with top pair in a 3 bet pot" },
];
