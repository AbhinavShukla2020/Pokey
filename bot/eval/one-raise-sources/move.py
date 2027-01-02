#!/usr/bin/env python3
"""Reading 2 of ../ONE-RAISE-SOURCES.md: move.py ranges RANGES.json   writes q-*.txt and q.txt (28 openers) for   eq eq.out $(cat q.txt)   (../vs-threebet/eq.c; every 25th turn and river is enough: a minute)
move.py eq.out   the table. Run in an empty folder. Solves nothing."""
import json, math, pathlib, sys
S = ('app', 'long', 'dec23', 's102', 's103', 'next', 'gtopen')
P = ('utg-bb', 'hj-bb', 'co-bb', 'btn-bb')
R = '23456789TJQKA'
if sys.argv[1] == 'ranges':
    r = json.load(open(sys.argv[2]))
    names = []
    for p in P:
        for s in S:
            w = r[p][s][1]
            l = []
            for b in range(52):
                for a in range(b):
                    x, y = max(a >> 2, b >> 2), min(a >> 2, b >> 2)
                    l.append(w[x * 13 + y if x == y or a & 3 == b & 3 else y * 13 + x])
            names.append(f'q-{p}_{s}.txt')
            open(names[-1], 'w').write('\n'.join(f'{v:.5f}' for v in l))
    open('q.txt', 'w').write(' '.join(names))
    sys.exit()
B = json.load(open(pathlib.Path(__file__).resolve().parents[3] / 'trainer/web/data/bb-exact.json'))
num, den = ([[0.0] * 169 for _ in range(28)] for _ in range(2))
for line in open(sys.argv[1]):
    a = line.split()
    for h in range(169):
        w = float(a[6 + 2 * h]) * int(a[3])
        num[int(a[4])][h] += float(a[5 + 2 * h]) * w
        den[int(a[4])][h] += w
E = [[x / y if y else 0 for x, y in zip(a, b)] for a, b in zip(num, den)]
fam = lambda h: 'p' if len(h) == 2 else h[2]
size = lambda h: {'p': 6, 's': 4, 'o': 12}[fam(h)]
def idx(h):
    x, y = R.index(h[0]), R.index(h[1])
    return y * 13 + x if fam(h) == 'o' else x * 13 + y
mean = lambda l: sum(l) / len(l)
err = lambda l: math.sqrt(sum((x - mean(l)) ** 2 for x in l) / (len(l) - 1) / len(l))
print('| Raise, opener | clear calls / folds | bb a point of equity | mean move | ' + ' | '.join(S[1:]) + ' | our five, +- error | doubled: our five, gtopen | turned by |\n|' + '---|' * 13)
for to, M in sorted([(B['to'], B['marks'])] + [(z['to'], z['marks']) for z in B['sizes']], key=lambda z: z[0]):
    big = 0.025 * (2 * to + 0.5)
    for i, p in enumerate(P):
        m = M[p.split('-')[0].upper()]
        xy = xx = 0
        for f in 'pso':
            l = [(E[7 * i][idx(h)], v[1]) for h, v in m.items() if fam(h) == f]
            mx, my = mean([a for a, _ in l]), mean([b for _, b in l])
            xy += sum((a - mx) * (b - my) for a, b in l)
            xx += sum((a - mx) ** 2 for a, _ in l)
        k = xy / xx
        clear = {h: v for h, v in m.items() if v[0] in ('call', 'fold')}
        tot = sum(map(size, clear))
        who, res, moves = {}, {1: {}, 2: {}}, []
        for j, s in enumerate(S[1:], 1):
            for times in (1, 2):
                t = g = 0
                for h, v in clear.items():
                    d = k * (E[7 * i + j][idx(h)] - E[7 * i][idx(h)])
                    if times == 1: moves.append(abs(d))
                    new = (v[1] + times * d) * (1 if v[0] == 'call' else -1)
                    t += size(h) * (new < -0.05)
                    g += size(h) * (new < -big)
                    if new < -0.05 and times == 1: who.setdefault(f'{h} {v[0]}', []).append(s + ('!' if new < -big else ''))
                res[times][s] = (100 * t / tot, 100 * g / tot)
        five = lambda times: [[res[times][s][c] for s in S[1:6]] for c in (0, 1)]
        show = lambda times, e: ' / '.join(f'{mean(l):.2f}' + (f' +-{err(l):.2f}' if e else '') for l in five(times))
        print(f"| {to}, {p[:-3].upper()} | {sum(v[0] == 'call' for v in clear.values())} / {sum(v[0] == 'fold' for v in clear.values())} | {k / 100:.3f} | {mean(moves):.3f} | " + ' | '.join(f'{res[1][s][0]:.2f} / {res[1][s][1]:.2f}' for s in S[1:]) + f" | {show(1, True)} | {show(2, False)}, {res[2]['gtopen'][0]:.2f} / {res[2]['gtopen'][1]:.2f} | " + ('; '.join(f'{h}: {" ".join(l)}' for h, l in who.items()) or 'none') + ' |')
