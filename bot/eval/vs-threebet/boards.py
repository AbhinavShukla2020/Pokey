from lib import *
nm=lambda b:''.join(R[c>>2]+'cdhs'[c&3] for c in b)
import json
json.dump({m:[nm(k) for k in sorted(files(m))] for m in POTS},open('boards.json','w'))
