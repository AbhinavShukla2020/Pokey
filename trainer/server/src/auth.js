// Passwords and sessions. The database never holds a password or a usable session token.
import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);
const COST = { N: 2 ** 15, r: 8, p: 3 };
const mem = ({ N, r }) => 256 * N * r;

export async function hashPassword(pw, cost = COST) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw.normalize("NFKC"), salt, 32, { ...cost, maxmem: mem(cost) });
  return ["scrypt", cost.N, cost.r, cost.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

/** Is this the password? An account without one (it signs in with Google) has an empty `stored`, which nothing matches. */
export async function checkPassword(pw, stored) {
  if (!stored) return false;
  const [, N, r, p, salt, key] = stored.split("$");
  const want = Buffer.from(key, "base64url");
  const cost = { N: +N, r: +r, p: +p };
  const got = await scrypt(pw.normalize("NFKC"), Buffer.from(salt, "base64url"), want.length, { ...cost, maxmem: mem(cost) });
  return crypto.timingSafeEqual(got, want);
}

export const digest = (s) => crypto.createHash("sha256").update(s).digest();
export const sameText = (a, b) => crypto.timingSafeEqual(digest(String(a)), digest(String(b)));

const DAY = 86400e3;
export const COOKIE = "pokey_session";

export function sessions(db, days) {
  const cookie = (token, secure, maxAge) =>
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
  return {
    /** Start a session and return its cookie. */
    start(user, secure, proved = 0) {
      const token = crypto.randomBytes(32).toString("base64url");
      const now = Date.now();
      db.q("DELETE FROM sessions WHERE expires < ?").run(now);
      db.q("INSERT INTO sessions (hash, user, created, renewed, expires, proved) VALUES (?,?,?,?,?,?)").run(digest(token), user, now, now, now + days * DAY, proved);
      return cookie(token, secure, days * 86400);
    },
    /** Who a request belongs to, with a fresh cookie when the old one is a day old. */
    read(req, secure) {
      const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`));
      if (!m) return null;
      const hash = digest(m[1]);
      const now = Date.now();
      const row = db.q("SELECT s.renewed, s.proved, u.* FROM sessions s JOIN users u ON u.id = s.user WHERE s.hash = ? AND s.expires > ?").get(hash, now);
      if (!row) return null;
      let renew;
      if (now - row.renewed > DAY) {
        db.q("UPDATE sessions SET renewed = ?, expires = ? WHERE hash = ?").run(now, now + days * DAY, hash);
        renew = cookie(m[1], secure, days * 86400);
      }
      const { pw, ...user } = row;
      return { ...user, hasPassword: !!pw, hash, renew };
    },
    end: (hash) => db.q("DELETE FROM sessions WHERE hash = ?").run(hash),
    endAll: (user) => db.q("DELETE FROM sessions WHERE user = ?").run(user),
    clearCookie: (secure) => cookie("", secure, 0),
  };
}
