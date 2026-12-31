# the 3-bettor with an eighth fewer (weakest against the caller) and more combos
from lib import *
def eq(path,q):
    e={h:[0,0] for h in ALL}
    for l in open(path):
        w=l.split()
        if int(w[4])!=q:continue
        n=int(w[3])
        for h in ALL:
            i=5+2*num(h);e[h][0]+=n*float(w[i])*float(w[i+1]);e[h][1]+=n*float(w[i+1])
    return {h:a/b if b else 0 for h,(a,b) in e.items()}
for q,m in enumerate(POTS):
    e=eq('e1.txt',q);w=[float(x) for x in open(f'r-{m}-foe.txt')];tot=sum(w)
    cut=tot/8;t=w[:]
    for h in sorted((h for h in ALL if any(w[c] for c in CARDS[h])),key=lambda h:e[h]):
        s=sum(t[c] for c in CARDS[h]);k=min(1,cut/s) if s else 0
        for c in CARDS[h]:t[c]*=1-k
        cut-=k*s
        if k:print(m,'without',h,round(k,2),end='; ')
    lo,hi=0,1
    for _ in range(40):
        x=(lo+hi)/2
        if sum(min(1,y+x) for y in w)-tot>tot/8:hi=x
        else:lo=x
    print('\n',m,'everything in at',round(x,4))
    for n,v in (('tight',t),('wide',[min(1,y+x) for y in w])):open(f'r-{m}-{n}.txt','w').write('\n'.join(f'{y:.5f}' for y in v))
