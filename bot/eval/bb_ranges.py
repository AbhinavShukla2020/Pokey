"""Raisers who open more or fewer hands than the chart, for BB-SIZES.md.   python3 bb_ranges.py OPEN_DIR OUT
OPEN_DIR/open-{0..3}.txt: `opens` for the first four seats. Writes OUT/{utg,hj,co,btn}-{chart,wide,tight}.txt, `HAND SHARE` a line.
wide: an eighth more combos, those of the best measured opens (close-opens.json) the chart does not make every time. tight: an eighth fewer, the worst ones it makes."""
import json, os, sys
import threebet_pots as T
HERE = os.path.dirname(os.path.abspath(__file__)); EIGHTH = 0.125
values = json.load(open(f'{HERE}/../../trainer/web/data/close-opens.json'))['marks']
size = {h: T.CL.count(h) for h in set(T.CL)}
os.makedirs(sys.argv[2], exist_ok=True)
for i, o in enumerate(('utg', 'hj', 'co', 'btn')):
    chart = {w[1]: sum(float(x.split(':')[1]) for x in w[2:] if x[0] in 'ra') for w in map(str.split, open(f'{sys.argv[1]}/open-{i}.txt')) if w[0] == 'chart'}
    worth = {h: x[1] for h, x in values[str(5 - i)].items()}
    assert set(chart) == set(size) == set(worth), (len(chart), len(worth))
    held = sum(chart[h] * size[h] for h in size); out = {'chart': chart, 'wide': dict(chart), 'tight': dict(chart)}
    for name, up in (('wide', 1), ('tight', 0)):
        left, r, moved = EIGHTH * held, out[name], []
        for h in sorted(size, key=lambda h: -worth[h] if up else worth[h]):
            room = size[h] * (1 - r[h] if up else r[h]); k = min(room, left)
            if k > 1e-9: r[h] += (k if up else -k) / size[h]; left -= k
            if k > 0.5: moved.append(f'{h} {k:.0f}')
        print(o, name, f'{held:.0f} -> {sum(r[h] * size[h] for h in size):.0f} combos:', ', '.join(moved))
    for name, r in out.items():
        with open(f'{sys.argv[2]}/{o}-{name}.txt', 'w') as f: f.writelines(f'{h} {min(max(r[h], 0), 1):.4f}\n' for h in sorted(size))
