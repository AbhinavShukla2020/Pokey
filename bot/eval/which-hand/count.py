"""Pairs of hands with a clear order, by the rule in ../WHICH-HAND.md.   OUT=<results of bb-sizes-app.py> RANGES=<raisers of bb_ranges.py> V3=<work folder of vs-threebet/redo.sh, FLOPS as there> python3 count.py
Writes pairs.json into the current folder, and prints the counts."""
import collections, itertools, json, math, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE + '/..', HERE + '/../vs-threebet']
import bb_calls as B, threebet_pots as T
OUT, RANGES, V3 = (os.environ[k] for k in ('OUT', 'RANGES', 'V3'))
R = T.R; hands = B.ALL; combos = collections.Counter(T.CL)
hi = lambda h: R.index(h[0]); lo = lambda h: R.index(h[1]); pair = lambda h: len(h) == 2; suited = lambda h: h[2:] == 's'
num = lambda h: hi(h) * 13 + lo(h) if pair(h) or suited(h) else lo(h) * 13 + hi(h)

# ---------- equities, and what the raisers hold ----------
rng = {}
for o in ('utg', 'hj', 'co', 'btn'): rng[o] = {l.split()[0]: float(l.split()[1]) for l in open(f'{RANGES}/{o}-chart.txt')}
for m in ('btn-bb3', 'btn-sb3', 'co-btn3'):
    w = [float(x) for x in open(f'{V3}/r-{m}-foe.txt')]; a = collections.defaultdict(float)
    for c, x in zip(T.CL, w): a[c] += x / combos[c]
    rng[m] = a
rng['any'] = {h: 1 for h in hands}
for n, r in rng.items(): open(f'q-{n}.txt', 'w').write('\n'.join('%.5f' % r[c] for c in T.CL))
subprocess.run(['clang', '-O3', '-o', 'quick', HERE + '/quick.c', '-lpthread'], check=True)
subprocess.run(['./quick', 'eq.txt', '20000'] + [f'q-{n}.txt' for n in rng], check=True)
EQ = {n: {h: float(l.split()[num(h)]) for h in hands} for n, l in zip(rng, open('eq.txt'))}
def beaten(h, r):
    """share of the range that holds one of the hand's ranks with a better card beside it, or a pair of one of them"""
    t = s = 0
    for g, p in r.items():
        k = p * combos[g]; t += k; a, b, x, y = hi(h), lo(h), hi(g), lo(g)
        if pair(h): bad = False
        elif pair(g): bad = x in (a, b)
        else: bad = (x == a and y > b) or (x == b) or (y == a) or (y == b and x > a)
        s += k * bad
    return s / t

# ---------- values: spot -> (values, raw values, error of a pair, moves of a pair) ----------
def leave(D):
    """{hand: [mean over all flops, then without each one]} of the correction, not pulled to a family"""
    fl = sorted(D); T.weigh([fl]); w = T.W[tuple(fl)]; o = {}
    for h in hands:
        n = [w[f] * D[f][0][h][1] for f in fl]; s = [w[f] * D[f][0][h][1] / D[f][0][h][0] * (D[f][0][h][2] - D[f][0][h][3]) if D[f][0][h][0] else 0 for f in fl]
        if not (N := sum(n)): continue  # never held at 2.5 bb: such a hand has no value of its own
        S = sum(s); o[h] = [S / N] + [(S - b) / (N - a) if N > a else S / N for a, b in zip(n, s)]
    return o
jack = lambda x, y: math.sqrt((len(x) - 2) / (len(x) - 1) * sum((a - b - m) ** 2 for a, b in zip(x[1:], y[1:]))) if (m := sum(a - b for a, b in zip(x[1:], y[1:])) / (len(x) - 1)) is not None else 0
import csv
SZ = {(r['size'], r['opener'].lower(), r['hand']): r for r in csv.DictReader([l for l in open(HERE + '/../bb-sizes-marks.tsv') if l[0] != '#'], delimiter='\t')}
LV = {(r['opener'].lower(), r['hand']): r for r in csv.DictReader([l for l in open(HERE + '/../bb-live-marks.tsv') if l[0] != '#'], delimiter='\t')}
spots = {}
for o in ('utg', 'hj', 'co', 'btn'):
    for z in ('2', '2.5', '3'):
        own = B.own([f'{OUT}/{z}/calls/{o}.txt'])[0]; J = leave(B.pots(f"{OUT}/{z if z == '2.5' else z + 'p3'}/a/s/{o}-c-*.txt")); rows = {}
        for h in hands:
            r = LV[o, h] if z == '2.5' else SZ[z, o, h]
            if r['mark'] == 'not solved' or h not in J or float(r['chart_3bet']) >= 50: continue
            v = float(r['call_value_bb']); mv = [(k, float(SZ[q, o, h][c]) - float(SZ[q, o, h]['call_value_bb'])) for q in (('2', '3') if z == '2.5' else (z,)) for k, c in (('raiser', 'other_raiser_bb'), ('pass', 'pass_before_bb'))]
            rows[h] = dict(v=v, raw=own[h][0] + J[h][0], own=own[h][0], se=own[h][1], j=J[h], mv=mv, mark=r['mark'], chart=[int(float(r[c])) for c in ('chart_fold', 'chart_call', 'chart_3bet')])
        spots[f'{o}-{z}'] = rows
def pair_bb(x, y):
    d = x['v'] - y['v']; mv = [(k, a - b) for (k, a), (_, b) in zip(x['mv'], y['mv'])]
    e = math.sqrt((2 * jack(x['j'], y['j'])) ** 2 + 4 * (x['se'] ** 2 + y['se'] ** 2) + sum(max(abs(m) for q, m in mv if q == k) ** 2 for k in ('raiser', 'pass')))
    return d, e, all(s * d > 0 for s in [x['raw'] - y['raw']] + [d + m for _, m in mv])
import measure as M, lib as L
os.chdir(V3) if os.path.isabs(V3) else None
W8 = json.load(open('weights.json')); chart = json.load(open('chart.json')); marks = json.load(open('marks.json'))
for q, m in enumerate(L.POTS):
    me, foe, cost = L.POTS[m]; fs = L.files(m); ks = sorted(fs); w = dict(zip(ks, W8[m])); fw = [float(x) for x in open(f'r-{m}-foe.txt')]
    Q = M.table('e2.txt', q); A = M.total(Q); X = [M.total(M.table('e2.txt', i)) for i in (3 + q, 6 + q)]; V = {k: M.values(fs[k], me, foe, fw) for k in ks}; hs = list(marks[m])
    full, b = M.average(V, Q, w, A, hs); part = [M.average(V, Q, {f: x for f, x in w.items() if f != g}, A, hs)[0] for g in w]; rows = {}; pot = L.load(fs[ks[0]])[0]['pot']
    for h in hs:
        s = b[M.fam(h)]; c = [100 * x for x in chart[m][h][:3]]
        assert abs(full[h][0] - cost - marks[m][h]['v']) < .002, (m, h, full[h][0] - cost, marks[m][h]['v'])
        if c[2] >= 50: continue
        rows[h] = dict(v=full[h][0] - cost, raw=full[h][1] - cost, j=[full[h][0]] + [p[h][0] for p in part], mv=[s[0] * (t[h][0] - A[h][0]) + s[1] * (t[h][1] - A[h][1]) for t in X], pot=pot, mark=marks[m][h]['mark'], chart=[round(x) for x in c])
    spots[m] = rows
os.chdir(os.environ.get('HERE_', os.path.dirname(os.path.abspath('eq.txt'))))
def pair_3(x, y):
    d = x['v'] - y['v']; mv = [a - b for a, b in zip(x['mv'], y['mv'])]
    return d, math.sqrt((2 * jack(x['j'], y['j'])) ** 2 + max(map(abs, mv)) ** 2 + (.02 * x['pot']) ** 2 + .03 ** 2), all(s * d > 0 for s in [x['raw'] - y['raw']] + [d + m for m in mv])

# ---------- the players ----------
high = lambda h: hi(h) * 13 + lo(h); st = lambda h: suited(h) or pair(h)
PLAYERS = {
    'high': high, 'sum': lambda h: hi(h) + lo(h), 'pair': lambda h: (pair(h), high(h)), 'ace': lambda h: (pair(h) or hi(h) == 12, suited(h), high(h)), 'suited': lambda h: (st(h), high(h)),
    'pretty': lambda h: (2 * pair(h) + suited(h) + (hi(h) - lo(h) == 1) + (lo(h) >= 8), high(h)), 'strength': lambda h: EQ['any'][h]}
def lesson(w, l, r):
    if beaten(l, r) - beaten(w, r) >= .1: return 'dominated'
    if suited(w) and hi(w) == 12 and not suited(l) and not pair(l): return 'nut flush'
    if suited(w) and not suited(l) and not pair(l): return 'suited'
    if pair(w) and hi(w) < 7: return 'small pair'
    if not pair(w) and not pair(l) and suited(w) == suited(l) and hi(w) - lo(w) < hi(l) - lo(l): return 'connected'
    return 'other'
found = []; tried = collections.Counter(); clear = collections.Counter()
for sp, rows in spots.items():
    r = rng[sp if sp in rng else sp.split('-')[0]]; f = pair_3 if sp in rng else pair_bb
    for a, b in itertools.combinations(rows, 2):
        tried[sp] += 1; d, e, same = f(rows[a], rows[b]); w, l = (a, b) if d > 0 else (b, a)
        if not same or abs(d) <= 1.4 * e or abs(d) < .2 or rows[w]['mark'] == 'fold': continue
        clear[sp] += 1; votes = {k: (p(w) > p(l)) - (p(w) < p(l)) for k, p in PLAYERS.items()}; wrong = sum(v < 0 for v in votes.values())
        found.append(dict(spot=sp, w=w, l=l, d=round(abs(d), 3), e=round(e, 3), wrong=wrong, votes=votes, lesson=lesson(w, l, r), marks=[rows[w]['mark'], rows[l]['mark']], v=[round(rows[x]['v'], 3) for x in (w, l)], eq=[EQ[sp if sp in rng else sp.split('-')[0]][x] for x in (w, l)], beaten=[round(beaten(x, r), 3) for x in (w, l)]))
json.dump(found, open('pairs.json', 'w'))
hard = [x for x in found if x['wrong'] >= 4]
print('spot: pairs tried, clear, hard'); [print(f'  {s}: {tried[s]}, {clear[s]}, {sum(x["spot"] == s for x in hard)}') for s in spots]
best = {}
for x in hard:
    k = frozenset((x['w'], x['l'])); best.setdefault(k, []).append(x)
print('hard: %d in all, %d different pairs' % (len(hard), len(best)))
win = collections.defaultdict(set); [win[frozenset((x['w'], x['l']))].add(x['w']) for x in found]
turned = [sorted(k) for k, v in win.items() if len(v) > 1]; print('order turns round:', len(turned), turned)
kept = []; n = collections.Counter()
for k, l in sorted(best.items(), key=lambda t: max((x['wrong'], x['d'] / x['e']) for x in t[1]), reverse=True):
    if all(n[h] < 6 for h in k): kept.append(max(l, key=lambda x: (x['wrong'], x['d'] / x['e']))); n.update(k)
print('kept with at most six for a hand:', len(kept), collections.Counter(x['lesson'] for x in kept)); print('wrong players:', collections.Counter(x['wrong'] for x in kept))
for x in kept: print(f"  {x['w']} over {x['l']} {x['spot']} +{x['d']}±{x['e']} wrong {x['wrong']} {x['lesson']} {'/'.join(x['marks'])} eq {x['eq'][0]:.2f} {x['eq'][1]:.2f}")
json.dump(kept, open('kept.json', 'w'))

# position and price: the order turns round with nothing but the opener, or nothing but the size, changed
at = collections.defaultdict(dict)
for x in found:
    s = x['spot'].split('-')
    if s[1] in ('2', '2.5', '3'): at[frozenset((x['w'], x['l']))][s[0], s[1]] = x['w']
for name, i in (('position', 1), ('price', 0)): print(name, [sorted(k) for k, v in at.items() if any(v[p] != v[q] for p, q in itertools.combinations(v, 2) if p[i] == q[i])])
# the mix: easier pairs beside the kept ones, so that no order is a trick
easy = collections.Counter(tuple(x['votes'].values()) for x in {frozenset((x['w'], x['l'])): x for x in found if x['wrong'] < 4}.values())
count = {p: [sum(x['votes'][p] > 0 for x in kept), sum(x['votes'][p] < 0 for x in kept)] for p in PLAYERS}; share = lambda: {p: round(a / (a + b), 2) for p, (a, b) in count.items()}
print('right, kept pairs only:', share())
for _ in kept:
    k = min((k for k in easy if easy[k]), key=lambda k: sum(abs((count[p][0] + (v > 0)) / (sum(count[p]) + (v != 0)) - .5) ** 6 for p, v in zip(PLAYERS, k))); easy[k] -= 1
    for p, v in zip(PLAYERS, k): count[p][0] += v > 0; count[p][1] += v < 0
print('right, with as many easier ones:', share())
some = [x for x in kept if x['marks'][1] != 'fold']; print('kept pairs in which neither is a clear fold:', len(some), collections.Counter(x['lesson'] for x in some))
