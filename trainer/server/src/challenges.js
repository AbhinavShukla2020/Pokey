// "Challenge a friend": the same ten hands for two people with an account here.
//
// Who may read what:
//   people()   everybody who has agreed to the notice that says so: a name, never an address, and an id to send a challenge to
//   list()     only challenges the asker sent or got. The hands of one that came in are given once it is accepted, a friend's answers once the
//              asker's own are in, and those can never be changed. Before that the asker learns only that the friend is done
// Nothing else of anybody is reachable from here: no practice hands, no chats, no progress.
//
// The hands are a code made by the app (web/js/challenge.js), which reads it as a stranger's text. The server keeps it unread and only holds it to
// its letters and its length. Answers are one letter a hand: fold, x for a check, call, raise, or "-" where a hand could not be compared.
import crypto from "node:crypto";

export class ChallengeError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const CODE = /^pokey1\.[A-Za-z0-9_-]{100,1200}$/;
const PICKS = /^[fxcr-]{10}$/;
/** So many without an answer may lie with one friend, and so many challenges may one person have sent in all. */
export const WAITING = 3;
export const KEPT = 60;
const DAYS = 180; // then a challenge is dropped

/** Without a name of their own: what stands before the @. The notice says so. */
export const nameOf = (r) => (r.name || r.email.split("@")[0]).slice(0, 60);

export function challenges(db, NOTICE) {
  const no = (message = "That challenge is not there any more.", status = 404, code = "not_found") => {
    throw new ChallengeError(status, message, code);
  };
  /** A challenge this person is part of. Somebody else's looks like one that does not exist. */
  const mine = (me, id) => (typeof id === "string" && db.q("SELECT * FROM challenges WHERE id = ? AND (sender = ? OR receiver = ?)").get(id, me, me)) || no();
  const answer = (id, user) => db.q("SELECT picks FROM challenge_answers WHERE challenge = ? AND user = ?").get(id, user)?.picks ?? null;

  const drop = () => db.q("DELETE FROM challenges WHERE created < ?").run(Date.now() - DAYS * 864e5);

  const DO = {
    new(me, { to, code }) {
      if (typeof code !== "string" || !CODE.test(code)) no("Those hands cannot be sent.", 400, "bad_code");
      const there = typeof to === "string" && to !== me && db.q("SELECT 1 FROM users WHERE id = ? AND accepted IS NOT NULL AND notice >= ? AND off = 0").get(to, NOTICE);
      if (!there) no("There is nobody like that here.");
      if (db.q("SELECT 1 FROM challenges WHERE code = ? AND ((sender = ? AND receiver = ?) OR (sender = ? AND receiver = ?))").get(code, me, to, to, me)) no("You two already have these hands.", 409, "same");
      if (db.q("SELECT count(*) AS n FROM challenges WHERE sender = ? AND receiver = ? AND state = 'asked'").get(me, to).n >= WAITING) no(`${WAITING} challenges are already waiting for them. Give them time to answer.`, 409, "waiting");
      if (db.q("SELECT count(*) AS n FROM challenges WHERE sender = ?").get(me).n >= KEPT) no("You have sent as many challenges as we keep. Remove an old one first.", 409, "full");
      db.q("INSERT INTO challenges (id, sender, receiver, code, created, state) VALUES (?,?,?,?,?,'asked')").run(crypto.randomUUID(), me, to, code, Date.now());
    },
    accept(me, { id }) {
      const c = mine(me, id);
      if (c.receiver !== me) no("Only your friend can accept it.", 403, "not_yours");
      if (c.state === "no") no("You have declined it.", 409, "declined");
      db.q("UPDATE challenges SET state = 'on' WHERE id = ?").run(c.id);
    },
    decline(me, { id }) {
      const c = mine(me, id);
      if (c.receiver !== me) no("Only your friend can decline it.", 403, "not_yours");
      if (c.state !== "asked") no("You have answered it already.", 409, "answered");
      db.q("UPDATE challenges SET state = 'no' WHERE id = ?").run(c.id);
    },
    answer(me, { id, picks }) {
      if (typeof picks !== "string" || !PICKS.test(picks)) no("Those answers cannot be read.", 400, "bad_picks");
      const c = mine(me, id);
      if (c.state === "no" || (c.receiver === me && c.state !== "on")) no("Accept the challenge first.", 409, "not_on");
      // The first answers stand: whoever has seen the other's must not be able to change their own.
      if (!db.q("INSERT INTO challenge_answers (challenge, user, picks, at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING").run(c.id, me, picks, Date.now()).changes) no("Your answers are in already.", 409, "answered");
    },
    /** For both: there is one challenge, not two halves. */
    remove(me, { id }) {
      db.q("DELETE FROM challenges WHERE id = ?").run(mine(me, id).id);
    },
  };

  return {
    people: (me) => db.q("SELECT id, name, email FROM users WHERE id <> ? AND accepted IS NOT NULL AND notice >= ? AND off = 0").all(me, NOTICE).map((r) => ({ id: r.id, name: nameOf(r) })).sort((a, b) => a.name.localeCompare(b.name)),
    list: (me) => drop() && db.q("SELECT * FROM challenges WHERE sender = ? OR receiver = ? ORDER BY created DESC, id LIMIT 200").all(me, me).map((c) => {
      const sent = c.sender === me;
      const friend = sent ? c.receiver : c.sender;
      const own = answer(c.id, me);
      const theirs = answer(c.id, friend);
      return {
        id: c.id, sent, friend: { id: friend, name: nameOf(db.q("SELECT name, email FROM users WHERE id = ?").get(friend)) }, state: c.state, created: c.created,
        ...((sent || c.state === "on") && { code: c.code }), mine: own, done: theirs !== null, theirs: own !== null ? theirs : null,
      };
    }),
    act: (me, b) => (Object.hasOwn(DO, b.do) ? db.tx(() => DO[b.do](me, b)) : no("There is nothing like that to do.", 400, "bad_request")),
  };
}
