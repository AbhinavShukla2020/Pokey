"""What a call of the big blind is worth over a fold against one raise: own play over all flops, put right on the solved flops. Rules: PREFLOP-EXACT.md (branch preflop-exact) and BB-SIZES.md.

The arithmetic of December 25 again (its script was never kept in the repository); `python3 bb_calls.py --check BBD BBL MARKS.tsv` works the stored table for 2.5 bb out anew from the stored raw values.
"""
import collections, csv, glob, json, math, os, sys
import threebet_pots as T
LEAST = 0.05
FAMS = ['22-66', '77-99', 'TT-AA', 'A2s-A5s', 'A6s-A9s', 'suited big', 'suited conn', 'other suited', 'offsuit big', 'A2o-A9o', 'other offsuit']
ALL = sorted(set(T.CL), key=lambda h: (T.R.index(h[0]), T.R.index(h[1]), h[2:]), reverse=True)

def pots(pattern):
    """{flop: [{class: [chance to meet, weight held times that, exact, own]} for each side]} from files NAME-FLOP.txt of `gap`"""
    o = {}
    for f in sorted(glob.glob(pattern)):
        t = [collections.defaultdict(lambda: [0, 0, 0, 0]) for _ in 'ab']
        for l in open(f):
            w = l.split()
            if w[0] == 'board': continue
            e, k = t[int(w[0])][T.CL[int(w[1])]], float(w[5])
            e[0] += k; e[1] += float(w[2]) * k; e[2] += k * float(w[3]); e[3] += k * float(w[4])
        o[os.path.basename(f)[:-4].rsplit('-', 1)[1]] = t
    return o

def est(D, w, group, val, side=0):
    """{group: (mean, one standard error from leaving out a flop, weight)}"""
    A = collections.defaultdict(dict)
    for f in D:
        for h, e in D[f][side].items():
            held = e[1] / e[0] if e[0] else 0
            a = A[group(h)].setdefault(f, [0, 0]); a[0] += w[f] * held * e[0]; a[1] += w[f] * held * val(e)
    o = {}
    for g, x in A.items():
        n = sum(a[0] for a in x.values()); s = sum(a[1] for a in x.values())
        if n <= 0: continue
        m = s / n; j = [(s - a[1]) / (n - a[0]) for a in x.values() if n - a[0] > 1e-9]; k = len(j)
        o[g] = (m, math.sqrt((k - 1) / k * sum((y - m) ** 2 for y in j)) if k > 1 else float('nan'), n)
    return o

def shrunk(D, val=lambda e: e[2] - e[3]):
    """{class: (pulled towards the family, one standard error, the hand's own)}"""
    fl = sorted(D); T.weigh([fl]); w = T.W[tuple(fl)]
    F, H, out = est(D, w, T.fam, val), est(D, w, lambda h: h, val), {}
    for f in F:
        m, s, _ = F[f]; hs = [x for h, x in H.items() if T.fam(h) == f and x[1] == x[1]]; n = sum(x[2] for x in hs)
        t2 = max(0, sum(x[2] * ((x[0] - m) ** 2 - x[1] ** 2) for x in hs) / n) if n and len(hs) > 1 else 0
        for h, x in H.items():
            if T.fam(h) != f: continue
            b = t2 / (t2 + x[1] ** 2) if t2 else 0
            out[h] = (m + b * (x[0] - m), math.sqrt(t2 * (1 - b) + (1 - b) ** 2 * s * s), x[0])
    return out

def own(files):
    """{class: (own value of a call over a fold, one standard error)}, and the chart"""
    A, chart = collections.defaultdict(lambda: [0, 0, 0]), {}
    for f in files:
        for l in open(f):
            w = l.split()
            if w[0] == 'chart': chart[w[1]] = {x.split(':')[0]: float(x.split(':')[1]) for x in w[2:]}
            elif w[0] == 'c': A[w[1]] = [a + float(x) for a, x in zip(A[w[1]], w[3:6])]
    return {h: (s / n, math.sqrt(max(q / n - (s / n) ** 2, 0) / n)) for h, (n, s, q) in A.items()}, chart

def mark(v, e, raw):
    return 'call' if v > max(e, LEAST) and raw > 0 else 'fold' if v < -max(e, LEAST) and raw < 0 else 'close'

def calls(D, own_values):
    """{class: dict(v, err (two standard errors), raw, mark, own)} for the solved hands"""
    out = {}
    for h, (d, s, r) in shrunk(D).items():
        o, se = own_values[h]; v, e = o + d, 2 * math.hypot(se, s)
        out[h] = dict(v=v, err=e, raw=o + r, own=o, mark=mark(v, e, o + r))
    return out

def table(f):
    return {(r['opener'], r['hand']): r for r in csv.DictReader([l for l in open(f) if l[0] != '#'], delimiter='\t')}

if __name__ == '__main__' and sys.argv[1] == '--check':
    st = table(sys.argv[4])
    for o in ('utg', 'hj', 'co', 'btn'):
        got = calls(pots(f'{sys.argv[3]}/{o}-bb-*.txt'), own([f'{sys.argv[2]}/{o}.txt'])[0]); far = [0, 0]; other = []
        for h, x in got.items():
            r = st[o.upper(), h]; far = [max(far[0], abs(x['v'] - float(r['call_value_bb']))), max(far[1], abs(x['err'] - float(r['error_bb'])))]
            if x['mark'] != r['mark']: other.append(h)
        print(o, len(got), 'hands; furthest value %.4f, error %.4f; other marks: %s' % (*far, other or 'none'))
