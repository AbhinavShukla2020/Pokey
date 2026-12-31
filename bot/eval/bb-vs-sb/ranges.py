# the two ranges of the solved pot, and the seven other raisers; `tight` needs e1.txt
import sys
from lib import *
def write(n,w):open(f'r-{n}.txt','w').write('\n'.join(f'{x:.5f}' for x in w))
def read(n):return [float(x) for x in open(f'r-{n}.txt')]
if sys.argv[1]=='first':
    t={0:[0]*1326,1:[0]*1326};fs=files('sb-bb')
    for p in fs.values():
        h,_=load(p);assert h['charts']=='a112a276d6966d89527cc8439c3f6202' and h['pot']==6 and ' '.join(h['line'])=='f f f f r3 c',p
        for i,s in enumerate(h['seats']):
            for c,w in zip(h['hands'][i],h['weights'][i]):t[s][c]=max(t[s][c],w/1000)
    write('sb',t[0]);write('bb',t[1]);R_=json.load(open(HERE+'/../bb-vs-sb/raisers.json'))
    for n,r in R_.items():
        v=[r.get(cls(c),0) for c in range(1326)]
        if n=='app':assert max(abs(a-b) for a,b in zip(v,t[0]))<.01,'the stored flops have another raiser'
        else:write(n,v)
        print(n,round(sum(v)),'combos')
    w=t[0];tot=sum(w);lo,hi=0,1
    for _ in range(40):
        x=(lo+hi)/2
        if sum(min(1,y+x) for y in w)-tot>tot/8:hi=x
        else:lo=x
    write('wide',[min(1,y+x) for y in w])
else:
    from measure import table,total
    e=total(table('e1.txt',0));w=read('sb');cut=sum(w)/8;out=[]
    for h in sorted((h for h in ALL if any(w[c] for c in CARDS[h])),key=lambda h:e[h][0]):
        s=sum(w[c] for c in CARDS[h]);k=min(1,cut/s)
        if k<=0:break
        for c in CARDS[h]:w[c]*=1-k
        cut-=k*s;out.append(h)
    write('tight',w);print('tight goes without',' '.join(out))
