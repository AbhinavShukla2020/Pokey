"""Scores the big blind's 3-bets by solved 3-bet pots. The rules are in THREEBET-POTS.md.

    python3 threebet_pots.py DIR [co utg btn hj]     DIR/deals/OPENER-SEED.txt from `opens`, DIR/s/OPENER-{r3,r4,c}-FLOP.txt from `ownflops` and `gap`
    MARKS=FILE.tsv    also writes the table
"""
import collections, glob, json, math, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
R = '23456789TJQKA'
COMBO = [(a, b) for b in range(52) for a in range(b)]
def cname(a, b):
    x, y = max(a // 4, b // 4), min(a // 4, b // 4)
    return R[x] * 2 if x == y else R[x] + R[y] + ('s' if a % 4 == b % 4 else 'o')
CL = [cname(a, b) for a, b in COMBO]
def fam(h):  # the families of the exact calls
    x, y = R.index(h[0]), R.index(h[1])
    if x == y: return '22-66' if x < 5 else '77-99' if x < 8 else 'TT-AA'
    if h[2] == 's':
        if y >= 8: return 'suited big'
        if x == 12: return 'A2s-A5s' if y < 4 else 'A6s-A9s'
        return 'suited conn' if x <= 9 and x - y <= 2 and y >= 1 else 'other suited'
    return 'offsuit big' if y >= 8 else 'A2o-A9o' if x == 12 else 'other offsuit'
ASKED = {'co': 'TT 99 65s T9s', 'btn': '77', 'hj': '88', 'utg': 'T8s JTs AJo'}
LIST = 'AA KK AKs AKo JJ TT 99 88 77 66 AQs AJs ATs KQs AJo KQo A5s JTs T9s T8s 98s 87s 76s 65s 54s 43s'.split()
STOP = 0.03   # bb: solves stop short of exact
LEAST = 0.05  # bb: less is no difference
SHIFT = 0.05  # how far the openers' share of folds is moved
UP = 'r10'    # the 3-bet; bb_sizes.py sets others

W = {}
def weigh(sets):
    todo = [s for s in {tuple(sorted(s)) for s in sets} if s not in W]
    if not todo: return
    js = "import {weigh} from %s;console.log(JSON.stringify(%s.map((s)=>weigh(s))))" % (json.dumps(os.path.join(HERE, '../../trainer/flop-set.mjs')), json.dumps([list(s) for s in todo]))
    out = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], capture_output=True, text=True, check=True).stdout)
    for s, w in zip(todo, out): W[s] = dict(zip(s, w))

def pots(d, name):
    """{flop: {side: {class: [chance to meet, weight held times that, exact, own]}}}"""
    o = {}
    for f in sorted(glob.glob(f'{d}/s/{name}-*.txt')):
        t = [collections.defaultdict(lambda: [0, 0, 0, 0]) for _ in 'ab']
        for l in open(f):
            w = l.split()
            if w[0] == 'board': continue
            e, k = t[int(w[0])][CL[int(w[1])]], float(w[5])
            e[0] += k; e[1] += float(w[2]) * k; e[2] += k * float(w[3]); e[3] += k * float(w[4])
        o[os.path.basename(f)[len(name) + 1:-4]] = t
    return o
def mean(D, side, fl, group, val):
    """average over flops, a hand counted by how often it gets there and meets the other range"""
    w, A = W[tuple(sorted(fl))], collections.defaultdict(lambda: [0, 0])
    for f in fl:
        for h, e in D[f][side].items():
            if not e[0]: continue
            for g in group(h):
                k = w[f] * e[1] / e[0]
                A[g][0] += k * e[0]; A[g][1] += k * val(e)
    return {g: a[1] / a[0] for g, a in A.items() if a[0] > 0}
gap = lambda e: e[2] - e[3]
exact = lambda e: e[2]

def pull(D, side, fl):
    """how far a hand's own figure is believed against its family's: {class: b}, with all flops"""
    groups = lambda h: (h, 'f ' + fam(h))
    full = mean(D, side, fl, groups, gap); drop = [mean(D, side, [g for g in fl if g != f], groups, gap) for f in fl]
    n = len(fl); se = {g: math.sqrt((n - 1) / n * sum((d.get(g, full[g]) - full[g]) ** 2 for d in drop)) for g in full}
    held = collections.Counter()
    w = W[tuple(sorted(fl))]
    for f in fl:
        for h, e in D[f][side].items(): held[h] += w[f] * e[1]
    b = {}
    for F in {fam(h) for h in full if h[:2] != 'f '}:
        hs = [h for h in full if h[:2] != 'f ' and fam(h) == F]
        t2 = max(0, sum(held[h] * ((full[h] - full['f ' + F]) ** 2 - se[h] ** 2) for h in hs) / max(sum(held[h] for h in hs), 1e-12)) if len(hs) > 1 else 0
        for h in hs: b[h] = t2 / (t2 + se[h] ** 2) if t2 else 0
    return b
def corrections(D, side, fl, b):
    m = mean(D, side, fl, lambda h: (h, 'f ' + fam(h)), gap)
    raw = {h: x for h, x in m.items() if h[:2] != 'f '}
    return raw, {h: m['f ' + fam(h)] + b.get(h, 0) * (x - m['f ' + fam(h)]) for h, x in raw.items()}

def deals(d, o):
    """[{(action, hand): {way: [deals, sum, squares]}}] by seed, and the chart"""
    out, chart = [], {}
    for f in sorted(glob.glob(f'{d}/deals/{o}-*.txt')):
        T = collections.defaultdict(dict)
        for l in open(f):
            w = l.split()
            if w[0] == 'chart': chart[w[1]] = {x.split(':')[0]: float(x.split(':')[1]) for x in w[2:]}
            elif w[0] in ('c', UP): T[w[0], w[1]][w[2]] = [float(x) for x in w[3:6]]
        out.append(T)
    return out, chart
def add(ts, key):
    o = collections.defaultdict(lambda: [0, 0, 0])
    for t in ts:
        for w, e in t.get(key, {}).items(): o[w] = [a + b for a, b in zip(o[w], e)]
    return o
def branches(e):
    """how often each answer comes and what is won there, over folding: fold, call, 4-bet, all-in at once"""
    n = sum(x[0] for x in e.values()); at = lambda t: [x for w, x in e.items() if t(w)]
    part = lambda l: (sum(x[0] for x in l) / n, sum(x[1] for x in l) / max(sum(x[0] for x in l), 1), sum(x[0] for x in l), sum(x[2] for x in l))
    return {'fold': part(at(lambda w: w == '.f!')), 'call': part(at(lambda w: w == '.c')), 'four': part(at(lambda w: w.startswith('.r'))), 'jam': part(at(lambda w: w.startswith('.a'))),
            '4call': part(at(lambda w: w.startswith('.r') and w.endswith('.c') and '.a' not in w)), '4jam': part(at(lambda w: w.startswith('.r') and '.a' in w))}
spread = lambda p: math.sqrt(max(p[3] / p[2] - p[1] ** 2, 0) / p[2]) if p[2] > 1 else float('inf')

def value(B, h, d3, d4, choice, shift=0):
    """the 3-bet over a fold: (as on the chart, well played)"""
    f, c = B['fold'][0] + shift, B['call'][0] - shift
    call = B['call'][1] + d3.get(h, 0)
    c4 = B['4call'][1] + d4.get(h, 0)
    four = lambda k: {'fold': -9, 'call': c4, 'jam': B['4jam'][1]}[k]
    as_is = B['four'][0] * B['four'][1] + B['4call'][0] * d4.get(h, 0)
    base = f * B['fold'][1] + c * call + B['jam'][0] * B['jam'][1]
    return base + as_is, base + B['four'][0] * four(choice), call, c4

def score(d, o):
    D = {k: pots(d, f'{o}-{k}') for k in ('r3', 'r4', 'c')}
    fl = sorted(set(D['r3']) & set(D['r4']) & set(D['c'])); n = len(fl)
    weigh([fl] + [[g for g in fl if g != f] for f in fl])
    T, chart = deals(d, o); b = {k: pull(D[k], 0, fl) for k in D}
    fix = lambda s: {k: corrections(D[k], 0, s, b[k]) for k in D}
    C, J = fix(fl), [fix([g for g in fl if g != f]) for f in fl]
    rows = []
    for h in LIST:
        e3, ec = add(T, ('r10', h)), add(T, ('c', h)); B = branches(e3); own_call = sum(x[1] for x in ec.values()) / sum(x[0] for x in ec.values())
        row = dict(o=o, h=h, n=n, chart=chart[h], B=B)
        for q, name in enumerate(('raw', 'pulled')):
            d3, d4, dc = C['r3'][q], C['r4'][q], C['c'][q]
            # against a 4-bet: the best answer, but another than folding only where it wins by more than its error
            c4 = B['4call'][1] + d4.get(h, 0)
            e4 = 2 * math.hypot(spread(B['4call']), math.sqrt((n - 1) / n * sum((j['r4'][q].get(h, 0) - d4.get(h, 0)) ** 2 for j in J)))
            opts = [('fold', -9)] + ([('call', c4)] if h in d4 and B['4call'][2] > 200 and c4 + 9 > e4 else []) + ([('jam', B['4jam'][1])] if B['4jam'][2] > 200 and B['4jam'][0] >= 0.01 * B['four'][0] and B['4jam'][1] + 9 > 2 * spread(B['4jam']) else [])
            choice = max(opts, key=lambda x: x[1])[0]
            as_is, well, call3, c4 = value(B, h, d3, d4, choice)
            call = own_call + dc.get(h, 0); diff = well - call
            cal = lambda j: value(B, h, j['r3'][q], j['r4'][q], choice)[1] - own_call - j['c'][q].get(h, 0)
            flops = math.sqrt((n - 1) / n * sum((cal(j) - diff) ** 2 for j in J))
            per = []
            for t in T:
                x = add([t], ('c', h)); per.append(value(branches(add([t], ('r10', h))), h, d3, d4, choice)[1] - sum(y[1] for y in x.values()) / sum(y[0] for y in x.values()))
            m = sum(per) / len(per); dealt = math.sqrt(sum((x - m) ** 2 for x in per) / (len(per) - 1) / len(per)) if len(per) > 1 else float('nan')
            err = math.sqrt((2 * flops) ** 2 + (2 * dealt) ** 2 + STOP ** 2)
            move = [value(B, h, d3, d4, choice, s)[1] - call for s in (-SHIFT, SHIFT)]
            even = -diff / (B['fold'][1] - call3)  # so many more folds make it even
            row[name] = dict(as_is=as_is, well=well, call=call, diff=diff, err=err, flops=2 * flops, dealt=2 * dealt, choice=choice, call3=call3, c4=c4, move=move, even=B['fold'][0] + even)
        row['own3'] = sum(x[1] for x in e3.values()) / sum(x[0] for x in e3.values()); row['ownc'] = own_call
        p, r = row['pulled'], row['raw']; lim = max(p['err'], LEAST)
        say = lambda x: '3-bet' if x > lim and r['diff'] > 0 else 'call' if x < -lim and r['diff'] < 0 else 'undecided'
        row['mark'] = say(p['diff']); row['alone'] = row['mark'] != 'undecided' and all(say(x) == row['mark'] for x in p['move'])
        rows.append(row)
    return rows, D, fl

def openers(D, fl, cost=7.5):
    """what the opener's called hands earn over folding to the 3-bet, and the weakest third of them, chosen on half the flops and judged on the other"""
    halves = [fl[::2], fl[1::2]]; weigh(halves + [fl])
    v = [mean(D, 1, s, lambda h: (h,), exact) for s in halves]; al = mean(D, 1, fl, lambda h: (h,), exact); held = collections.Counter()
    w = W[tuple(sorted(fl))]
    for f in fl:
        for h, e in D[f][1].items():
            held[h] += w[f] * e[1]
    tot = sum(held.values()); res = []
    for a, b in ((0, 1), (1, 0)):
        left, s = tot / 3, 0
        for h in sorted((h for h in v[a] if h in v[b]), key=lambda h: v[a][h]):
            k = min(held[h], left); s += k * (v[b][h] - cost); left -= k
            if left <= 1e-12: break
        res.append(s / (tot / 3 - left))
    lose = sum(held[h] for h in al if al[h] < cost) / tot
    return sum(held[h] * (al[h] - cost) for h in al) / tot, sum(res) / 2, res, lose, sorted(((al[h] - cost, h, held[h] / tot) for h in al))[:14]

if __name__ == '__main__':
    d = sys.argv[1]; out = []
    for o in sys.argv[2:] or ['co', 'utg', 'btn', 'hj']:
        rows, D, fl = score(d, o); out += rows
        print(f'== {o.upper()}, {len(fl)} flops. In bb. * asked for')
        for r in rows:
            p, w, B = r['pulled'], r['raw'], r['B']
            print(f"{'*' if r['h'] in ASKED[o].split() else ' '}{r['h']:4} chart {r['chart'].get('r10', 0):4.0%} | own {r['own3']:+.2f} | solved, chart's answer to a 4-bet {p['as_is']:+.2f} | well played {p['well']:+.2f} | call {p['call']:+.2f} | 3-bet minus call {p['diff']:+.2f} ±{p['err']:.2f} (flops {p['flops']:.2f}, deals {p['dealt']:.2f}; raw {w['diff']:+.2f}) | {r['mark']}{' by itself' if r['alone'] else ', depends on the answers' if r['mark'] != 'undecided' else ''}")
            print(f"        folds {B['fold'][0]:.1%} (even at {p['even']:.1%}) x {B['fold'][1]:+.2f}; calls {B['call'][0]:.1%} x {p['call3']:+.2f} (own {B['call'][1]:+.2f}); 4-bets {B['four'][0]:.1%}: chart {B['four'][1]:+.2f}, best {p['choice']} (call {p['c4']:+.2f}, all-in {B['4jam'][1]:+.2f}); all-in {B['jam'][0]:.1%} x {B['jam'][1]:+.2f}")
        a = openers(D['r3'], fl)
        print(f"  the opener's calls of the 3-bet earn {a[0]:+.2f} on average, the weakest third {a[1]:+.2f} (halves {a[2][0]:+.2f}, {a[2][1]:+.2f}); {a[3]:.0%} of the calls lose. Worst: " + ' '.join(f'{h} {x:+.1f} ({k:.1%})' for x, h, k in a[4]))
    if os.environ.get('MARKS'):
        with open(os.environ['MARKS'], 'w') as f:
            print('# The big blind against a 2.5 bb open: a 3-bet to 10 bb by solved pots. Rules: THREEBET-POTS.md. In bb over folding.', file=f)
            print('opener hand chart_3bet flops threebet_own threebet_solved_chart_answers threebet_well_played call_exact difference error mark alone vs_4bet folds even_at asked'.replace(' ', '\t'), file=f)
            for r in out:
                p = r['pulled']; print(r['o'].upper(), r['h'], round(100 * r['chart'].get('r10', 0)), r['n'], *(f'{x:+.3f}' for x in (r['own3'], p['as_is'], p['well'], p['call'], p['diff'])), f"{p['err']:.3f}", r['mark'], 'yes' if r['alone'] else '', p['choice'], f"{r['B']['fold'][0]:.3f}", f"{p['even']:.3f}", 'yes' if r['h'] in ASKED[r['o']].split() else '', sep='\t', file=f)
