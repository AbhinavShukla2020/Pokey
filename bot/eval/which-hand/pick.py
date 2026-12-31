"""What the drill deals, by "Decided after the count" in ../WHICH-HAND.md.   python3 pick.py, in the folder where count.py ran. Writes picked.json; trainer/which-hand.mjs makes the app's file of it."""
import collections, itertools, json, os, random, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE + '/..')
import threebet_pots as T
R = T.R; C = collections.Counter; size = C(T.CL); key = lambda x: frozenset((x['w'], x['l'])); bet3 = lambda s: s.endswith('3') and not s.endswith('-3')
hi = lambda h: R.index(h[0]); lo = lambda h: R.index(h[1]); num = lambda h: hi(h) * 13 + lo(h) if len(h) == 2 or h[2] == 's' else lo(h) * 13 + hi(h)
found = [x for x in json.load(open('pairs.json')) if not x['spot'].endswith('-2.5')]
good = [x for x in found if x['marks'][1] != 'fold']; P = list(found[0]['votes']); by = collections.defaultdict(list); [by[key(x)].append(x) for x in good]

# ---------- causes ----------
if not os.path.exists('each.txt'):
    subprocess.run(['clang', '-O3', '-o', 'each', HERE + '/each.c', '-lpthread'], check=True); subprocess.run(['./each', 'each.txt', '4000'], check=True)
E = [list(map(float, l.split())) for l in open('each.txt')]; ranges = {}
def against(h, sp):
    """(equity against all the range, against it without the hands that dominate h)"""
    q = sp if bet3(sp) else sp.split('-')[0]
    if q not in ranges: ranges[q] = dict(zip(T.CL, map(float, open(f'q-{q}.txt'))))
    a = [0, 0, 0, 0]
    for g, p in ranges[q].items():
        if not p: continue
        e, n = E[num(h)][2 * num(g):2 * num(g) + 2]; k = p * n; a[0] += k * e; a[1] += k; x, y = hi(g), lo(g); i, j = hi(h), lo(h)
        bad = False if len(h) == 2 else x in (i, j) if len(g) == 2 else (x == i and y > j) or x == j or y == i or (y == j and x > i)
        if not bad: a[2] += k * e; a[3] += k
    return a[0] / a[1], a[2] / a[3]
POT = {'btn-bb3': 20.5, 'btn-sb3': 21, 'co-btn3': 16.5}
pot = lambda s: POT.get(s) or 2 * float(s.split('-')[1]) + .5
lead = {(x['spot'], x['w'], x['l']): x['d'] for x in found}
def cause(x):
    w, l, s, d = x['w'], x['l'], x['spot'], x['d']; cost = [(b - a) * pot(s) for a, b in (against(h, s) for h in (w, l))]
    if cost[1] - cost[0] >= d / 2: return 'dominated'
    if w[2:] == 's' and l[2:] != 's' and lead.get((s, w, w[:2] + 'o'), 0) >= d / 2: return 'suited'
    return ''

# ---------- the pairs ----------
def limit(l, most, n):
    for x in l:
        if all(n[h] < most for h in key(x)): n.update(key(x)); yield x
top = lambda l: max(l, key=lambda x: (x['wrong'], x['d'] / x['e']))
win = collections.defaultdict(lambda: collections.defaultdict(set)); [win[key(x)][bet3(x['spot'])].add(x['w']) for x in found]
turned = {k for k, v in win.items() if len(v) == 2 and len(v[0]) == len(v[1]) == 1 and v[0] != v[1]}
for k, v in win.items():  # turned round in some other way: neither hard nor easy as a pair, and the rule has no place for it
    if k not in turned and len(set.union(*v.values())) > 1: by.pop(k, 0); print('left out, turns round otherwise:', sorted(k), [(x['spot'], x['w']) for x in found if key(x) == k])
fails = lambda t: max(abs(a / (a + b) - .5) for a, b in t.values()) > .095  # 40 to 60%, with a little room
order = sorted((top(l) for k, l in by.items() if l[0]['wrong'] >= 4 and k not in turned), key=lambda x: (x['wrong'], x['d'] / x['e']), reverse=True); worth = lambda x: sum(x['v'])
ugly = [x for x in order if x['votes']['pretty'] <= 0]; nice = sorted((x for x in order if x['votes']['pretty'] > 0), key=worth, reverse=True)  # of the many where the prettier hand is right the most valuable hands stay
pool = [top(l) for k, l in by.items() if l[0]['wrong'] < 4 and k not in turned]; random.seed(1); random.shuffle(pool); pool.sort(key=lambda x: -(x['wrong'] > 0))
def mixed(most):
    n = C(); hard = list(limit(ugly, 6, n)); hard += itertools.islice(limit(nice, 6, n), most)
    n = C(); mix = []; easy = collections.defaultdict(list); [easy[tuple(x['votes'].values())].append(x) for x in pool]; t = {p: [sum(x['votes'][p] > 0 for x in hard), sum(x['votes'][p] < 0 for x in hard)] for p in P}
    for _ in hard:
        first = {k: x for k, l in easy.items() if (x := next((x for x in l if all(n[h] < 6 for h in key(x))), None))}
        k = min(first, key=lambda k: sum(abs((t[p][0] + (v > 0)) / (sum(t[p]) + (v != 0)) - .5) ** 6 for p, v in zip(P, k))); x = first[k]; easy[k].remove(x); mix.append(x); n.update(key(x))
        for p, v in zip(P, k): t[p][0] += v > 0; t[p][1] += v < 0
    # then pairs, hard ones for hard ones and easier for easier ones, change places with others for as long as that brings the shares nearer
    full = 6; m = C(h for x in hard for h in key(x)); chosen = {id(x) for x in hard}; spare = [x for x in order if id(x) not in chosen]
    off = lambda: sum(max(0, abs(a / (a + b) - .5) - .09) for a, b in t.values()); rest = [x for l in easy.values() for x in l]; at = off(); tell = random.Random(2)
    def put(x, s, n):
        for p in P: t[p][0] += s * (x['votes'][p] > 0); t[p][1] += s * (x['votes'][p] < 0)
        for h in key(x): n[h] += s
    for k in range(40000):
        if not at: break
        A, B, c = (hard, spare, m) if k % 2 else (mix, rest, n); i, j = tell.randrange(len(A)), tell.randrange(len(B)); x, y = A[i], B[j]
        if x['votes'] == y['votes']: continue
        put(x, -1, c); put(y, 1, c); new = off()
        if new <= at and all(c[h] <= full for h in key(y)): A[i], B[j], at = y, x, new
        else: put(y, -1, c); put(x, 1, c)
    return hard, mix, t
most = next(m for m in range(180, -1, -20) if not fails(mixed(m)[2])); hard, mix, t = mixed(most); print('hard ones where the prettier hand is right:', most)
spots = lambda k, l: [[x['spot'], x['w'], x['d'], cause(x), int(x['wrong'] >= 4)] for x in l]
out = [dict(kind=kind, hands=sorted(key(x), key=lambda h: (-hi(h), -lo(h), h)), spots=spots(key(x), by[key(x)])) for kind, l in (('hard', hard), ('easy', mix)) for x in l]
out += [dict(kind='turned', hands=sorted(k, key=lambda h: (-hi(h), -lo(h), h)), spots=spots(k, [x for x in found if key(x) == k])) for k in sorted(turned, key=sorted)]
json.dump(out, open('picked.json', 'w'))
print('hard pairs with no clear fold:', sum(l[0]['wrong'] >= 4 for l in by.values()), '| hard', len(hard), 'easier', len(mix), 'turned', len(turned))
print('simple players right:', {p: round(a / (a + b), 2) for p, (a, b) in t.items()}, '| hard ones alone:', {p: round(sum(x['votes'][p] > 0 for x in hard) / sum(x['votes'][p] != 0 for x in hard), 2) for p in P})
print('lessons', C(x['lesson'] for x in hard)); print('easier, wrong players', C(x['wrong'] for x in mix)); print('spots', C(s[0] for x in out for s in x['spots'])); print('causes', {k: C(s[3] for x in out if x['kind'] == k for s in x['spots']) for k in ('hard', 'easy', 'turned')})
print('called dominated by the cards: cause shown', C(cause(x) for x in hard if x['lesson'] == 'dominated'), '; called suited:', C(cause(x) for x in hard if x['lesson'] == 'suited'))
for x in out:
    if x['kind'] == 'turned': print(x)
print(' '.join(f"{x['w']}>{x['l']}" for x in hard)); print('EASY', ' '.join(f"{x['w']}>{x['l']}" for x in mix))
