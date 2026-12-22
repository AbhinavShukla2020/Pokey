// Every statement of the course as single sentences: [{lesson, at, text}]. `at` says where it stands.
const cut = (t) => t.split(/(?<=[.?!])["”]?\s+(?=["A-Z0-9*])/).map((x) => x.trim()).filter(Boolean);
export function sentences(lessons) {
  const out = [];
  for (const l of lessons) {
    const add = (at, t) => t && cut(t).forEach((text) => out.push({ lesson: l.id, at, text }));
    for (const b of l.body) {
      if (typeof b === "string") add("text", b);
      else if (b.intro) add("intro", b.intro);
    }
    for (const c of l.checks) if (!c.solver) out.push({ lesson: l.id, at: "question", text: `${c.q} ${c.a[c.ok]}. ${c.why}` });
    for (const f of l.facts) add("fact", f);
  }
  return out;
}
