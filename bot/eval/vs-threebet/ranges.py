from lib import *
import sys
def write(n,w):open(f'{S}/r-{n}.txt','w').write('\n'.join(f'{x:.5f}' for x in w))
for m,(me,foe,_) in POTS.items():
    a=[0]*1326;b=[0]*1326;fs=files(m)
    for p in fs.values():
        h,_d=load(p)
        assert h['charts']=='a112a276d6966d89527cc8439c3f6202',p
        for s,t in ((me,a),(foe,b)):
            i=h['seats'].index(s)
            for c,w in zip(h['hands'][i],h['weights'][i]):t[c]=max(t[c],w/1000)
    for n,t in (('me',a),('foe',b)):
        for h in ALL:
            v={round(t[c],2) for c in CARDS[h]};assert max(v)-min(v)<=.02,(m,n,h,v)
        write(f'{m}-{n}',t)
    print(m,len(fs),'flops; caller',len({cls(c) for c in range(1326) if a[c]}),'hands; 3-bettor relative combos %.0f'%sum(b),len({cls(c) for c in range(1326) if b[c]}))
