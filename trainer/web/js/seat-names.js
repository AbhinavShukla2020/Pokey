// What the short seat names mean, for a player's first hands. No page in here.

/** How many answered spots the names are explained for. */
export const NEW_FOR = 6;
export const MEANS = {
  BTN: "the dealer button, which acts last after the flop", CO: "the seat right before the button", HJ: "two seats before the button", LJ: "three seats before the button",
  UTG: "first to act before the flop", UTG1: "second to act before the flop", SB: "the small blind", BB: "the big blind",
};
/** "CO is the seat right before the button." and the same for the one opponent, if there is one. "" for a name without words. */
export function seatsSay(d) {
  const me = d.seats[d.hero.seat];
  const foes = d.seats.filter((s) => s !== me && !s.folded);
  const one = (name, you) => (MEANS[name] ? `${you ? `You are in ${name}, ` : `${name} is `}${MEANS[name]}.` : "");
  return [one(me.name, true), foes.length === 1 && one(foes[0].name)].filter(Boolean).join(" ");
}
