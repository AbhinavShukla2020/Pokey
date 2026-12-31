// Signing in with Google: OpenID Connect, authorization code flow with PKCE, state and nonce.
//   https://developers.google.com/identity/openid-connect/openid-connect
// The browser only ever carries the one-time code. This server trades it for an ID token and checks that token itself.
// Nothing but the reason of a failure is ever logged: no code, no token, no address.
import crypto from "node:crypto";

const HOUR = 3600e3;
const MINUTES = 10; // how long a sign-in may take from the button to the end
export const random = () => crypto.randomBytes(32).toString("base64url");
export const hash = (s) => crypto.createHash("sha256").update(s).digest("base64url");
const same = (a, b) => typeof a === "string" && typeof b === "string" && crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());

export class GoogleError extends Error {}
const no = (why) => new GoogleError(why);

export const FLOW = "pokey_google";

/** Sign-ins under way, in memory: a restart only means pressing the button again. Each belongs to one browser by its cookie. */
export function flows({ max = 5000 } = {}) {
  const all = new Map(); // hash of the cookie -> what is known so far
  const sweep = () => {
    for (const [k, f] of all) if (f.until <= Date.now()) all.delete(k);
  };
  const cookie = (v, secure, age) => `${FLOW}=${v}; Path=/api/google; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`;
  const keyOf = (req) => {
    const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${FLOW}=([\\w-]{43})(?:;|$)`));
    return m && hash(m[1]);
  };
  return {
    /** Keep something for this browser and return the cookie that finds it again. */
    begin(data, secure) {
      if (all.size >= max) sweep();
      if (all.size >= max) all.delete(all.keys().next().value);
      const token = random();
      all.set(hash(token), { ...data, until: Date.now() + MINUTES * 60e3 });
      return cookie(token, secure, MINUTES * 60);
    },
    read(req) {
      const f = all.get(keyOf(req));
      return f && f.until > Date.now() ? f : null;
    },
    /** Read and forget: nothing here works twice. */
    take(req) {
      const f = this.read(req);
      all.delete(keyOf(req));
      return f;
    },
    /** The same without a cookie, for the iPhone app: a code it brings back itself. Read once, right or wrong. */
    put(data, ms) {
      if (all.size >= max) sweep();
      if (all.size >= max) all.delete(all.keys().next().value);
      const token = random();
      all.set(hash(token), { ...data, until: Date.now() + ms });
      return token;
    },
    pull(token) {
      const k = typeof token === "string" ? hash(token) : "";
      const f = all.get(k);
      all.delete(k);
      return f && f.until > Date.now() ? f : null;
    },
    clearCookie: (secure) => cookie("", secure, 0),
    sweep,
  };
}

export function google(cfg, { fetch = globalThis.fetch } = {}) {
  const { id, secret, issuer, redirect } = cfg;
  const safe = (u) => typeof u === "string" && (u.startsWith("https://") || u.startsWith(issuer + "/")); // the tests' own issuer is on http

  async function ask(url, opt) {
    let r;
    try {
      r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10000), ...opt });
    } catch {
      throw no("unreachable");
    }
    if (!r.ok) {
      r.body?.cancel().catch(() => {});
      throw no("answered " + r.status);
    }
    const v = await r.json().catch(() => null);
    if (!v || typeof v !== "object") throw no("answer not readable");
    const age = +(r.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 0;
    return { v, until: Date.now() + Math.min(24 * HOUR, Math.max(5 * 60e3, age * 1000)) };
  }

  let about; // Google's own description of its addresses
  async function discover() {
    if (!(about?.until > Date.now())) {
      const d = await ask(issuer + "/.well-known/openid-configuration");
      if (d.v.issuer !== issuer || ![d.v.authorization_endpoint, d.v.token_endpoint, d.v.jwks_uri].every(safe)) throw no("description does not fit");
      about = d;
    }
    return about.v;
  }

  let keys;
  let asked = 0;
  async function keyFor(kid) {
    const find = () => keys?.v.keys?.find?.((k) => k.kid === kid && k.kty === "RSA" && (!k.use || k.use === "sig") && (!k.alg || k.alg === "RS256"));
    // Google changes its keys now and then. A made-up key number must not make us ask every time.
    if (!(keys?.until > Date.now()) || (!find() && Date.now() - asked > 60e3)) {
      asked = Date.now();
      keys = await ask((await discover()).jwks_uri);
    }
    const k = find();
    if (!k) throw no("unknown key");
    return crypto.createPublicKey({ key: k, format: "jwk" });
  }

  /** The person a token speaks for: {sub, email, name}. Throws unless everything about it is right. */
  async function verify(token, nonce, now = Date.now()) {
    if (typeof token !== "string" || token.length > 16384) throw no("no token");
    const parts = token.split(".");
    if (parts.length !== 3 || !parts.every((p) => /^[\w-]+$/.test(p))) throw no("token malformed");
    let head, c;
    try {
      [head, c] = parts.slice(0, 2).map((p) => JSON.parse(Buffer.from(p, "base64url").toString("utf8")));
    } catch {
      throw no("token malformed");
    }
    // Only the one way Google signs: a token must not choose how it is checked.
    if (head?.alg !== "RS256" || typeof head.kid !== "string" || !c || typeof c !== "object") throw no("token of another kind");
    const good = crypto.verify("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1]), await keyFor(head.kid), Buffer.from(parts[2], "base64url"));
    if (!good) throw no("signature wrong");
    if (c.iss !== issuer && c.iss !== issuer.replace(/^https:\/\//, "")) throw no("issuer wrong");
    if (c.aud !== id || (c.azp !== undefined && c.azp !== id)) throw no("made for another app");
    if (!Number.isFinite(c.exp) || c.exp * 1000 <= now) throw no("token expired");
    if (!Number.isFinite(c.iat) || c.iat * 1000 > now + 5 * 60e3) throw no("token from the future");
    if (!nonce || !same(c.nonce, nonce)) throw no("nonce wrong");
    if (typeof c.sub !== "string" || !c.sub || c.sub.length > 255) throw no("no person named");
    return { sub: c.sub, email: typeof c.email === "string" ? c.email : "", verified: c.email_verified === true, name: typeof c.name === "string" ? c.name.replace(/\s+/g, " ").trim().slice(0, 80) : "" };
  }

  return {
    verify,
    /** Where to send the browser, and what to remember until it comes back. */
    async start() {
      const d = await discover();
      const f = { state: random(), nonce: random(), verifier: random() };
      const u = new URL(d.authorization_endpoint);
      for (const [k, v] of Object.entries({
        client_id: id, response_type: "code", scope: "openid email profile", redirect_uri: redirect, state: f.state, nonce: f.nonce,
        code_challenge: hash(f.verifier), code_challenge_method: "S256", prompt: "select_account",
      })) u.searchParams.set(k, v);
      return { url: u.href, flow: f };
    },
    /** Trade the code that came back for the person it stands for. */
    async finish(flow, { state, code }) {
      if (!flow?.state || !same(state, flow.state)) throw no("state wrong");
      if (typeof code !== "string" || !code || code.length > 2048) throw no("no code");
      const { v } = await ask((await discover()).token_endpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code", code_verifier: flow.verifier }).toString(),
      });
      return verify(v.id_token, flow.nonce);
    },
  };
}
