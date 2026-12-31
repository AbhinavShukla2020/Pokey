// SQLite, through the module built into Node. One process owns the file.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { tallyOf } from "./tally.js";

export function openDb(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // Only this user may read a new database, even in a folder that was already there. SQLite's side files follow.
  if (file !== ":memory:") fs.closeSync(fs.openSync(file, "a", 0o600));
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, pw TEXT NOT NULL, created INTEGER NOT NULL,
      seq INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0, ndocs INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      hash BLOB PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created INTEGER NOT NULL, renewed INTEGER NOT NULL, expires INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user);
    CREATE TABLE IF NOT EXISTS docs (
      user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, seq INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY (user, kind, id)
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS docs_seq ON docs(user, seq);
    CREATE TABLE IF NOT EXISTS usage (
      user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      day TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user, day)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS spent (day TEXT PRIMARY KEY, tokens INTEGER NOT NULL DEFAULT 0) STRICT;
    -- What each practice run and chat adds up to, so that the owner's page need not read them all.
    CREATE TABLE IF NOT EXISTS tally (
      user TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
      n INTEGER NOT NULL, graded INTEGER NOT NULL, good INTEGER NOT NULL, wrong INTEGER NOT NULL, last INTEGER NOT NULL,
      PRIMARY KEY (user, kind, id), FOREIGN KEY (user, kind, id) REFERENCES docs(user, kind, id) ON DELETE CASCADE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS tally_last ON tally(user, kind, last);
    -- "Challenge a friend": ten hands from one player to another, and what each of the two answered. All of it goes with either account.
    CREATE TABLE IF NOT EXISTS challenges (
      id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, receiver TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('asked', 'on', 'no')), CHECK (sender <> receiver)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS challenges_sender ON challenges(sender);
    CREATE INDEX IF NOT EXISTS challenges_receiver ON challenges(receiver);
    CREATE TABLE IF NOT EXISTS challenge_answers (
      challenge TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      picks TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (challenge, user)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS challenge_answers_user ON challenge_answers(user);
    -- The daily challenge: what each player answered to the ten hands of a day. ten: which hands they were (the id of web/js/challenge.js).
    CREATE TABLE IF NOT EXISTS daily_answers (
      day TEXT NOT NULL, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ten TEXT NOT NULL, picks TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (day, user)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS daily_answers_user ON daily_answers(user);
    CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    -- Somebody whose access was switched off and who then deleted the account: only fingerprints, so that they cannot come straight back.
    CREATE TABLE IF NOT EXISTS barred (email TEXT PRIMARY KEY, google TEXT, at INTEGER NOT NULL) STRICT;
    -- What somebody who deleted their account had used of today's tutor share, and the limit the owner had set for them. Only a fingerprint
    -- of the address, so that deleting and joining again does not start a new share.
    CREATE TABLE IF NOT EXISTS carried (who TEXT PRIMARY KEY, day TEXT NOT NULL, requests INTEGER NOT NULL, tokens INTEGER NOT NULL, dollars REAL) STRICT;
  `);
  // Columns that came later. An account from before gets the default; pw is empty for one that only signs in with Google.
  const add = (table, columns) => {
    const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [name, type] of Object.entries(columns)) if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  };
  add("users", {
    google: "TEXT", // Google's lasting number for the person (sub)
    google_email: "TEXT", // the address Google last vouched for
    name: "TEXT",
    accepted: "INTEGER", // when they agreed that the owner can see what they do
    notice: "INTEGER NOT NULL DEFAULT 1", // which text of the notice they agreed to last (NOTICE in people.js)
    off: "INTEGER NOT NULL DEFAULT 0",
    made_owner: "INTEGER NOT NULL DEFAULT 0", // set only by src/owner.js on the server itself
    dollars: "REAL", // this person's own limit for the tutor, per day
    seen: "INTEGER",
  });
  add("usage", { questions: "INTEGER NOT NULL DEFAULT 0" });
  add("sessions", { proved: "INTEGER NOT NULL DEFAULT 0" }); // when Google last vouched for the person in this session
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google) WHERE google IS NOT NULL");
  if (!db.prepare("SELECT 1 FROM settings WHERE name = 'tallied' AND value = '4'").get()) {
    const put = db.prepare("INSERT OR REPLACE INTO tally (user, kind, id, n, graded, good, wrong, last) VALUES (?,?,?,?,?,?,?,?)");
    db.exec("BEGIN IMMEDIATE");
    for (const r of db.prepare("SELECT user, kind, id, at, body FROM docs WHERE kind IN ('sessions', 'chats')").iterate()) {
      const t = tallyOf(r.kind, JSON.parse(r.body));
      if (t) put.run(r.user, r.kind, r.id, t.n, t.graded, t.good, t.wrong, t.last);
    }
    db.exec("INSERT OR REPLACE INTO settings (name, value) VALUES ('tallied', '4')");
    db.exec("COMMIT");
  }
  const cache = new Map();
  /** Prepared statement for this text, made once. */
  const q = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = db.prepare(sql)));
    return s;
  };
  /** Run fn as one write; any error undoes all of it. */
  const tx = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const v = fn();
      db.exec("COMMIT");
      return v;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  return { q, tx, close: () => db.close() };
}
