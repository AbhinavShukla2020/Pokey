// The app's own rules for one player, without a page: what is dealt, what is remembered for later, what the plan says.
// SURE_ONLY=1 is a player who has not asked for all spots (web/js/trust.js); POOL must then be dealt that way too.
// WEB=<folder>/web/js/ tests another copy of the app, for a comparison of before and after.
import "../core/dom.mjs";
import { install, nested } from "../core/shim.mjs";
import { listed } from "../flops/listed.mjs";

globalThis.pokeyAllSpots = !process.env.SURE_ONLY;
nested.helpers = false;
install();
listed(); // the usual pots are in the list of solved flops
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const DAY = 864e5;
export async function loadApp(where = process.env.WEB || new URL("../../web/js/", import.meta.url)) {
  const base = new URL(String(where).startsWith("/") ? `file://${where}/` : where);
  const load = (f) => import(new URL(f, base));
  const [L, K, Y, D, P, T, R] = [await load("leaks.js"), await load("skills.js"), await load("daily.js"), await load("drills.js"), await load("tutor-plan.js"), await load("tutor-topics.js"), await load("review-cards.js").catch(() => null)];
  const X = await load("mix.js").catch(() => null);
  const [E, Q] = [await load("retest.js").catch(() => null), await load("patterns.js").catch(() => null)];

  /* missed ideas: review-cards.js, or before it was split off the same rules from practice.js */
  const STEPS = [1, 3, 7, 16, 35];
  const oldNext = (was, a, score, now) => {
    const next = (box) => now + STEPS[box] * DAY - DAY / 6;
    if (score < 60 || (score < 100 && was)) return { attempt: was?.attempt || a, box: 0, due: next(0), seen: (was?.seen || 0) + 1 };
    if (!was || was.due > now) return was;
    const box = (was.box || 0) + 1;
    return box >= STEPS.length ? null : { attempt: was.attempt, box, due: next(box), seen: (was.seen || 0) + 1 };
  };
  const next = R ? (was, a, score, now) => R.nextCard(was, a, score, now).card : oldNext;
  const due = (cards, now, x) => {
    const l = [...cards.values()].filter((c) => c.due <= now && (globalThis.pokeyAllSpots || !D.isSure || D.isSure(c.attempt)));
    return R ? R.inOrder(l, now, x) : l.sort((a, b) => a.due - b.due);
  };

  /** One player's app. Everything it keeps is in here. */
  return function app() {
    let plan = null;
    const known = (x) => ({ analysis: L.analyse(x.sessions), sessions: x.sessions, lessons: x.lessons, now: x.now, due: due(x.cards, x.now).length, drills: new Set(x.drills.map((d) => d.id)), byName: D.byName ? new Set(D.byName().map((d) => d.id)) : null });
    const lessons = {};
    const plans = [];
    const mix = X?.dealer?.();
    const seen = [];
    return {
      /** Endless as mix.js deals it, with every drill ready. Versions before its dealer() had the same share after the flop and nothing set aside. */
      next(pr, recent, drills) {
        const [pre, post] = [drills.filter((d) => !d.street), drills.filter((d) => d.street)];
        if (!X) return D.choose(pr, recent, drills);
        if (mix) {
          const d = mix.wantsPost(pr) ? mix.after(pr, post) : mix.before(pr, pre);
          mix.note(d);
          return d;
        }
        const need = (l) => l.reduce((t, s) => t + (pr.street[s]?.need ?? 0.18), 0) / l.length;
        const a = Math.min(0.75, Math.max(0.6, 0.6 + 0.4 * (need([1, 2, 3]) - need([0]))));
        const have = seen.length ? seen.slice(-12).filter(Boolean).length / Math.min(12, seen.length) : 0;
        const d = D.choose(pr, recent, Math.random() < a + 1.5 * (a - have) ? post : pre);
        seen.push(d.street > 0);
        return d;
      },
      /** The switch in Practice: every spot, or only those the solver is sure of. */
      allSpots(on) {
        globalThis.pokeyAllSpots = on;
        D.offer();
      },
      /** Ids of the weaknesses the app says have got better: by the daily count, or by a re-test. */
      gains(sessions, analysis) {
        if (!P.gains || !plan) return [];
        const all = E && L.flatten(sessions);
        return [...new Set([...P.gains(plan, { sessions, analysis }).map((g) => g.id), ...(E ? P.focusesOf(plan).filter((f) => E.resultsOf(f, all, sessions).some((r) => r.better)).map((f) => f.id) : [])])];
      },
      /** The re-test on offer: what to deal, or null. */
      retest(sessions, now) {
        if (!E || !plan) return null;
        const all = L.flatten(sessions);
        const f = P.focusesOf(plan).find((y) => (process.env.SWEEP || !E.resultsOf(y, all, sessions).some((q) => q.better)) && E.dueFor(y, all, sessions, now).ready);
        const x = f && { ...Q.finding(f.id), drills: E.layout(f.id).drills };
        return x ? { id: f.id, at: f.at, drills: x.drills, worth: (h) => E.worth(x, h), spots: +process.env.SPOTS || E.SPOTS, other: x.area ? 0 : +process.env.OTHER || E.OTHER } : null;
      },
      L, K, T, P, E, DRILLS: D.DRILLS, drill: D.drill, choose: D.choose, tuned: D.tuned, analyse: L.analyse, plans, due,
      get plan() { return plan; },
      profile(sessions, found) {
        const pr = D.profile(sessions, found);
        return Object.assign(pr, { found });
      },
      remember(cards, id, a, score, now, p) {
        const k = id || D.cardId(a);
        const was = cards.get(k);
        const c = next(was, a, score, now);
        if (!c) cards.delete(k);
        else if (c !== was) cards.set(k, { ...c, id: k, p: was?.p || p, ...(was?.used && { used: was.used }) });
      },
      /** What happens when the player opens the app: the plan is looked at, then today's session is made. */
      today({ sessions, cards, now, day, drills, random }) {
        const x = known({ sessions, cards, now, lessons, drills });
        // The player does the parts of a plan that leave no hands behind within four days, and asks for the next when all is done.
        if (plan && now - plan.made > 4 * DAY) {
          for (const s of plan.steps) if (s.kind === "lesson") lessons[s.lesson] = now;
          plan.ticked = { ...plan.ticked, study: now, quiz: now };
        }
        const reason = plan && P.outdated(plan, x);
        const p = plan && P.progress(plan, x);
        const done = p && p.done === p.of;
        if (!plan || reason || done) {
          plan = P.nextPlan(plan, x, reason || "", !!done);
          plans.push({ day, n: x.analysis.hands, topic: plan.topic, leak: plan.leak, why: plan.why, note: plan.note });
        }
        const pr = Object.assign(D.profile(sessions, x.analysis), { found: x.analysis });
        const focus = plan.steps.find((s) => s.kind === "drill")?.drill || T.topic(plan.topic).drills[0];
        const list = due(cards, now, x.analysis);
        return { ...Y.plan({ ...pr, focus }, list, drills, D.ALIKE, { random }), pr, analysis: x.analysis, progress: P.progress(plan, x), waiting: list.length };
      },
    };
  };
}
