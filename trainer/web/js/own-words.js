// The player's own words without Claude. Only plain statements are matched to a reason that the solver's data can check; anything with a
// "not", an "if" or a doubt in it, and anything that could mean two things, is left alone. Better no verdict than one on words misread.
//
//   sortWords(text, ids) -> [{id: reason id | null, q: the player's words}]   ids: what can be checked here, catalogue(d, i)
const PLAIN = [
  ["protect", /\bprotect(?:ing|ion)?(?: (?:my|the) (?:hand|pair|top pair|two pair|set))?(?:$| (?:from|against) )/],
  ["worse-call", /\bworse (?:hands? )?(?:will |can |may |might )?calls?\b|\b(?:bet|betting|raise|raising) for value\b|\bvalue (?:bet|raise)\b/],
  ["better-fold", /\bbetter (?:hands? )?(?:will |can |may |might )?folds?\b|\bfolds? out better\b/],
  ["ahead", /\b(?:i am|i'm|im) (?:probably |usually |mostly )?ahead\b|\bi (?:probably |usually )?have the best hand\b/],
  ["behind", /\b(?:i am|i'm|im) (?:probably |usually |mostly )?(?:behind|beat|beaten)\b/],
  ["draw", /\b(?:i have|i've got|i got|my) (?:a |an |the )?(?:nut )?(?:flush |straight |open.ended |gutshot )?draw\b/],
  ["price", /\bgood (?:price|odds|pot odds)\b/],
  ["price-bad", /\b(?:bad|poor) (?:price|odds|pot odds)\b|\btoo expensive\b/],
  ["free", /\bfree card\b/],
  ["position", /\b(?:i am|i'm|im) in position\b|\bi have position\b/],
];
const HEDGED = /\b(?:not|no|never|none|nobody|if|unless|but|maybe|though|although|without|or|instead|they|he|she|villain|cannot)\b|n't|\?/;

export function sortWords(text, ids) {
  const out = [];
  for (const part of String(text).split(/[.,;!\n]+|\band\b/i)) {
    const q = part.trim().slice(0, 120);
    if (!/\p{L}/u.test(q)) continue;
    const s = q.toLowerCase().replace(/’/g, "'");
    const hit = HEDGED.test(s) ? [] : PLAIN.filter(([, re]) => re.test(s)).map(([id]) => id);
    const id = hit.length === 1 && ids.includes(hit[0]) ? hit[0] : null;
    if (id && out.some((x) => x.id === id)) continue;
    out.push({ id, q });
  }
  return out.slice(0, 3);
}
