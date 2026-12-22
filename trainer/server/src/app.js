// The whole server as one function, so tests can run it on any port with a pretend Claude.
import http from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import { openDb } from "./db.js";
import { hashPassword, checkPassword, sessions, sameText } from "./auth.js";
import { docs, DocError } from "./docs.js";
import { statics } from "./static.js";
import { tutor, TutorError } from "./tutor.js";
import { Limiter, ipKey } from "./limits.js";

class HttpError extends Error {
  constructor(status, message, code, retry) {
    super(message);
    this.status = status;
    this.code = code;
    this.retry = retry;
  }
}

const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "manifest-src 'self'",
  // The service worker fetches the fonts itself to keep them for offline use.
  "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");

const WRONG = "That email and password do not match an account.";
const SLOW = "Too many tries. Wait a few minutes and try again.";

/** Names that cannot be pointed here by a stranger: addresses, localhost and home-network names. */
export const isLocalName = (h) => /^(\d+\.){3}\d+$/.test(h) || h.startsWith("[") || /^[a-z0-9-]+$/i.test(h) || /\.(localhost|local)$/i.test(h);

export async function createApp(cfg, { claude } = {}) {
  const db = openDb(cfg.dbFile || path.join(cfg.dataDir, "pokey.db"));
  const store = docs(db, cfg);
  const seats = sessions(db, cfg.sessionDays);
  const files = statics(cfg.webDir);
  let hinted = false;
  const coach = tutor(db, cfg.tutor, claude);
  const lim = Object.fromEntries(Object.entries(cfg.limits).map(([k, v]) => [k, new Limiter(v)]));
  // Checked when an email is unknown, so that answer takes as long as a wrong password.
  const decoy = await hashPassword(crypto.randomBytes(16).toString("hex"));

  const isSecure = (req) => cfg.publicOrigin.startsWith("https:") || req.headers["x-forwarded-proto"]?.split(",")[0].trim() === "https";
  const ipOf = (req) => {
    // The last entry is the one our own proxy added; earlier ones are whatever the caller claimed.
    const f = cfg.trustProxy && req.headers["x-forwarded-for"]?.split(",").pop().trim();
    return ipKey(f || req.socket.remoteAddress);
  };
  const allow = (l, key) => {
    const wait = l.take(key);
    if (wait) throw new HttpError(429, SLOW, "rate_limited", wait);
  };

  /** A page on another site can make a browser post here with the player's cookie. Its Origin gives it away. */
  function sameSite(req) {
    const origin = req.headers.origin;
    if (cfg.publicOrigin && origin === cfg.publicOrigin) return true;
    try {
      const host = (cfg.trustProxy && req.headers["x-forwarded-host"]) || req.headers.host;
      // Someone else's domain can be pointed at this machine, and then both headers agree. So a
      // domain name only counts when the owner has named it.
      if (!cfg.trustProxy && !isLocalName(new URL("http://" + host).hostname)) {
        if (!hinted) console.warn(`Refused a request for ${JSON.stringify(host)}. If that is this server's address, set PUBLIC_ORIGIN (see the README).`);
        hinted = true;
        return false;
      }
      if (!origin) return req.headers["sec-fetch-site"] === "same-origin";
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  async function readJson(req, max) {
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) throw new HttpError(415, "Send JSON.", "bad_type");
    const big = () => new HttpError(413, "That is too large.", "too_large");
    if (+req.headers["content-length"] > max) throw big();
    const parts = [];
    let n = 0;
    for await (const c of req) {
      if ((n += c.length) > max) throw big();
      parts.push(c);
    }
    let v;
    try {
      v = JSON.parse(Buffer.concat(parts).toString("utf8"));
    } catch {
      throw new HttpError(400, "That is not valid JSON.", "bad_json");
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "That is not valid JSON.", "bad_json");
    return v;
  }

  const json = (res, status, v, headers) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
    res.end(typeof v === "string" ? v : JSON.stringify(v));
  };
  const person = (u) => ({ id: u.id, email: u.email });
  const email = (v) => {
    const e = typeof v === "string" ? v.normalize("NFKC").trim().toLowerCase() : "";
    return e.length <= 254 && /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$/.test(e) ? e : null;
  };
  const newPassword = (v) => {
    if (typeof v !== "string" || v.length < 10) throw new HttpError(400, "Use at least 10 characters for the password.", "weak_password");
    if (v.length > 200) throw new HttpError(400, "That password is too long.", "weak_password");
    return v;
  };
  const AUTH_BODY = 8 * 1024;

  /** Confirm the password of someone already signed in, before a change that matters. */
  async function confirm(user, pw) {
    const key = "signed-in " + user.id;
    allow(lim.loginPerAccount, key);
    const row = db.q("SELECT pw FROM users WHERE id = ?").get(user.id);
    if (typeof pw !== "string" || pw.length > 200 || !row || !(await checkPassword(pw, row.pw))) throw new HttpError(403, "That password is not right.", "wrong_password");
    lim.loginPerAccount.clear(key);
    return row.pw;
  }

  /** Sent by a tab that still holds someone else's history after a change of account. */
  function sameUser(req, user) {
    const meant = req.headers["x-pokey-user"];
    if (meant && meant !== user.id) throw new HttpError(409, "Another account is signed in now.", "other_account");
  }

  const reading = new Map(); // user -> sync answers on their way out
  const GET = {
    me: ({ res, user }) => json(res, 200, { user: user && person(user), tutor: coach.ready(), signups: cfg.signups }),
    sync: ({ req, res, user, url }) => {
      sameUser(req, user);
      allow(lim.syncPerUser, user.id);
      const since = Number(url.searchParams.get("since") || 0);
      if (!Number.isSafeInteger(since) || since < 0) throw new HttpError(400, "That is not a sync position.", "bad_since");
      // Each answer can be megabytes, held in memory until it has been read.
      const n = reading.get(user.id) || 0;
      if (n >= 8) throw new HttpError(429, SLOW, "rate_limited", 5);
      reading.set(user.id, n + 1);
      res.once("close", () => {
        const left = reading.get(user.id) - 1;
        left ? reading.set(user.id, left) : reading.delete(user.id);
      });
      json(res, 200, store.since(user.id, since));
    },
  };

  const POST = {
    async signup({ req, res, secure, ip }) {
      const b = await readJson(req, AUTH_BODY);
      if (cfg.signups === "closed") throw new HttpError(403, "New accounts are closed on this server.", "signups_closed");
      allow(lim.authPerIp, ip);
      if (cfg.signups === "invite" && !cfg.inviteCodes.filter((c) => sameText(c, typeof b.invite === "string" ? b.invite.trim() : "")).length) {
        throw new HttpError(403, "That invite code is not right.", "bad_invite");
      }
      const mail = email(b.email);
      if (!mail) throw new HttpError(400, "Enter a full email address.", "bad_email");
      const pw = newPassword(b.password);
      allow(lim.signupPerIp, ip);
      const hash = await hashPassword(pw);
      const id = crypto.randomUUID();
      const made = db.q("INSERT INTO users (id, email, pw, created) VALUES (?,?,?,?) ON CONFLICT (email) DO NOTHING").run(id, mail, hash, Date.now());
      if (!made.changes) throw new HttpError(409, "An account cannot be made with that email. If it is yours, sign in instead.", "email_unavailable");
      json(res, 200, { user: { id, email: mail } }, { "Set-Cookie": seats.start(id, secure) });
    },

    async login({ req, res, secure, ip, user }) {
      const b = await readJson(req, AUTH_BODY);
      allow(lim.authPerIp, ip);
      const mail = email(b.email);
      const pw = typeof b.password === "string" && b.password.length <= 200 ? b.password : "";
      // Counted before checking, so many tries at once cannot slip past.
      const key = `${mail} ${ip}`;
      if (mail) {
        allow(lim.loginPerAccount, key);
        allow(lim.loginPerEmail, mail);
      }
      const row = mail && db.q("SELECT id, email, pw FROM users WHERE email = ?").get(mail);
      const ok = await checkPassword(pw, row ? row.pw : decoy);
      // Checking takes a moment; the password may have been changed or the account deleted meanwhile.
      const still = row && db.q("SELECT pw FROM users WHERE id = ?").get(row.id)?.pw === row.pw;
      if (!ok || !still) throw new HttpError(401, WRONG, "wrong_login");
      lim.loginPerAccount.clear(key);
      if (user) seats.end(user.hash);
      json(res, 200, { user: person(row) }, { "Set-Cookie": seats.start(row.id, secure) });
    },

    logout({ res, secure, user }) {
      if (user) seats.end(user.hash);
      json(res, 200, { ok: true }, { "Set-Cookie": seats.clearCookie(secure) });
    },

    async password({ req, res, secure, user }) {
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      const pw = newPassword(b.next);
      const old = await confirm(user, b.current);
      const hash = await hashPassword(pw);
      // Hashing takes a moment. If the password was changed or reset meanwhile, that one stands.
      if (!db.q("UPDATE users SET pw = ? WHERE id = ? AND pw = ?").run(hash, user.id, old).changes) throw new HttpError(403, "That password is not right.", "wrong_password");
      // Anyone else holding a session is signed out; this device gets a new one.
      seats.endAll(user.id);
      json(res, 200, { ok: true }, { "Set-Cookie": seats.start(user.id, secure) });
    },

    async "delete-account"({ req, res, secure, user }) {
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      await confirm(user, b.password);
      db.q("DELETE FROM users WHERE id = ?").run(user.id); // sessions, documents and usage go with it
      db.q("PRAGMA wal_checkpoint(TRUNCATE)").get(); // or they would stay readable in the write-ahead file
      json(res, 200, { ok: true }, { "Set-Cookie": seats.clearCookie(secure) });
    },

    async doc({ req, res, user }) {
      allow(lim.docPerUser, user.id);
      const b = await readJson(req, cfg.maxDocBytes + 1024);
      sameUser(req, user);
      json(res, 200, { ok: true, ...store.put(user.id, b.kind, b.id, b.doc) });
    },

    async tutor({ req, res, user }) {
      if (!coach.ready()) throw new HttpError(503, "The tutor is not set up on this server.", "no_key");
      allow(lim.tutorPerUser, user.id);
      const b = await readJson(req, cfg.tutor.maxBodyBytes).catch((e) => {
        throw e.status === 413 ? new HttpError(413, "This chat has grown too long.", "prompt_too_large") : e;
      });
      await coach.answer(user.id, b, res);
    },
  };
  const PUBLIC = new Set(["me", "signup", "login", "logout"]);

  async function api(req, res, url, name) {
    const table = req.method === "GET" ? GET : req.method === "POST" ? POST : null;
    if (!table) throw new HttpError(405, "Not allowed.", "bad_method");
    if (!Object.hasOwn(table, name)) throw new HttpError(404, "There is nothing here.", "not_found");
    if (req.method === "POST" && !sameSite(req)) throw new HttpError(403, "That request came from another site.", "bad_origin");
    const secure = isSecure(req);
    const user = seats.read(req, secure);
    if (!user && !PUBLIC.has(name)) throw new HttpError(401, "Sign in first.", "signed_out");
    if (user?.renew) res.setHeader("Set-Cookie", user.renew);
    await table[name]({ req, res, url, user, secure, ip: ipOf(req) });
  }

  async function handle(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    if (isSecure(req)) res.setHeader("Strict-Transport-Security", "max-age=31536000");
    try {
      // Only the raw path counts: new URL() would quietly resolve "..", so it is used for the query alone.
      const raw = req.url.split("?")[0];
      if (raw.startsWith("/api/")) return await api(req, res, new URL(req.url, "http://x"), raw.slice(5));
      if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Not allowed.", "bad_method");
      if (raw === "/healthz") return json(res, 200, { ok: !!db.q("SELECT 1 AS x").get() });
      if (raw === "/precache.json") return json(res, 200, await files.precache());
      if (await files.serve(req, res, raw)) return;
      throw new HttpError(404, "There is nothing here.", "not_found");
    } catch (e) {
      const known = e instanceof HttpError || e instanceof DocError || e instanceof TutorError;
      if (!known && !req.destroyed) console.error("request failed:", req.method, req.url.split("?")[0], e);
      if (res.headersSent) return res.destroy();
      // An unread body would otherwise be taken for the next request on this connection.
      if (!req.complete) res.setHeader("Connection", "close");
      json(res, known ? e.status : 500, { error: known ? e.message : "Something went wrong on the server.", code: known ? e.code : "server_error" }, e.retry ? { "Retry-After": e.retry } : {});
    }
  }

  const server = http.createServer((req, res) => void handle(req, res));
  server.headersTimeout = 20e3;
  server.requestTimeout = 60e3;
  // Someone who stops reading holds memory. A tutor answer sends a sign of life every 15 seconds.
  server.timeout = 90e3;
  const sweeper = setInterval(() => Object.values(lim).forEach((l) => l.sweep()), 60e3);
  sweeper.unref();
  return {
    server, db, cfg, coach,
    close: () => new Promise((done) => {
      clearInterval(sweeper);
      server.close(() => (db.close(), done()));
      server.closeIdleConnections();
      setTimeout(() => server.closeAllConnections(), 5000).unref();
    }),
  };
}
