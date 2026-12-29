"""Marks for the big blind against 2 and 3 bb out of the results of bb-sizes-app.py. Rules: BB-SIZES.md.

    python3 bb_sizes.py check OUT OLD_CALLS OLD_FIRST OLD_SECOND   2.5 bb: single flops and marks against those stored (folders pfx/bbl, b3p, b3w of December 25 and 26)
    python3 bb_sizes.py again OUT RANGES K                         after pass K: how far it moved the values, and the calls for pass K + 1
    python3 bb_sizes.py marks OUT K                                K: the last pass. Writes bb-sizes-marks.tsv and bb-sizes-footings.tsv, and prints the counts and every check
"""
import collections, glob, math, os, sys
import bb_calls as B, threebet_pots as T, threebet_footings as F
HERE = os.path.dirname(os.path.abspath(__file__))
OPENERS, SIZES, OTHER = ('utg', 'hj', 'co', 'btn'), ('2', '3'), {'2': 'wide', '3': 'tight'}
UPS = {'2': ('r8', 17.6), '2.5': ('r10', 22), '3': ('r12', 26.4)}
FIRST, SECOND = T.LIST, open(f'{HERE}/bb-sizes/second-list.txt').read().split()
combos = lambda h: 6 if len(h) == 2 else 4 if h[2] == 's' else 12
OLD = B.table(f'{HERE}/bb-live-marks.tsv') if os.path.exists(f'{HERE}/bb-live-marks.tsv') else {}

def calls(out, z, o, deals=None):
    own, chart = B.own([f'{out}/{deals or z}/calls/{o}.txt'])
    return B.calls(B.pots(f'{out}/{z}/a/s/{o}-c-*.txt'), own), own, chart
def set_size(z):
    T.UP, four = UPS[z]; F.FOLDED, F.PAID = 1 - float(T.UP[1:]), four - 1
def threebets(out, z, o, x='', calls_of=None, more=None):
    """the footings of all 126 hands; x: with the other raiser; calls_of: the pass that the calls are taken from; more: bb to add to a call"""
    set_size(z); rows = {}
    for half, hands in (('a', FIRST), ('b', [h for h in SECOND if h not in FIRST])):
        d = f'{out}/{z}{x}/{half}'; assert all(len(glob.glob(f'{d}/s/{o}-{k}-*.txt')) == 24 for k in ('r3', 'r4'))
        for r in F.footings(d, f'{out}/{calls_of or z + x}/a', o, hands, collections.defaultdict(lambda: (0, 0)), half == 'a', more): rows[r[1]] = r
    return rows
def verdict(z, r, fewer=0):
    """trainer/CONTRACT.md: (behind on both footings, ahead on both and with 5 points more or fewer folds, or as many fewer as `fewer` says where that is more)"""
    call, called = r[12], r[13]; feet = (r[6:9], r[9:12]); step = 0.05 * (float(z) + 1.5 - called)
    lost = all(-v > max(f, .05) or call - v > max(c, .05) for v, f, c in feet)
    won = all(v + x > max(f, .05) and v + x - call > max(c, .05) for x in (0, step, -step, -step * fewer / .05) for v, f, c in feet)
    return lost, won
def too_many_folds(z, rows, folds):
    """how many of its folds the raiser has to give up until no hand that is a clear fold against the raise gains by a 3-bet: (share, that hand)"""
    return max((min(r[6], r[9]) / (float(z) + 1.5 - r[13]), h) for h, r in rows.items() if h in folds)
def rough(f, up):
    """the 3-bet with everybody playing the charts: {hand: (value, two standard errors and half a big blind for each flop it leads to)}"""
    A = collections.defaultdict(lambda: [0, 0, 0, 0])
    for l in open(f):
        w = l.split()
        if w[0] == up:
            n, s, q = map(float, w[3:6]); a = A[w[1]]; a[0] += n; a[1] += s; a[2] += q; a[3] += n * (not w[2].endswith('!') and 'a' not in w[2])
    return {h: (s / n, 2 * math.sqrt(max(q / n - (s / n) ** 2, 0) / n) + .5 * k / n) for h, (n, s, q, k) in A.items()}

def check(out, old_calls, old_first, old_second):
    st = OLD; ok = True
    for o in OPENERS:
        new, old = B.pots(f'{out}/2.5/a/s/{o}-c-*.txt'), B.pots(f'{old_calls}/{o}-bb-*.txt')
        assert set(new) == set(old) and len(new) == 24, (len(new), len(old))
        gaps = [abs(new[f][0][h][2] / new[f][0][h][0] - e[2] / e[0]) for f in old for h, e in old[f][0].items() if e[0]]
        # own play: the stored deals for all, and for BTN new ones as well
        for name, own in (('stored deals', B.own([f'{old_calls}/../bbd/{o}.txt'])[0]), ('new deals', B.own([f'{out}/2.5/calls/{o}.txt'])[0])):
            got = B.calls(new, own); far = max(got, key=lambda h: abs(got[h]['v'] - float(st[o.upper(), h]['call_value_bb'])) / float(st[o.upper(), h]['error_bb']))
            out_of = [h for h, x in got.items() if abs(x['v'] - float(st[o.upper(), h]['call_value_bb'])) > float(st[o.upper(), h]['error_bb'])]
            other = [f"{h} {st[o.upper(), h]['mark']} {st[o.upper(), h]['call_value_bb']} -> {x['mark']} {x['v']:+.3f}±{x['err']:.3f}" for h, x in got.items() if x['mark'] != st[o.upper(), h]['mark']]
            ok &= not out_of
            print(f"{o}, {name}: {len(got)} hands; a flop's value moves {sum(gaps) / len(gaps):.4f} on average, at most {max(gaps):.4f}; furthest {far} {st[o.upper(), far]['call_value_bb']} -> {got[far]['v']:+.3f} (error {st[o.upper(), far]['error_bb']}); out of the error: {out_of or 'none'}; other marks: {other or 'none'}")
    ref = {(r['opener'], r['hand']): r for r in map(dict, __import__('csv').DictReader([l for l in open(f'{HERE}/threebet-footings.tsv') if l[0] != '#'], delimiter='\t'))}
    rows = threebets(out, '2.5', 'btn'); bad, turn, worst = [], [], 0
    for h, r in rows.items():
        q = ref['BTN', h]; a = [float(q[k]) for k in ('with', 'with_fold', 'with_call', 'never', 'never_fold', 'never_call', 'call', 'called_pot')]
        for i, e in ((0, 1), (3, 4)):
            worst = max(worst, abs(r[6 + i] - a[i]))
            if abs(r[6 + i] - a[i]) > a[e]: bad.append(h)
        old = [None] * 6 + a[:6] + a[6:]
        if verdict('2.5', r) != verdict('2.5', old): turn.append(h)
    print(f'btn 3-bets: {len(rows)} hands, furthest value {worst:.3f}; out of the error: {bad or "none"}; other verdict: {turn or "none"}')
    print('PASSED' if ok and not bad else 'NOT PASSED')

part = lambda z, k: z if k == 1 else f'{z}p{k}'
def again(out, ranges, k):
    k = int(k)
    for z in SIZES:
        for o in OPENERS:
            got, _, chart = calls(out, part(z, k), o, z); assert len(got) == 169, len(got)
            up = {h: sum(p for a, p in chart[h].items() if a not in 'fc') for h in got}; rest = lambda h: 1 - up[h]
            used = {h: chart[h].get('c', 0) for h in got} if k == 1 else {l.split()[0]: float(l.split()[1]) for l in open(f'{ranges}/{z}-{o}-p{k}.txt')}
            does = {h: rest(h) * min(max(got[h]['v'] / (2 * T.LEAST) + .5, 0), 1) for h in got}
            new = {h: (used[h] + does[h]) / 2 for h in got}
            with open(f'{ranges}/{z}-{o}-p{k + 1}.txt', 'w') as f: f.writelines(f'{h} {new[h]:.4f}\n' for h in got)
            held = lambda g: sum(combos(h) * g[h] for h in got) / 13.26; moved = ''
            if k > 1:
                old = calls(out, part(z, k - 1), o, z)[0]; d = sorted(((got[h]['v'] - old[h]['v'], h) for h in got), key=lambda x: abs(x[0]))
                moved = f"; values moved by {sum(abs(x) for x, _ in d) / 169:.3f} on average ({sum(x for x, _ in d) / 169:+.3f}), at most {d[-1][0]:+.2f} ({d[-1][1]}); other marks {sum(got[h]['mark'] != old[h]['mark'] for h in got)}, call to fold or back {sum({got[h]['mark'], old[h]['mark']} == {'call', 'fold'} for h in got)}"
            print(z, o, f"pass {k} was solved for calls with {held(used):.1f}% of hands and calls {held(does):.1f}%" + moved)

def marks(out, k):
    k = int(k); assert k > 1
    M, U, V = {}, {}, {}
    for z in SIZES:
        for o in OPENERS:
            one, own, chart = calls(out, z, o); x = calls(out, z + 'x', o)[0]; a = calls(out, part(z, k), o, z)[0]; y = calls(out, part(z, k - 1), o, z)[0]
            for h in x: # how far the other raiser moves the first pass, put on the last
                d = x[h]['v'] - one[h]['v']; v, raw = a[h]['v'] + d, a[h]['raw'] + d; x[h] = dict(v=v, err=x[h]['err'], raw=raw, mark=B.mark(v, x[h]['err'], raw))
            ro = rough(f'{out}/{z}/calls/{o}.txt', UPS[z][0])
            assert len(a) == len(x) == len(y) == 169 and all(len(glob.glob(f'{out}/{q}/a/s/{o}-c-*.txt')) == 24 for q in (z, z + 'x', part(z, k), part(z, k - 1)))
            for h, r in a.items():
                e = math.sqrt(r['err'] ** 2 + (x[h]['v'] - r['v']) ** 2 + (y[h]['v'] - r['v']) ** 2)
                same = r['mark'] == x[h]['mark'] == y[h]['mark']; m = r['mark'] if same and B.mark(r['v'], e, r['raw']) == r['mark'] else 'close'
                up = sum(p for t, p in chart[h].items() if t not in 'fc')
                M[z, o, h] = dict(r, total=e, mark=m, first=r['mark'], turned='' if m == r['mark'] else ','.join(n for n, q in (('raiser', x), ('pass', y)) if q[h]['mark'] != r['mark']) or 'error', vx=x[h]['v'], vy=y[h]['v'], fr=(chart[h].get('f', 0), chart[h].get('c', 0), up), up=ro[h], why='')
            p, q = threebets(out, z, o, calls_of=part(z, k)), threebets(out, z, o, 'x', more={h: a[h]['v'] - one[h]['v'] for h in a})
            low = {h for h in p if M[z, o, h]['mark'] == 'fold' and M[z, o, h]['fr'][2] < .1}; few = max(too_many_folds(z, r, low) for r in (p, q))
            good = ' '.join(h for h in p if M[z, o, h]['fr'][2] < .1 and verdict(z, p[h])[1] and verdict(z, q[h])[1]) or 'none'
            print(f"{z} bb, {o}: a 3-bet of {few[1]}, a clear fold, stops to gain with {100 * few[0]:.1f} points fewer folds; good before that: {good}")
            for h in p:
                v, w = verdict(z, p[h], few[0]), verdict(z, q[h], few[0]); plain = [verdict(z, r[h]) for r in (p, q)]; V[z, o, h] = (*(i and j for i, j in zip(v, w)), int(v != w or [v, w] != plain)); U[z, o, h] = p[h]
    # a call must not become worse when the raise gets smaller, and marks go the same way
    broke = []; none = 0; pot_share = lambda v, z: (v + float(z) - 1) / (2 * float(z) + .5)
    def old(o, h):
        r = OLD.get((o.upper(), h)); return r and r['mark'] != 'not solved' and dict(v=float(r['call_value_bb']), total=float(r['error_bb']), mark=r['mark'])
    for o in OPENERS:
        for h in B.ALL:
            for small, big, s, b in (('2', '2.5', M['2', o, h], old(o, h)), ('2.5', '3', old(o, h), M['3', o, h]), ('2', '3', M['2', o, h], M['3', o, h])):
                if not s or not b: none += 1; continue
                d = b['v'] - s['v']; over = min(pot_share(s['v'], small), pot_share(b['v'], big)) > .5; far = d > math.hypot(b['total'], s['total']) and not over; turned = s['mark'] == 'fold' and b['mark'] == 'call'
                if d > 0: broke.append((o, h, small, big, s['v'], b['v'], math.hypot(b['total'], s['total']), 'BEYOND ERROR' if far else 'wins over half the pot' if over else 'inside', 'MARKS CROSS' if turned else ''))
                if far or turned:
                    for z in {small, big} - {'2.5'}: M[z, o, h].update(mark='close', why='sanity')
    print(f'smaller raise, worse call: {len(broke)} pairs of sizes, {sum(b[7] == "BEYOND ERROR" for b in broke)} beyond the errors, {sum(b[7][:4] == "wins" for b in broke)} of hands that win over half the pot, {sum(bool(b[8]) for b in broke)} with crossing marks ({none} pairs without a value at 2.5)')
    for b in broke: print('  ', b[0], b[1], f'{b[2]} bb {b[4]:+.3f}, {b[3]} bb {b[5]:+.3f}, error {b[6]:.3f}', *b[7:])
    for z in SIZES:
        for o in OPENERS:
            k = collections.Counter(M[z, o, h]['mark'] for h in B.ALL); w = collections.Counter(); 
            for h in B.ALL: w[M[z, o, h]['mark']] += combos(h) / 13.26
            t = collections.Counter(M[z, o, h]['turned'] for h in B.ALL if M[z, o, h]['turned']); side = lambda h: 'call' if M[z, o, h]['fr'][1] > M[z, o, h]['fr'][0] else 'fold'
            main = lambda h: M[z, o, h]['fr'].index(max(M[z, o, h]['fr'])); diff = [h for h in B.ALL if M[z, o, h]['mark'] != 'close' and main(h) != 2 and M[z, o, h]['mark'] != side(h)]
            print(f"{z} bb, {o}: call {k['call']} ({w['call']:.0f}% of hands dealt), fold {k['fold']} ({w['fold']:.0f}%), close {k['close']} ({w['close']:.0f}%); closed by {dict(t)}; other raiser moves {sum(abs(M[z, o, h]['vx'] - M[z, o, h]['v']) for h in B.ALL) / 169:.3f} on average, the last pass {sum(abs(M[z, o, h]['vy'] - M[z, o, h]['v']) for h in B.ALL) / 169:.3f}; typical error {sorted(M[z, o, h]['total'] for h in B.ALL)[84]:.2f}")
            print(f"   against the chart: {len(diff)}: " + ', '.join(f"{h} {M[z, o, h]['mark']} {M[z, o, h]['v']:+.2f}" for h in diff))
            print('   check:', ' '.join(f"{h} {M[z, o, h]['mark']}" for h in 'AQo AJs KQs TT 99 88 77 72o 83o 94o'.split()), '| 3-bets ahead:', ' '.join(h for h in ('AA', 'KK') if V[z, o, h][1]))
            low = [h for h in V_hands(V, z, o) if M[z, o, h]['fr'][2] < .1]; print(f"   seldom 3-bets: wrong {sum(V[z, o, h][0] for h in low)}, good {' '.join(h for h in low if V[z, o, h][1]) or 'none'}, not sure {len(low) - sum(V[z, o, h][0] or V[z, o, h][1] for h in low)}; turned by the other raiser {sum(V[z, o, h][2] for h in low)}; often made and behind: {' '.join(h for h in V_hands(V, z, o) if M[z, o, h]['fr'][2] >= .1 and V[z, o, h][0]) or 'none'}")
    with open(f'{HERE}/bb-sizes-marks.tsv', 'w') as f:
        print('# The big blind against one raise to 2 and 3 bb, 6 seats, 100 bb, live charts (md5 c8248ee6). Rules: BB-SIZES.md. In bb over folding, 24 flops.', file=f)
        print('# error_bb: two standard errors, joined with how far the other raiser (wide at 2, tight at 3) and the last pass move the value. first_mark: before those two and the check of sizes. pass_before_bb: the value of the pass before the last. closed_by: what made it close.', file=f)
        print('size opener hand chart_fold chart_call chart_3bet call_value_bb error_bb mark first_mark closed_by method_error_bb other_raiser_bb pass_before_bb chart_own_call_bb threebet_own_bb threebet_error_bb'.replace(' ', '\t'), file=f)
        for z in SIZES:
            for o in OPENERS:
                for h in B.ALL:
                    x = M[z, o, h]; print(z, o.upper(), h, *(round(100 * p) for p in x['fr']), f"{x['v']:+.3f}", f"{x['total']:.3f}", x['mark'], x['first'], x['why'] or x['turned'], f"{x['err']:.3f}", f"{x['vx']:+.3f}", f"{x['vy']:+.3f}", f"{x['own']:+.3f}", f"{x['up'][0]:+.2f}", f"{x['up'][1]:.2f}", sep='\t', file=f)
    with open(f'{HERE}/bb-sizes-footings.tsv', 'w') as f:
        print('# The big blind against one raise to 2 and 3 bb: a 3-bet to 4 times that by solved pots, as threebet-footings.tsv. turns: 1 where the verdict is another one with the other raiser, or where the 3-bet is only good because the charts fold to it as often as to one over 2.5 bb. Nobody judges those.', file=f)
        print('size opener hand flops chart_3bet best_answer never_answer with with_fold with_call never never_fold never_call call called_pot folds fourbets deals_4bet_called turns'.replace(' ', '\t'), file=f)
        for (z, o, h), r in U.items(): print(z, r[0], h, *(f'{x:+.3f}' if isinstance(x, float) and i > 3 else x for i, x in enumerate(r[2:], 2)), V[z, o, h][2], sep='\t', file=f)
def V_hands(V, z, o): return [h for (a, b, h) in V if a == z and b == o]

if __name__ == '__main__': {'check': check, 'again': again, 'marks': marks}[sys.argv[1]](*(x if x.isdigit() else os.path.abspath(x) for x in sys.argv[2:]))
