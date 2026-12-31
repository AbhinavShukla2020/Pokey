// The daily challenge: the same ten hands for everybody on one day (web/js/daily-view.js). The server knows nothing of the hands, only who answered what.
//
// Who may read what: once a player's own answers for a day are in, those of everybody else who has agreed to the notice. Before that only how many there are.
// Only answers to the very same hands are shown: a day can have been written anew, and a page that is still open has the old ones.
// The first answers stand, so nobody can change theirs after seeing the others'.
import { ChallengeError, nameOf } from "./challenges.js";

const PICKS = /^[fxcr-]{10}$/;
const KEPT = 60; // days
const DAY = 864e5;
const no = (status, message, code) => {
  throw new ChallengeError(status, message, code);
};
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

export function daily(db, NOTICE) {
  const read = (day) => (typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && dayOf(Date.parse(day)) === day ? day : no(400, "That is not a day.", "bad_day"));
  /** Somewhere on earth it is that day, or it was a moment ago: a run begun before midnight may be finished. */
  const isOpen = (day) => day >= dayOf(Date.now() - 2 * DAY) && day <= dayOf(Date.now() + 14 * 36e5);
  const mine = (me, day) => db.q("SELECT ten, picks FROM daily_answers WHERE day = ? AND user = ?").get(day, me);
  /** All others of a day whose name may be seen. */
  const rest = (me, day) => db.q("SELECT u.id, u.name, u.email, a.ten, a.picks FROM daily_answers a JOIN users u ON u.id = a.user WHERE a.day = ? AND a.user <> ? AND u.accepted IS NOT NULL AND u.notice >= ? AND u.off = 0 ORDER BY a.at LIMIT 500").all(day, me, NOTICE);
  const look = (me, d) => {
    const day = read(d);
    const own = mine(me, day);
    const l = rest(me, day).filter((r) => !own || r.ten === own.ten);
    return { day, open: isOpen(day), mine: own?.picks ?? null, done: l.length, others: !own ? null : l.map((r) => ({ id: r.id, name: nameOf(r), picks: r.picks })) };
  };
  return {
    look,
    answer(me, { day: d, ten, picks }) {
      const day = read(d);
      if (typeof picks !== "string" || !PICKS.test(picks) || typeof ten !== "string" || !/^[0-9a-f]{12}$/.test(ten)) no(400, "Those answers cannot be read.", "bad_picks");
      if (!isOpen(day)) no(409, "That day is over.", "over");
      db.q("DELETE FROM daily_answers WHERE day < ?").run(dayOf(Date.now() - KEPT * DAY));
      if (!db.q("INSERT INTO daily_answers (day, user, ten, picks, at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING").run(day, me, ten, picks, Date.now()).changes) no(409, "Your answers are in already.", "answered");
      return look(me, day);
    },
    export: (me) => db.q("SELECT day, picks, at FROM daily_answers WHERE user = ? ORDER BY day").all(me),
  };
}
