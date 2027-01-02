// Habits on the flop, each a way of playing that goes by the hand alone. `s`: sight() of habits.js, `kinds`: what can be done.
const draws = (s) => s.draw || s.thin;
export const FLOP_HABITS = {
  own: [
    { id: "always bets", play: () => "raise" },
    { id: "always checks", play: () => "check" },
    { id: "bets a pair", play: (s) => (s.pair ? "raise" : "check") },
    { id: "bets top pair", play: (s) => (s.top ? "raise" : "check") },
    { id: "top pair or draw", play: (s) => (s.top || draws(s) ? "raise" : "check") },
    { id: "checks the middle", play: (s) => (s.top || !s.pair ? "raise" : "check") },
  ],
  facing: [
    { id: "calls a pair", play: (s) => (s.pair ? "call" : "fold") },
    { id: "pair or draw", play: (s) => (s.pair || draws(s) ? "call" : "fold") },
    { id: "raises the nuts", play: (s) => (s.sure ? "raise" : s.pair || draws(s) ? "call" : "fold") },
    { id: "top pair only", play: (s) => (s.two ? "raise" : s.top ? "call" : "fold") },
    { id: "always folds", play: () => "fold" },
    { id: "always calls", play: () => "call" },
    { id: "always raises", play: () => "raise" },
  ],
};
