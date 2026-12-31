"""Pairs for "Which is the better ...?" inside three drills: the rule and what was decided after the count are in ../HARD-MORE.md.
  python3 pick.py OPENS-MARKS.tsv PAIRS.json EQ.txt OUT.json     PAIRS.json and the equities EQ.txt are made by ../which-hand/count.py
Writes {open, three, big3: pairs as pick.py of which-hand writes them}; trainer/which-hand.mjs puts them into the app's file."""
import csv, itertools, collections, json, random, sys
R = '23456789TJQKA'; C = collections.Counter
hi = lambda h: R.index(h[0]); lo = lambda h: R.index(h[1]); pr = lambda h: len(h) == 2; su = lambda h: h[2:] == 's'; hg = lambda h: hi(h) * 13 + lo(h)
num = lambda h: hi(h) * 13 + lo(h) if pr(h) or su(h) else lo(h) * 13 + hi(h)
eq = [l.split() for l in open(sys.argv[3])][7]
PLAYERS = {'high': hg, 'sum': lambda h: hi(h) + lo(h), 'pair': lambda h: (pr(h), hg(h)), 'ace': lambda h: (pr(h) or hi(h) == 12, su(h), hg(h)), 'suited': lambda h: (su(h) or pr(h), hg(h)),
           'pretty': lambda h: (2 * pr(h) + su(h) + (hi(h) - lo(h) == 1) + (lo(h) >= 8), hg(h)), 'strength': lambda h: float(eq[num(h)])}
ROWS = {'utg': '8, 7: LJ; 6: UTG', 'hj': 'HJ', 'co': 'CO', 'btn': 'BTN'}
FAR = 0.6  # a larger difference between two opens is no question for anybody: such a pair does not count as a hard one

def opens(path):
    rows = list(csv.DictReader([l for l in open(path) if l[0] != '#'], delimiter='\t')); out = []
    for spot, name in ROWS.items():
        t = {r['hand']: r for r in rows if r['seat'] == name}; assert len(t) == 169
        v = lambda h, c='value_bb': float(t[h][c])
        for x, y in itertools.combinations(t, 2):
            if 'fold' in (t[x]['mark'], t[y]['mark']): continue
            d = [v(x, c) - v(y, c) for c in ('value_bb', 'value_bb_check', 'chart_own_value_bb')]; e = v(x, 'error_bb') + v(y, 'error_bb')
            if abs(d[0]) < .1 or abs(d[0]) <= 1.4 * e or any(q * d[0] <= 0 for q in d): continue
            w, l = (x, y) if d[0] > 0 else (y, x)
            off = w[:2] + 'o'; cause = 'suited' if su(w) and not su(l) and not pr(l) and v(w) - v(off) >= abs(d[0]) / 2 and v(w) - v(off) > 1.4 * (v(w, 'error_bb') + v(off, 'error_bb')) else ''
            out.append(dict(spot=spot, w=w, l=l, d=abs(d[0]), e=e, cause=cause))
    return out

def choose(found, seed, far=99):
    """Hard pairs and as many easier ones, every player right in 40 to 60% of those it picks in."""
    by = collections.defaultdict(list)
    for x in found:
        x['votes'] = {p: (f(x['w']) > f(x['l'])) - (f(x['w']) < f(x['l'])) for p, f in PLAYERS.items()}; x['wrong'] = sum(v < 0 for v in x['votes'].values()); by[frozenset((x['w'], x['l']))].append(x)
    by = {k: l for k, l in by.items() if len({x['w'] for x in l}) == 1}  # one that turns round with the spot has its place in "Which is the better call?"
    late = {'utg': 0, 'hj': 0, 'co': 1, 'btn': 2}; tell = random.Random(seed); hard, easy = [], []
    for k, l in by.items():
        (hard if l[0]['wrong'] >= 4 and min(x['d'] for x in l) <= far else easy).append(l)
    for l in (hard, easy): tell.shuffle(l)
    hard.sort(key=lambda l: (min(late.get(x['spot'], 0) for x in l), -l[0]['wrong']))
    easy.sort(key=lambda l: min(x['d'] for x in l) > 1)
    hands = lambda l: (l[0]['w'], l[0]['l'])
    def few(l, most, n):
        out = []
        for x in l:
            if len(out) < most and all(n[h] < 6 for h in hands(x)): n.update(hands(x)); out.append(x)
        return out
    size = min(len(few(hard, 999, C())), len(few(easy, 999, C())))
    for most in range(size, 19, -4):
        n, m = C(), C(); A, B = few(hard, most, n), few(easy, most, m); t = {p: [0, 0] for p in PLAYERS}
        def put(l, s, c):
            for p, v in l[0]['votes'].items():
                if v: t[p][v < 0] += s
            for h in hands(l): c[h] += s
        for l in A + B:
            put(l, 1, C())
        off = lambda: sum(max(0, abs(a / (a + b) - .5) - .09) for a, b in t.values()); at = off(); inA, inB = {id(x) for x in A}, {id(x) for x in B}
        sa, sb = [x for x in hard if id(x) not in inA], [x for x in easy if id(x) not in inB]
        for k in range(60000):
            if not at: break
            L, sp, c = (A, sa, n) if k % 2 and sa else (B, sb, m)
            if not sp: continue
            i, j = tell.randrange(len(L)), tell.randrange(len(sp)); x, y = L[i], sp[j]
            if x[0]['votes'] == y[0]['votes']: continue
            put(x, -1, c); put(y, 1, c); new = off()
            if new <= at and all(c[h] <= 6 for h in hands(y)): L[i], sp[j], at = y, x, new
            else: put(y, -1, c); put(x, 1, c)
        if not at: return A, B, {p: round(a / (a + b), 2) for p, (a, b) in t.items()}
    return None

if __name__ == '__main__':
    calls = [x for x in json.load(open(sys.argv[2])) if x['marks'][1] != 'fold']; three = lambda s: s.endswith('3') and '-3' not in s; had = {}
    if len(sys.argv) > 5: had = {(s[0], frozenset(p['h'])): s[3] for p in json.load(open(sys.argv[5]))['pairs'] for s in p['s']}
    out = {}
    for part, found in (('open', opens(sys.argv[1])), ('three', [x for x in calls if three(x['spot'])]), ('big3', [x for x in calls if x['spot'].endswith('-3')])):
        r = choose(found, 3, FAR if part == 'open' else 99)
        if not r: print(part, 'no mix keeps to 40 to 60% with 20 hard pairs'); continue
        A, B, share = r; key = lambda h: (-hi(h), -lo(h), h)
        out[part] = [dict(kind=k, hands=sorted((l[0]['w'], l[0]['l']), key=key), spots=[[x['spot'], x['w'], x['d'], x.get('cause') or had.get((x['spot'], frozenset((x['w'], x['l']))), '')] for x in l]) for k, L in (('hard', A), ('easy', B)) for l in L]
        print(part, 'hard', len(A), 'easier', len(B), share, C(x['spot'] for l in A for x in l)); print('  HARD', ' '.join(f"{l[0]['w']}>{l[0]['l']}" for l in A)); print('  EASY', ' '.join(f"{l[0]['w']}>{l[0]['l']}" for l in B))
    json.dump(out, open(sys.argv[4], 'w'))
