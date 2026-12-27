// The assumptions about low-stakes players, on their own so that the tutor's rules can name them. Sources: trainer/LOW-STAKES.md
/** What is taken for true of low-stakes players in general. `say` is for the tutor. */
export const PLAYERS = {
  calls: "They often call too much, before the flop and after it, above all with pairs.",
  honest: "Their big bets on the turn and river are rarely bluffs.",
  strong: "When they raise after the flop, they usually hold a strong hand.",
  opens: "At some tables they raise bigger before the flop than the solver does. That is so here only if the player's own game says that opens are about 4 bb or more.",
  threebets: "They reraise before the flop rarely, and then mostly with big pairs and ace-king.",
  crowd: "Several players often see the flop.",
};
