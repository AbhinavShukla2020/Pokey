// The whole server as one function, so tests can run it on any port with a pretend Claude.
import http from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { openDb } from "./db.js";
import { hashPassword, checkPassword, sessions, sameText } from "./auth.js";
import { docs, DocError } from "./docs.js";
import { statics } from "./static.js";
import { tutor, TutorError } from "./tutor.js";
import { Limiter, ipKey } from "./limits.js";
import { hasGoogle } from "./config.js";
import { GoogleError, flows, google, hash } from "./google.js";
import { NOTICE, people } from "./people.js";
import { challenges, ChallengeError } from "./challenges.js";
import { daily } from "./daily.js";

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
  const files = statics(cfg.webDir, cfg.packDir);
  let hinted = false;
  const coach = tutor(db, cfg.tutor, claude);
  const duels = challenges(db, NOTICE);
  const tens = daily(db, NOTICE);
  const folk = people(db, cfg, coach, duels, tens);
  const goog = hasGoogle(cfg) ? google(cfg.google) : null;
  const flow = flows();
  const lim = Object.fromEntries(Object.entries(cfg.limits).map(([k, v]) => [k, new Limiter(v)]));
  // Checked when an email is unknown, so that answer takes as long as a wrong password.
  const decoy = await hashPassword(crypto.randomBytes(16).toString("hex"));

  const isSecure = (req) => cfg.publicOrigin.startsWith("https:") || req.headers["x-forwarded-proto"]?.split(",")[0].trim() === "https";
  const ipOf = (req) => {
    // The last entry is the one our own proxy added; earlier ones are whatever the caller claimed.
    const named = cfg.clientIpHeader && req.headers[cfg.clientIpHeader];
    if (typeof named === "string" && named) return ipKey(named.trim());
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
  const userOf = (id) => {
    const { pw, ...u } = db.q("SELECT * FROM users WHERE id = ?").get(id);
    return { ...u, hasPassword: !!pw };
  };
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
    // An account without a password proves itself with Google instead, just before.
    if (!user.hasPassword) {
      if (Date.now() - user.proved > 10 * 60e3) throw new HttpError(403, "Confirm with Google first.", "prove_first");
      return "";
    }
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

  const skipOf = (url) => {
    const n = Number(url.searchParams.get("skip") || 0);
    if (!Number.isSafeInteger(n) || n < 0) throw new HttpError(400, "That is not a place in the list.", "bad_skip");
    return n;
  };
  const found = (res, v) => {
    if (!v) throw new HttpError(404, "There is nobody like that here.", "not_found");
    json(res, 200, v);
  };
  const usd = (v, most) => {
    if (typeof v !== "number" || !(v >= 0 && v <= most)) throw new HttpError(400, `Give an amount from 0 to ${most} dollars.`, "bad_amount");
    return Math.round(v * 100) / 100;
  };
  const codeFits = (code) => cfg.inviteCodes.filter((c) => sameText(c, typeof code === "string" ? code.trim() : "")).length > 0;
  /** Nobody gets an account without having been told who can see what they do. */
  const agreed = (b) => {
    if (folk.notice && b.accept !== true) throw new HttpError(400, "Read who can see what you do here, and agree to it first.", "notice");
    return folk.notice ? Date.now() : null;
  };

  /** Each of these can be megabytes held in memory, so one person has only a few under way. Counted until the answer has been read. */
  const under = new Map();
  function oneMore(what, user, res) {
    const key = what + " " + user.id;
    const n = under.get(key) || 0;
    if (n >= cfg.atOnce[what]) throw new HttpError(429, SLOW, "rate_limited", 5);
    under.set(key, n + 1);
    res.once("close", () => {
      const left = under.get(key) - 1;
      left ? under.set(key, left) : under.delete(key);
    });
  }
  const FULL = "This site has as many accounts as it can hold. Ask the person who runs it.";
  const APP = "pokey-signin://done"; // only the sheet the app itself has opened listens for this
  const handed = flows();
  const away = (res, to, cookies = []) => {
    res.setHeader("Set-Cookie", cookies);
    res.writeHead(303, { Location: to, "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" }).end();
  };
  /** What follows from Google's word on who this is: {how, cookies}. `prove`: the account that has to be confirmed. */
  function settle(who, { prove, user, secure }) {
    const say = (how, ...cookies) => ({ how, cookies });
    const mail = email(who.email);
    // An address that only looks like somebody else's once it is tidied up is not theirs.
    if (!who.verified || !mail || mail !== who.email.trim().toLowerCase()) return say("unverified");
    const known = db.q("SELECT id FROM users WHERE google = ?").get(who.sub);
    if (prove) {
      if (!user || user.id !== prove || known?.id !== user.id) return say("other");
      db.q("UPDATE sessions SET proved = ? WHERE hash = ?").run(Date.now(), user.hash);
      return say("proved");
    }
    if (known) {
      db.q("UPDATE users SET google_email = ?, name = ? WHERE id = ?").run(mail, who.name || null, known.id);
      if (user) seats.end(user.hash);
      return say("", seats.start(known.id, secure, Date.now()));
    }
    // Somebody new. Nothing is stored until they have read the notice and said yes, or shown the password of the account that has this address.
    const named = cfg.ownerEmails.includes(mail);
    if (folk.isBarred(mail, who.sub)) return say("closed");
    const there = db.q("SELECT id, google FROM users WHERE email = ?").get(mail);
    if (there?.google) return say("taken");
    if (there) return say("link", flow.begin({ kind: "link", who: { ...who, email: mail }, to: there.id }, secure));
    const free = named || cfg.allowEmails.includes(mail) || cfg.signups === "open";
    if (!named && (cfg.signups === "closed" || (cfg.signups === "list" && !free))) return say("closed");
    if (folk.isFull() && !named) return say("full");
    return say("join", flow.begin({ kind: "join", who: { ...who, email: mail }, invite: !free }, secure));
  }

  const GET = {
    me: ({ res, user }) => json(res, 200, {
      user: user && folk.me(user), tutor: coach.ready(), signups: cfg.signups, required: cfg.requireAccount, google: !!goog, googleApp: !!goog && cfg.google.app, notice: folk.notice,
      ...(folk.isOwner(user) && { tutorWhy: coach.ready() ? "" : coach.trouble()?.why }),
    }),
    export: async ({ res, user }) => {
      allow(lim.exportPerUser, user.id);
      oneMore("export", user, res);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="pokey-my-data.json"' });
      await pipeline(Readable.from(folk.export(user)), res).catch((e) => {
        if (!res.destroyed) throw e; // else they stopped reading
      });
    },
    /**
     * The iPhone app signs in through the phone's own browser sheet, because Google refuses web views inside apps. That sheet has other cookies than
     * the app, so the sign-in ends with a code that is good once and for two minutes, and only together with a secret that never left the app
     * (`challenge` is its SHA-256, as in PKCE). The app turns it in at POST google/app.
     *
     * The secret ties the end to whoever began, so a code that is caught on the way is worthless, and nobody can slip the app a sign-in of theirs.
     * It does not say WHO began: another app on the phone could do all of this with a secret of its own, and has the account if the person then picks
     * it at Google. Only an https way back, tied to the app by Apple, would stop that. So all of it is off unless IPHONE_SIGNIN is set.
     */
    "google/app": async ({ req, res, url, secure, ip }) => {
      if (!cfg.google.app) throw new HttpError(404, "There is nothing here.", "not_found");
      // The app opens this address by itself. A link, a picture or a script on some page must not: it would replace a sign-in under way in this browser and use up its tries.
      if (!["none", undefined].includes(req.headers["sec-fetch-site"])) throw new HttpError(403, "Start this from the Pokey app.", "bad_origin");
      const challenge = url.searchParams.get("challenge") || "";
      if (!/^[\w-]{43}$/.test(challenge)) throw new HttpError(400, "Start this from the Pokey app.", "bad_request");
      if (!goog) return away(res, APP + "?signin=failed");
      if (lim.authPerIp.take(ip)) return away(res, APP + "?signin=busy");
      let s;
      try {
        s = await goog.start();
      } catch (e) {
        if (!(e instanceof GoogleError)) throw e;
        console.warn("Google sign-in not started:", e.message);
        return away(res, APP + "?signin=failed");
      }
      away(res, s.url, [flow.begin({ ...s.flow, app: challenge }, secure)]);
    },
    "google/callback": async ({ req, res, url, user, secure, ip }) => {
      const f = flow.take(req);
      const over = flow.clearCookie(secure);
      // Always back to our own front page, or to the app that began it: where to is never taken from the address.
      const back = (how, cookies = []) => away(res, f?.app ? APP + "?signin=" + how : how ? "/?signin=" + how : "/", [over, ...cookies]);
      if (!goog) return back("failed");
      if (lim.authPerIp.take(ip)) return back("busy");
      if (url.searchParams.get("error") && f) return back(url.searchParams.get("error") === "access_denied" ? "cancelled" : "failed");
      let who;
      try {
        who = await goog.finish(f, { state: url.searchParams.get("state"), code: url.searchParams.get("code") });
      } catch (e) {
        if (!(e instanceof GoogleError)) throw e;
        console.warn("Google sign-in refused:", e.message);
        return back(!f ? "expired" : "failed");
      }
      if (f.app) return away(res, APP + "?code=" + handed.put({ who, app: f.app }, 2 * 60e3), [over]);
      const { how, cookies } = settle(who, { prove: f.prove, user, secure });
      back(how, cookies);
    },
    /** What this browser still has to do to finish signing in with Google. */
    "google/pending": ({ req, res }) => {
      const f = flow.read(req);
      json(res, 200, f?.kind ? { kind: f.kind, email: f.who.email, invite: !!f.invite } : { kind: null });
    },
    "owner/people": ({ res, url }) => json(res, 200, folk.owner.list(skipOf(url))),
    "owner/person": ({ res, url }) => found(res, folk.owner.one(url.searchParams.get("id"))),
    "owner/hands": ({ res, url }) => found(res, folk.owner.hands(url.searchParams.get("id"), skipOf(url), url.searchParams.get("only") === "wrong")),
    "owner/runs": ({ res, url }) => found(res, folk.owner.runs(url.searchParams.get("id"))),
    "owner/chats": ({ res, url }) => found(res, folk.owner.chats(url.searchParams.get("id"), skipOf(url))),
    "owner/chat": ({ res, url }) => found(res, folk.owner.chat(url.searchParams.get("id"), url.searchParams.get("chat"))),
    /** Who can be challenged, and the challenges this player is part of. */
    challenges: ({ req, res, user }) => {
      sameUser(req, user);
      allow(lim.challengePerUser, user.id);
      json(res, 200, { on: folk.notice, people: folk.notice ? duels.people(user.id) : [], list: duels.list(user.id) });
    },
    /** The daily challenge of ?day=YYYY-MM-DD: the others' answers once this player's own are in. */
    daily: ({ req, res, user, url }) => {
      sameUser(req, user);
      allow(lim.challengePerUser, user.id);
      const x = tens.look(user.id, url.searchParams.get("day"));
      json(res, 200, folk.notice ? { on: true, ...x } : { on: false });
    },
    sync: ({ req, res, user, url }) => {
      sameUser(req, user);
      allow(lim.syncPerUser, user.id);
      const since = Number(url.searchParams.get("since") || 0);
      if (!Number.isSafeInteger(since) || since < 0) throw new HttpError(400, "That is not a sync position.", "bad_since");
      oneMore("sync", user, res);
      json(res, 200, store.since(user.id, since));
    },
  };

  const POST = {
    async signup({ req, res, secure, ip, user }) {
      const b = await readJson(req, AUTH_BODY);
      if (cfg.signups === "closed") throw new HttpError(403, "New accounts are closed on this server.", "signups_closed");
      allow(lim.authPerIp, ip);
      if (cfg.signups === "list") throw new HttpError(403, "New accounts here are made with Google.", "google_only");
      if (cfg.signups === "invite" && !codeFits(b.invite)) {
        throw new HttpError(403, "That invite code is not right.", "bad_invite");
      }
      const mail = email(b.email);
      if (!mail) throw new HttpError(400, "Enter a full email address.", "bad_email");
      // Whoever is expected with Google proves the address there. Otherwise anybody with the code could take it first and keep them out.
      if (goog && (cfg.ownerEmails.includes(mail) || cfg.allowEmails.includes(mail))) throw new HttpError(403, "That address signs in with Google here. Use Continue with Google.", "google_only");
      const pw = newPassword(b.password);
      const yes = agreed(b);
      if (folk.isFull()) throw new HttpError(403, FULL, "full");
      if (folk.isBarred(mail)) throw new HttpError(403, "New accounts are closed on this server.", "signups_closed");
      allow(lim.signupPerIp, ip);
      const hash = await hashPassword(pw);
      if (folk.isFull()) throw new HttpError(403, FULL, "full"); // others may have come in while this one was hashed
      const id = crypto.randomUUID();
      const made = db.q("INSERT INTO users (id, email, pw, created, accepted, notice) VALUES (?,?,?,?,?,?) ON CONFLICT (email) DO NOTHING").run(id, mail, hash, Date.now(), yes, NOTICE);
      if (!made.changes) throw new HttpError(409, "An account cannot be made with that email. If it is yours, sign in instead.", "email_unavailable");
      folk.welcome(id);
      if (user) seats.end(user.hash);
      json(res, 200, { user: folk.me(userOf(id)) }, { "Set-Cookie": seats.start(id, secure) });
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
      // An account that only has Google holds no password. It takes as long as the others, or the time would tell who has one.
      const ok = await checkPassword(pw, row?.pw || decoy);
      // Checking takes a moment; the password may have been changed or the account deleted meanwhile.
      const still = row && db.q("SELECT pw FROM users WHERE id = ?").get(row.id)?.pw === row.pw;
      if (!ok || !still) throw new HttpError(401, WRONG, "wrong_login");
      lim.loginPerAccount.clear(key);
      if (user) seats.end(user.hash);
      json(res, 200, { user: folk.me(userOf(row.id)) }, { "Set-Cookie": seats.start(row.id, secure) });
    },

    logout({ res, secure, user }) {
      if (user) seats.end(user.hash);
      json(res, 200, { ok: true }, { "Set-Cookie": seats.clearCookie(secure) });
    },

    /** For a lost or lent device: every sign-in of this account ends, and this browser gets a new one. */
    async "logout-others"({ req, res, secure, user }) {
      sameUser(req, user);
      seats.endAll(user.id);
      json(res, 200, { ok: true }, { "Set-Cookie": seats.start(user.id, secure, user.proved) });
    },

    async password({ req, res, secure, user }) {
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      const pw = newPassword(b.next);
      if (!user.hasPassword) throw new HttpError(400, "This account signs in with Google and has no password.", "no_password");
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
      folk.remove(user); // sessions, documents and usage go with it
      json(res, 200, { ok: true }, { "Set-Cookie": seats.clearCookie(secure) });
    },

    async doc({ req, res, user }) {
      allow(lim.docPerUser, user.id);
      oneMore("doc", user, res);
      const b = await readJson(req, cfg.maxDocBytes + 1024);
      sameUser(req, user);
      json(res, 200, { ok: true, ...store.put(user.id, b.kind, b.id, b.doc) });
    },

    async tutor({ req, res, user }) {
      allow(lim.tutorPerUser, user.id);
      oneMore("tutor", user, res);
      const b = await readJson(req, cfg.tutor.maxBodyBytes).catch((e) => {
        throw e.status === 413 ? new HttpError(413, "This chat has grown too long.", "prompt_too_large") : e;
      });
      const owner = folk.isOwner(user);
      await coach.answer({ id: user.id, dollars: user.dollars, owner }, b, res);
    },

    async accept({ req, res, user }) {
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      if (b.accept !== true) throw new HttpError(400, "Say yes or no.", "notice");
      folk.accept(user);
      json(res, 200, { user: folk.me(userOf(user.id)) });
    },

    /** The first step: where to go, with this browser marked so that only it can come back. `prove`: just to confirm who is signed in. */
    async "google/start"({ req, res, user, secure, ip }) {
      const b = await readJson(req, AUTH_BODY);
      if (!goog) throw new HttpError(404, "Google sign-in is not set up here.", "no_google");
      allow(lim.authPerIp, ip);
      if (b.prove && !user?.google) throw new HttpError(400, "This account does not sign in with Google.", "no_google");
      let s;
      try {
        s = await goog.start();
      } catch (e) {
        if (!(e instanceof GoogleError)) throw e;
        console.warn("Google sign-in not started:", e.message);
        throw new HttpError(502, "Google could not be reached. Try again in a moment.", "google_unreachable");
      }
      json(res, 200, { url: s.url }, { "Set-Cookie": flow.begin({ ...s.flow, ...(b.prove && { prove: user.id }) }, secure) });
    },
    /** The app brings the code back from the sheet, with the secret behind its challenge. From here on it is as if a browser had come back. */
    async "google/app"({ req, res, user, secure, ip }) {
      const b = await readJson(req, AUTH_BODY);
      if (!cfg.google.app) throw new HttpError(404, "There is nothing here.", "not_found");
      allow(lim.authPerIp, ip);
      const f = handed.pull(b.code);
      if (!f || typeof b.verifier !== "string" || !sameText(hash(b.verifier), f.app)) throw new HttpError(400, "That took too long. Press Continue with Google again.", "expired");
      if (b.prove && !user) throw new HttpError(401, "Sign in first.", "signed_out");
      const { how, cookies } = settle(f.who, { prove: b.prove && user.id, user, secure });
      json(res, 200, { signin: how }, { "Set-Cookie": cookies });
    },
    /** The last step for somebody new: they have read the notice and, where one is needed, have a code. */
    async "google/join"({ req, res, user, secure, ip }) {
      const b = await readJson(req, AUTH_BODY);
      allow(lim.authPerIp, ip);
      const f = flow.read(req);
      if (f?.kind !== "join") throw new HttpError(400, "That took too long. Press Continue with Google again.", "expired");
      const yes = agreed(b);
      if (f.invite && !codeFits(b.invite)) throw new HttpError(403, "That invite code is not right.", "bad_invite");
      allow(lim.signupPerIp, ip);
      if (folk.isFull() && !cfg.ownerEmails.includes(f.who.email)) throw new HttpError(403, FULL, "full");
      flow.take(req);
      const id = crypto.randomUUID();
      const made = db.q("INSERT INTO users (id, email, pw, created, accepted, notice, google, google_email, name) VALUES (?,?,'',?,?,?,?,?,?) ON CONFLICT DO NOTHING")
        .run(id, f.who.email, Date.now(), yes, NOTICE, f.who.sub, f.who.email, f.who.name || null);
      if (!made.changes) throw new HttpError(409, "That did not work. Press Continue with Google again.", "expired");
      folk.welcome(id);
      if (user) seats.end(user.hash);
      json(res, 200, { user: folk.me(userOf(id)) }, { "Set-Cookie": [flow.clearCookie(secure), seats.start(id, secure, Date.now())] });
    },
    /** An account with this address was here first. Its address was never checked, so only its password shows that both are one person. */
    async "google/link"({ req, res, user, secure, ip }) {
      const b = await readJson(req, AUTH_BODY);
      allow(lim.authPerIp, ip);
      const f = flow.read(req);
      if (f?.kind !== "link") throw new HttpError(400, "That took too long. Press Continue with Google again.", "expired");
      const key = `${f.who.email} ${ip}`;
      allow(lim.loginPerAccount, key);
      allow(lim.loginPerEmail, f.who.email);
      const row = db.q("SELECT pw FROM users WHERE id = ? AND google IS NULL").get(f.to);
      const ok = await checkPassword(typeof b.password === "string" && b.password.length <= 200 ? b.password : "", row?.pw || decoy);
      if (!ok || !row) throw new HttpError(403, "That password is not right.", "wrong_password");
      if (!flow.take(req)) throw new HttpError(400, "That took too long. Press Continue with Google again.", "expired");
      if (!db.q("UPDATE users SET google = ?, google_email = ?, name = ? WHERE id = ? AND pw = ? AND google IS NULL").run(f.who.sub, f.who.email, f.who.name || null, f.to, row.pw).changes) throw new HttpError(403, "That password is not right.", "wrong_password");
      lim.loginPerAccount.clear(key);
      if (user) seats.end(user.hash);
      json(res, 200, { user: folk.me(userOf(f.to)) }, { "Set-Cookie": [flow.clearCookie(secure), seats.start(f.to, secure, Date.now())] });
    },

    /** One thing done to a challenge: {do: "new", to, code} | {do: "accept" | "decline" | "remove", id} | {do: "answer", id, picks}. Gives the list as it is then. */
    async challenge({ req, res, user }) {
      allow(lim.challengePerUser, user.id);
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      // Without the notice nobody here has been told that others would see their name.
      if (!folk.notice) throw new HttpError(404, "There is nothing here.", "not_found");
      if (b.do === "new") allow(lim.newChallengePerUser, user.id);
      duels.act(user.id, b);
      json(res, 200, { list: duels.list(user.id) });
    },

    /** This player's answers to the ten hands of a day: {day, ten, picks}, `ten` being which hands they were. They cannot be changed. Gives what `daily` gives then. */
    async daily({ req, res, user }) {
      allow(lim.challengePerUser, user.id);
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      if (!folk.notice) throw new HttpError(404, "There is nothing here.", "not_found");
      json(res, 200, { on: true, ...db.tx(() => tens.answer(user.id, b)) });
    },

    async "owner/person"({ req, res, user }) {
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      if (b.off !== undefined && typeof b.off !== "boolean") throw new HttpError(400, "Say on or off.", "bad_request");
      const r = folk.owner.change(b.id, { off: b.off, limit: b.limit === undefined || b.limit === null ? b.limit : usd(b.limit, 100) });
      if (r?.refused) throw new HttpError(400, r.refused, "refused");
      found(res, r);
    },
    async "owner/limits"({ req, res, user }) {
      const b = await readJson(req, AUTH_BODY);
      sameUser(req, user);
      coach.setLimits({ ...(b.person !== undefined && { person: usd(b.person, 100) }), ...(b.total !== undefined && { total: usd(b.total, 500) }), ...(b.month !== undefined && { month: usd(b.month, 5000) }) });
      json(res, 200, { limits: coach.limits() });
    },
  };
  const PUBLIC = new Set(["me", "signup", "login", "logout", "google/start", "google/app", "google/callback", "google/pending", "google/join", "google/link"]);
  /** What somebody can still do who has not agreed to the notice or whose access is switched off: read their data, take it along, and go. */
  const ALWAYS = new Set([...PUBLIC, "accept", "export", "delete-account", "logout-others"]);
  /** The same question for the solver's files. */
  const stop = (user) => {
    if (!user) return new HttpError(401, "Sign in first.", "signed_out");
    const w = folk.waits(user);
    if (w === "off") return new HttpError(403, "Your access to this site has been switched off.", "switched_off");
    if (w === "notice") return new HttpError(403, "Read who can see what you do here, and agree to it first.", "notice");
    return null;
  };

  async function api(req, res, url, name) {
    const table = req.method === "GET" ? GET : req.method === "POST" ? POST : null;
    if (!table) throw new HttpError(405, "Not allowed.", "bad_method");
    if (!Object.hasOwn(table, name)) throw new HttpError(404, "There is nothing here.", "not_found");
    if (req.method === "POST" && !sameSite(req)) throw new HttpError(403, "That request came from another site.", "bad_origin");
    const secure = isSecure(req);
    const user = seats.read(req, secure);
    const no = !PUBLIC.has(name) && stop(user);
    if (no && (!user || !ALWAYS.has(name))) throw no;
    if (user && !no) folk.active(user);
    if (name.startsWith("owner/")) {
      // The same answer as for a page that does not exist, so that nobody learns that there is one.
      if (!folk.isOwner(user)) throw new HttpError(404, "There is nothing here.", "not_found");
      allow(lim.ownerPerUser, user.id);
    }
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
      const visitor = cfg.requireAccount && seats.read(req, isSecure(req));
      if (visitor?.renew) res.setHeader("Set-Cookie", visitor.renew);
      const no = cfg.requireAccount ? stop(visitor) : null;
      // The page's own hint to wait for `me` before it opens. It opens nothing: the server decides on every request.
      if (cfg.requireAccount && /^\/(index\.html)?$/.test(raw)) res.appendHeader("Set-Cookie", "pokey_door=1; Path=/; SameSite=Lax; Max-Age=31536000");
      const sent = await files.serve(req, res, raw, no ? false : cfg.requireAccount ? "account" : true);
      if (sent === "account") throw no;
      if (sent) return;
      throw new HttpError(404, "There is nothing here.", "not_found");
    } catch (e) {
      const known = e instanceof HttpError || e instanceof DocError || e instanceof TutorError || e instanceof ChallengeError;
      if (!known && !req.destroyed) console.error("request failed:", req.method, req.url.split("?")[0], e);
      if (res.headersSent) return res.destroy();
      // An unread body would otherwise be taken for the next request on this connection.
      if (!req.complete) res.setHeader("Connection", "close");
      const why = known && e.why && folk.isOwner(seats.read(req, isSecure(req))) ? { why: e.why } : {};
      json(res, known ? e.status : 500, { error: known ? e.message : "Something went wrong on the server.", code: known ? e.code : "server_error", ...why }, e.retry ? { "Retry-After": e.retry } : {});
    }
  }

  const server = http.createServer((req, res) => void handle(req, res));
  server.headersTimeout = 20e3;
  server.requestTimeout = 60e3;
  // Someone who stops reading holds memory. A tutor answer sends a sign of life every 15 seconds.
  server.timeout = 90e3;
  const sweeper = setInterval(() => (Object.values(lim).forEach((l) => l.sweep()), flow.sweep(), handed.sweep()), 60e3);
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
