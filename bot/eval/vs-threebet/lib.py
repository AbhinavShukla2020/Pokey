import gzip,json,struct,glob,os,re,math
HERE=os.path.dirname(os.path.abspath(__file__));W=HERE+'/../../..';S='.' # work in a folder of its own: redo.sh
MORE=os.environ.get('FLOPS','flops')
COMBO=[(a,b) for b in range(52) for a in range(b)];IX={c:i for i,c in enumerate(COMBO)}
R='23456789TJQKA'
def cls(c):
    a,b=COMBO[c] if isinstance(c,int) else c;x,y=max(a>>2,b>>2),min(a>>2,b>>2)
    return R[x]+R[y]+('' if x==y else 's' if a&3==b&3 else 'o')
def num(h):
    x,y=R.index(h[0]),R.index(h[1]);return x*13+y if len(h)==2 or h[2]=='s' else y*13+x
ALL=sorted({cls(i) for i in range(1326)})
CARDS={h:[i for i in range(1326) if cls(i)==h] for h in ALL}
card=lambda s:R.index(s[0])*4+'cdhs'.index(s[1])
def load(p):
    raw=open(p,'rb').read()
    if raw[:2]==b'\x1f\x8b':raw=gzip.decompress(raw)
    n=struct.unpack('<I',raw[:4])[0];return json.loads(raw[4:4+n]),raw[4+n:]
def files(m):
    out={}
    for d in (MORE,W+'/trainer/web/data/flops'):
        for p in sorted(glob.glob(f'{d}/**/{m}-*.bin',recursive=True)):
            b=re.search(r'-(\w{6})\.bin',p).group(1);out[key([card(b[i:i+2]) for i in (0,2,4)])]=p
    return out
import itertools
PERMS=list(itertools.permutations(range(4)))
def key(b):return min(tuple(sorted(((c&~3)|p[c&3] for c in b),reverse=True)) for p in PERMS)
POTS={'btn-bb3':(5,1,7.5),'btn-sb3':(5,0,7.5),'co-btn3':(4,5,5.0)}
