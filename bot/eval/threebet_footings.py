"""The big blind's 3-bets on the two footings of trainer/CONTRACT.md ("3-bets there, judged by solved pots"), as a table for trainer/bb-exact.mjs.

    python3 threebet_footings.py FIRST SECOND CALLS.tsv > threebet-footings.tsv

FIRST and SECOND are folders as for threebet_pots.py. FIRST has the calls (OPENER-c-FLOP.txt) too and is taken for a hand that is in both.
CALLS.tsv: opener, hand, call_value_bb, error_bb of the calls, for hands whose call was not solved on these flops.
"""
import csv, json, math, sys
import threebet_pots as T
FOLDED, PAID = -9, 21   # against 2.5, 10, 22 bb; bb_sizes.py sets others: folding to the 4-bet; what is paid by then on top of the big blind

def even(D):
    """every combo counts the same in its family: in the second set nearly all are hands that the chart never 3-bets, and the few it does would speak for all"""
    for t in D.values():
        for e in t[0].values(): e[1] = e[0]
    return D

def footings(d, calls_from, o, hands, calls, first=None, more=None):
    """first: whether d is the first set (else: when the calls lie in it too); more: {hand: bb} to add to what a call is worth"""
    D = {k: T.pots(d, f'{o}-{k}') for k in ('r3', 'r4')}; D['c'] = T.pots(calls_from, f'{o}-c')
    if not (d == calls_from if first is None else first):
        for k in ('r3', 'r4'): even(D[k])
    fl = sorted(set(D['r3']) & set(D['r4']) & set(D['c'])); n = len(fl)
    sets = [fl] + [[g for g in fl if g != f] for f in fl]; T.weigh(sets)
    seeds, chart = T.deals(d, o); b = {k: T.pull(D[k], 0, fl) for k in D}
    fixes = [{k: T.corrections(D[k], 0, s, b[k]) for k in D} for s in sets]
    direct = [T.mean(D['r4'], 0, s, lambda h: (h,), T.exact) for s in sets]
    jack = lambda xs, x: 2 * math.sqrt((n - 1) / n * sum((y - x) ** 2 for y in xs))
    two = lambda xs: 2 * math.sqrt(sum((x - sum(xs) / len(xs)) ** 2 for x in xs) / (len(xs) - 1) / len(xs))
    at = lambda q, k, i, h: fixes[i][k][q].get(h, 0)
    mean_of = lambda e: sum(x[1] for x in e.values()) / sum(x[0] for x in e.values())
    for h in hands:
        ups, cs = [T.add([t], (T.UP, h)) for t in seeds], [T.add([t], ('c', h)) for t in seeds]
        B, Bs = T.branches(T.add(seeds, (T.UP, h))), [T.branches(e) for e in ups]
        own_call = mean_of(T.add(seeds, ('c', h))) + (more or {}).get(h, 0)
        paired = h in fixes[0]['c'][0]
        given, given_error = calls[o.upper(), h]
        def call4(i, q=1):  # calling the 4-bet: own play put right, or the solved flops alone where the chart hardly ever calls it
            if B['4call'][2] > 200: return B['4call'][1] + at(q, 'r4', i, h)
            return direct[i][h] - PAID if h in direct[i] else FOLDED
        e4 = math.hypot(jack([call4(i) for i in range(1, n + 1)], call4(0)), 2 * T.spread(B['4call']) if B['4call'][2] > 200 else 0)
        jam, jam_error = (B['4jam'][1], 2 * T.spread(B['4jam'])) if B['4jam'][2] > 200 and B['4jam'][0] >= 0.01 * B['four'][0] else (FOLDED, 0)
        best = max((FOLDED, 'fold'), (call4(0), 'call'), (jam, 'jam'))[1]
        never = 'jam' if jam - FOLDED > jam_error else 'fold'
        def value(i, how, B=B, q=1, shift=0):
            four = FOLDED if how == 'fold' else jam if how == 'jam' else call4(i, q)
            called = B['call'][1] + at(q, 'r3', i, h)
            return (B['fold'][0] + shift) * B['fold'][1] + (B['call'][0] - shift) * called + B['four'][0] * four + B['jam'][0] * B['jam'][1]
        call = lambda i, q=1: own_call + at(q, 'c', i, h) if paired else given
        row = []
        for how in (best, never):
            v = value(0, how); share = B['four'][0] * (e4 if how == 'call' and B['4call'][2] <= 200 else 2 * T.spread(B['4call']) if how == 'call' else jam_error if how == 'jam' else 0)
            deals_v = [value(0, how, x) for x in Bs]; deals_d = [x - mean_of(c) for x, c in zip(deals_v, cs)]
            flops_v = [value(i, how) for i in range(1, n + 1)]
            ev = math.sqrt(jack(flops_v, v) ** 2 + two(deals_v) ** 2 + share ** 2 + T.STOP ** 2)
            ed = math.sqrt(jack([x - call(i + 1) for i, x in enumerate(flops_v)], v - call(0)) ** 2 + two(deals_d) ** 2 + share ** 2 + T.STOP ** 2) if paired else math.hypot(ev, given_error)
            # Without the pull towards the family the sign must be the same; else the error is as large as the gap.
            r = value(0, how, q=0); rc = call(0, 0)
            if r * v < 0: ev = max(ev, abs(v))
            if (r - rc) * (v - call(0)) < 0: ed = max(ed, abs(v - call(0)))
            row += [v, ev, ed]
        yield [o.upper(), h, n, round(100 * chart[h].get(T.UP, 0), 1), best, never, *row, call(0), B['call'][1] + at(1, 'r3', 0, h), B['fold'][0], f"{B['four'][0]:.3f}", int(B['4call'][2])]

if __name__ == '__main__':
    first, second, table = sys.argv[1:4]
    lines = [l for l in open(table) if not l.startswith('#')]
    calls = {(r['opener'], r['hand']): (float(r['call_value_bb']), float(r['error_bb'])) for r in csv.DictReader(lines, delimiter='\t')}
    print('# The big blind against a 2.5 bb open: a 3-bet to 10 bb by solved pots, in bb over folding. With: against a 4-bet the best answer. Never: it never calls one.')
    print('# Errors are two standard errors: _fold for the value itself, _call for its distance from the call. Rules: trainer/CONTRACT.md. How: THREEBET-POTS.md.')
    print('opener hand flops chart_3bet best_answer never_answer with with_fold with_call never never_fold never_call call called_pot folds fourbets deals_4bet_called'.replace(' ', '\t'))
    for o in ('utg', 'hj', 'co', 'btn'):
        a = set(T.LIST); wide = [h for h in T.deals(second, o)[1] if h not in a] if second != '-' else []
        for d, hs in ((first, T.LIST), (second, wide)):
            for r in (footings(d, first, o, hs, calls) if hs else ()): print(*(f'{x:+.3f}' if isinstance(x, float) and i > 5 else x for i, x in enumerate(r)), sep='\t')
