// Who somebody is here, and what the owner may see of the others. Everything the owner is shown was written by somebody
// else's browser: it goes out as JSON and is only ever put on the page as text.
import crypto from "node:crypto";
import { isWrong } from "./tally.js";

/** Raise it when the notice (noticeText in web/js/account.js) says something new: everybody is asked again. 2: other players see the name, and the answers to a challenge. 3: and those to the daily challenge. */
export const NOTICE = 3;
const print = (s) => crypto.createHash("sha256").update("pokey barred " + s).digest("base64url");
const parse = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
const whole = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const text = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

export function people(db, cfg, coach, duels, tens) {
  /** Is the notice part of this server? It is as soon as somebody could be looking. */
  const notice = cfg.requireAccount || cfg.ownerEmails.length > 0;
  /**
   * The owner is a Google account whose address, vouched for by Google, is in OWNER_EMAILS, or an account made owner by the
   * command on the server (src/owner.js). Signing up with an address proves nothing. Looked up afresh with every request.
   */
  const isOwner = (u) => !!u && ((!!u.google && cfg.ownerEmails.includes(u.google_email)) || (!!u.made_owner && cfg.ownerEmails.includes(u.email)));
  /** Fingerprints of a person: of the address, and of Google's number for them. */
  const prints = (u) => [print(u.google_email || u.email), ...(u.google ? [print("google " + u.google)] : [])];
  /** What still stands between this person and the app: "off", "notice" or "". */
  const waits = (u) => (u.off && !isOwner(u) ? "off" : notice && !(u.accepted && u.notice >= NOTICE) ? "notice" : "");

  const PAGE = 50;
  const TODAY = () => new Date().toISOString().slice(0, 10);
  const COLUMNS = `u.id, u.email, u.google_email, u.google, u.made_owner, u.name, u.created, u.seen, u.off, u.dollars,
    (SELECT coalesce(sum(n), 0) FROM tally WHERE user = u.id AND kind = 'sessions') AS hands,
    (SELECT coalesce(sum(graded), 0) FROM tally WHERE user = u.id AND kind = 'sessions') AS graded,
    (SELECT coalesce(sum(good), 0) FROM tally WHERE user = u.id AND kind = 'sessions') AS good,
    (SELECT coalesce(sum(n), 0) FROM tally WHERE user = u.id AND kind = 'chats') AS messages,
    coalesce((SELECT questions FROM usage WHERE user = u.id AND day = :day), 0) AS questions,
    coalesce((SELECT tokens FROM usage WHERE user = u.id AND day = :day), 0) AS tokens,
    (SELECT coalesce(sum(tokens), 0) FROM usage WHERE user = u.id AND day >= :month) AS monthTokens`;
  const row = (r) => ({
    id: r.id, email: r.google_email || r.email, name: r.name || "", created: r.created, seen: r.seen, hands: r.hands, graded: r.graded, good: r.good, messages: r.messages,
    owner: isOwner(r), off: !!r.off && !isOwner(r), limit: r.dollars,
    today: { questions: r.questions, tokens: r.tokens, dollars: coach.dollars(r.tokens) }, month: { dollars: coach.dollars(r.monthTokens) },
  });
  const days = () => ({ day: TODAY(), month: TODAY().slice(0, 8) + "01" });
  /** Only somebody who has agreed to the notice exists for the owner. */
  const one = (id) => (typeof id === "string" ? db.q(`SELECT ${COLUMNS} FROM users u WHERE u.id = :id AND u.accepted IS NOT NULL`).get({ id, ...days() }) : undefined);

  return {
    notice, isOwner, waits,
    /** What a browser is told about the person signed in on it. */
    me: (u) => ({ id: u.id, email: u.email, name: u.name || "", google: !!u.google, password: u.hasPassword, accepted: u.accepted || null, ...(isOwner(u) && { owner: true }), ...(waits(u) && { wait: waits(u) }) }),
    /** Noted once in five minutes, which is exact enough for "last active". */
    active(u) {
      const now = Date.now();
      if (now - (u.seen || 0) > 5 * 60e3) db.q("UPDATE users SET seen = ? WHERE id = ?").run(now, u.id);
    },
    accept: (u) => db.q("UPDATE users SET accepted = coalesce(accepted, ?), notice = ? WHERE id = ?").run(Date.now(), NOTICE, u.id),
    isBarred: (email, google = "") => !!db.q("SELECT 1 FROM barred WHERE email = ? OR google = ?").get(print(email), print(google || "-")),
    /** The account and all it holds. Somebody switched off leaves a fingerprint of the address, so that a new account does not switch them on. */
    remove(u) {
      db.tx(() => {
        const day = TODAY();
        const used = db.q("SELECT requests, tokens FROM usage WHERE user = ? AND day = ?").get(u.id, day);
        db.q("DELETE FROM carried WHERE day < ? AND dollars IS NULL").run(day);
        if (used || u.dollars !== null) for (const who of prints(u)) {
          db.q("INSERT OR REPLACE INTO carried (who, day, requests, tokens, dollars) VALUES (?,?,?,?,?)").run(who, day, used?.requests || 0, used?.tokens || 0, u.dollars);
        }
        if (u.off) db.q("INSERT OR REPLACE INTO barred (email, google, at) VALUES (?,?,?)").run(print(u.google_email || u.email), u.google ? print(u.google) : null, Date.now());
        db.q("DELETE FROM users WHERE id = ?").run(u.id);
      });
      db.q("PRAGMA wal_checkpoint(TRUNCATE)").get(); // or it would stay readable in the write-ahead file
    },
    /** Somebody new. If they were here before, today's tutor share and a limit of their own go on where they were. */
    welcome(id) {
      const u = db.q("SELECT id, email, google, google_email FROM users WHERE id = ?").get(id);
      const was = prints(u).map((who) => db.q("SELECT * FROM carried WHERE who = ?").get(who)).find(Boolean);
      if (!was) return;
      if (was.dollars !== null) db.q("UPDATE users SET dollars = ? WHERE id = ?").run(was.dollars, id);
      if (was.day === TODAY()) db.q("INSERT INTO usage (user, day, requests, tokens) VALUES (?,?,?,?) ON CONFLICT DO NOTHING").run(id, was.day, was.requests, was.tokens);
    },
    isFull: () => db.q("SELECT count(*) AS n FROM users").get().n >= cfg.maxAccounts,
    forgive: (email) => db.q("DELETE FROM barred WHERE email = ?").run(print(email)).changes,
    /** Everything the server holds about one person, for that person. */
    export: function* (u) {
      const own = db.q("SELECT id, email, google_email, name, created, accepted, seen FROM users WHERE id = ?").get(u.id);
      const day = (t) => t && new Date(t).toISOString();
      const head = JSON.stringify({ app: "pokey", saved: day(Date.now()), account: { ...own, created: day(own.created), accepted: day(own.accepted), seen: day(own.seen) }, tutor: db.q("SELECT day, questions, tokens FROM usage WHERE user = ? ORDER BY day").all(u.id) });
      // Challenges as this person may see them: a friend's answers are only in there once their own are.
      yield `${head.slice(0, -1)},"challenges":${JSON.stringify(duels.list(u.id))},"daily":${JSON.stringify(tens.export(u.id))},"docs":[\n`;
      // One document at a time, as fast as it is read: a full account is 50 MB, which a small machine must not hold at once.
      let first = true;
      for (const { kind, id } of db.q("SELECT kind, id FROM docs WHERE user = ? ORDER BY kind, at").all(u.id)) {
        const r = db.q("SELECT body FROM docs WHERE user = ? AND kind = ? AND id = ?").get(u.id, kind, id);
        if (!r) continue;
        yield `${first ? "" : ",\n"}{"kind":"${kind}","id":"${id}","doc":${r.body}}`;
        first = false;
      }
      yield "\n]}\n";
    },

    owner: {
      list(skip) {
        const all = db.q(`SELECT ${COLUMNS} FROM users u WHERE u.accepted IS NOT NULL ORDER BY coalesce(u.seen, u.created) DESC, u.id LIMIT ${PAGE + 1} OFFSET :skip`).all({ ...days(), skip });
        const { day, month } = days();
        const total = db.q("SELECT coalesce(sum(tokens), 0) AS month, coalesce(sum(CASE WHEN day = ? THEN tokens END), 0) AS today FROM spent WHERE day >= ?").get(day, month);
        return {
          people: all.slice(0, PAGE).map(row), more: all.length > PAGE,
          waiting: db.q("SELECT count(*) AS n FROM users WHERE accepted IS NULL").get().n,
          today: coach.dollars(total.today), month: coach.dollars(total.month), limits: coach.limits(), tutor: { ready: coach.ready(), trouble: coach.trouble() },
        };
      },
      one(id) {
        const r = one(id);
        if (!r) return null;
        const meta = (like) => db.q("SELECT id, at, body FROM docs WHERE user = ? AND kind = 'meta' AND id LIKE ? AND body NOT LIKE '{\"gone\":true%' ORDER BY at DESC LIMIT 60").all(id, like).map((d) => ({ at: d.at, doc: parse(d.body) || {} }));
        const recent = meta("study")[0]?.doc.recent;
        const spots = (Array.isArray(recent) ? recent : []).slice(0, 12).map((x) => ({ name: text(x?.name, 200), sub: text(x?.sub, 200), at: whole(x?.t) }));
        const saved = meta("spot-%").map(({ doc, at }) => ({ name: text(doc.name, 200), sub: text(doc.sub, 200), at: whole(doc.created) || at }));
        const own = meta("hh-%").reduce((n, { doc }) => n + (Array.isArray(doc.hands) ? doc.hands.filter((x) => x?.site !== "Against bots").length : 0), 0); // hands kept from the bot table are no real games
        return { ...row(r), spots, saved, own };
      },
      /** The latest hands first. The tally says how many each run holds, so only the runs on this page are read. */
      hands(id, skip, wrong) {
        if (!one(id)) return null;
        const size = 30;
        const count = wrong ? "wrong" : "n";
        const total = db.q(`SELECT coalesce(sum(${count}), 0) AS n FROM tally WHERE user = ? AND kind = 'sessions'`).get(id).n;
        const out = [];
        let pass = skip;
        for (const t of db.q(`SELECT id, ${count} AS n FROM tally WHERE user = ? AND kind = 'sessions' AND ${count} > 0 ORDER BY last DESC, id`).iterate(id)) {
          if (pass >= t.n) {
            pass -= t.n;
            continue;
          }
          const doc = parse(db.q("SELECT body FROM docs WHERE user = ? AND kind = 'sessions' AND id = ?").get(id, t.id)?.body);
          const all = (doc?.hands || []).filter((a) => !wrong || isWrong(a)).reverse();
          for (const a of all.slice(pass)) if (out.length < size) out.push({ ...(a && typeof a === "object" ? a : {}), mode: text(doc.mode, 40) });
          pass = 0;
          if (out.length >= size) break;
        }
        return { hands: out, total, more: skip + out.length < total };
      },
      /** The latest runs as they are, for the leaks, which the app itself works out from them. */
      runs(id) {
        if (!one(id)) return null;
        const out = [];
        let size = 0;
        let more = false;
        for (const t of db.q("SELECT id FROM tally WHERE user = ? AND kind = 'sessions' ORDER BY last DESC, id").iterate(id)) {
          const { body } = db.q("SELECT body FROM docs WHERE user = ? AND kind = 'sessions' AND id = ?").get(id, t.id);
          if (out.length && size + body.length > 3 * 1024 * 1024) {
            more = true;
            break;
          }
          out.push(body);
          size += body.length;
        }
        return `{"more":${more},"runs":[${out.join(",")}]}`;
      },
      chats(id, skip) {
        if (!one(id)) return null;
        const size = 20;
        const all = db.q(`SELECT t.id, t.n, t.last AS at, json_extract(d.body, '$.title') AS title FROM tally t JOIN docs d ON d.user = t.user AND d.kind = t.kind AND d.id = t.id
          WHERE t.user = ? AND t.kind = 'chats' ORDER BY t.last DESC, t.id LIMIT ${size + 1} OFFSET ?`).all(id, skip);
        return { chats: all.slice(0, size).map((c) => ({ ...c, title: text(c.title, 200) })), more: all.length > size };
      },
      chat(id, chat) {
        if (!one(id) || typeof chat !== "string") return null;
        const doc = parse(db.q("SELECT body FROM docs WHERE user = ? AND kind = 'chats' AND id = ?").get(id, chat)?.body);
        if (!doc || doc.gone === true) return null;
        return { title: text(doc.title, 200), at: doc.at, turns: (Array.isArray(doc.turns) ? doc.turns : []).map((t) => ({ role: t?.role === "user" ? "user" : "assistant", text: text(t?.text, 1e6) })) };
      },
      /** Switch access off or on, or set this person's own limit (null: the usual one). The people's own data is never touched. */
      change(id, { off, limit }) {
        const r = one(id);
        if (!r) return null;
        if (off !== undefined) {
          if (off && isOwner(r)) return { refused: "An owner cannot be switched off here." };
          db.q("UPDATE users SET off = ? WHERE id = ?").run(off ? 1 : 0, id);
        }
        if (limit !== undefined) db.q("UPDATE users SET dollars = ? WHERE id = ?").run(limit, id);
        return row(one(id));
      },
    },
  };
}
