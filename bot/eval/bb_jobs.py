"""The jobs of BB-SIZES.md for bb-sizes-app.py.   python3 bb_jobs.py STAGE RANGES OUT.json
STAGE: try (one machine), check (2.5 bb again), first (2 and 3 bb), p2, p3 .. (the calls again, RANGES has {2,3}-{opener}-p2.txt .. from bb_sizes.py), ups (the 3-bet pots with the other raiser)."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); stage, ranges, to = sys.argv[1:4]
read = lambda f: open(f'{HERE}/bb-sizes/{f}').read()
FLOPS = json.load(open(f'{HERE}/../../trainer/library.json'))['flops'][:24]
LINE = {'utg': '{} f f f f', 'hj': 'f {} f f f', 'co': 'f f {} f f', 'btn': 'f f f {} f'}
FIRST = 'JJ TT 99 88 77 66 AQs AJs ATs KQs AJo KQo A5s JTs T9s T8s 98s 87s 76s 65s 54s 43s'
SECOND = read('second-list.txt').strip()
OLD = dict(l.strip().split(' ', 1) for l in read('calls-lists-2.5.txt').splitlines())
UPS = {'2': ('r8', 'r17.6'), '2.5': ('r10', 'r22'), '3': ('r12', 'r26.4')}
OTHER = {'2': 'wide', '3': 'tight'}
SEC = {'calls': {'utg': 60, 'hj': 70, 'co': 80, 'btn': 100}, 'up': 60}

def call(o, z, f, folder, hands=None, **env):
    e = dict(LEAST='0.1', HALF='1', EPS='0.0015', SEAT='1', EXACT='0.005', THIN='3', **env)
    if hands: e['HANDS'] = hands
    return dict(kind='flop', out=f'{folder}/s/{o}-c-{f}.txt', env=e, line=LINE[o].format('r' + z) + ' c', board=f)
def up(o, z, f, part, hands, x='', **env):
    e = dict(LEAST='0.02', HALF='1', EPS='0.0015', SEAT='1', EXACT='0.003', THIN='3', HANDS=hands, **env); r, rr = UPS[z]; l = LINE[o].format('r' + z)
    return [dict(kind='flop', out=f'{z}{x}/{part}/s/{o}-{k}-{f}.txt', env=e, line=f'{l} {t} c', board=f) for k, t in (('r3', r), ('r4', f'{r} {rr}'))]
def deals(o, z, folder, **env):
    l = LINE[o].format('r' + z); out = [dict(kind='deals', out=f'{folder}/calls/{o}.txt', env=env, line=l, thousand=150, seed=3)]
    for part, hands, at in (('a', FIRST + ' AA KK AKs AKo', 100), ('b', SECOND, 200)):
        out += [dict(kind='deals', out=f'{folder}/{part}/deals/{o}-{s}.txt', env={**env, 'HANDS': hands}, line=l, thousand=250, seed=at + s) for s in range(1, 9)]
    return out
def job(tag, steps, sec, *files): return dict(tag=tag, expect=sec, steps=steps, files={n: open(f'{ranges}/{n}').read() for n in files})

jobs = []
if stage in ('try', 'check'):
    for o in LINE:
        for f in FLOPS:
            s = [call(o, '2.5', f, '2.5/a', OLD[o])] + (up(o, '2.5', f, 'a', FIRST) + up(o, '2.5', f, 'b', SECOND) if o == 'btn' else [])
            jobs.append(job(f'check-{o}-{f}', s, SEC['calls'][o] + 260 * (o == 'btn')))
        jobs.append(job(f'check-{o}-deals', deals(o, '2.5', '2.5') if o == 'btn' else deals(o, '2.5', '2.5')[:1], 900 if o == 'btn' else 60))
    if stage == 'try': jobs = [j for j in jobs if j['tag'] == f'check-btn-{FLOPS[0]}']
if stage == 'first':
    for o in LINE:
        for f in FLOPS:
            s = []; names = []
            for z in ('3', '2'):
                n = f'{o}-{OTHER[z]}.txt'; names.append(n)
                s += [call(o, z, f, f'{z}/a'), *up(o, z, f, 'a', FIRST), *up(o, z, f, 'b', SECOND), call(o, z, f, f'{z}x/a', OPENS='@' + n)]
            jobs.append(job(f'first-{o}-{f}', s, 4 * SEC['calls'][o] + 2 * 260, *names))
        for z in ('2', '3'):
            n = f'{o}-{OTHER[z]}.txt'; jobs.append(job(f'first-{o}-{z}-deals', deals(o, z, z) + deals(o, z, z + 'x', OPENS='@' + n), 1800, n))
if stage[0] == 'p':
    for o in LINE:
        for f in FLOPS:
            names = [f'{z}-{o}-{stage}.txt' for z in ('2', '3')]
            jobs.append(job(f'{stage}-{o}-{f}', [call(o, z, f, f'{z}{stage}/a', CALLS='@' + n) for z, n in zip(('2', '3'), names)], 2 * SEC['calls'][o], *names))
if stage == 'ups':
    for o in LINE:
        for f in FLOPS:
            s = []; names = []
            for z in ('2', '3'):
                r = f'{o}-{OTHER[z]}.txt'; names.append(r)
                s += [*up(o, z, f, 'a', FIRST, 'x', OPENS='@' + r), *up(o, z, f, 'b', SECOND, 'x', OPENS='@' + r)]
            jobs.append(job(f'ups-{o}-{f}', s, 2 * 260, *names))
json.dump(jobs, open(to, 'w'))
print(len(jobs), 'jobs,', sum(len(j['steps']) for j in jobs), 'steps,', round(sum(j['expect'] for j in jobs) / 3600, 1), 'hours of machines')
