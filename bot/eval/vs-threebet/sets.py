"""A call of a 3-bet over a fold with five sets of ranges: ../VS-THREEBET-SETS.md. In an empty folder, with PYTHONPATH here, FLOPS empty or a folder of more app flops, SETS the folder of the other solves:
  sets.py ranges    writes r-POT_SET.txt and boards.json; then   eq e5.txt $(cat order.txt)   and w.mjs, sets-chart.mjs
  sets.py           values, errors, marks: sets.json, and the tables on screen. Nothing is solved."""
from measure import *
SETS=os.environ['SETS'];NAMES=['app','long','dec23','s102','s103'];LEAST=10
P={'btn-bb3':(5,1,7.5),'btn-sb3':(5,0,7.5),'co-bb3':(4,1,7.5)}
T95=[0,12.71,4.30,3.18,2.78,2.57,2.45,2.36,2.31,2.26,2.23,2.20,2.18,2.16,2.14,2.13,2.12,2.11,2.10,2.09,2.09,2.08,2.07,2.07,2.06,2.06,2.06,2.05,2.05,2.05]
t95=lambda n:T95[n-1] if n<=30 else 2.05
def solved(m,s):
    return {key([card(b[i:i+2]) for i in (0,2,4)]):p for p in sorted(glob.glob(f'{SETS}/{m}_{s}-*.bin')) for b in [p[-10:-4]]}
def foe_range(m,fs):
    t=[0]*1326
    for p in fs.values():
        h,_=load(p);i=h['seats'].index(P[m][1])
        for c,w in zip(h['hands'][i],h['weights'][i]):t[c]=max(t[c],w/1000)
    return t
def prepare():
    order=[];boards={}
    for m in P:
        app=files(m);boards[m]=[''.join(R[c>>2]+'cdhs'[c&3] for c in b) for b in sorted(app)]
        for s in NAMES:
            fs=app if s=='app' else solved(m,s);assert set(fs)<=set(app),(m,s)
            n=f'r-{m}_{s}.txt';open(n,'w').write('\n'.join(f'{x:.5f}' for x in foe_range(m,fs)));order.append(n)
            print(m,s,len(fs),'flops; 3-bettor %.0f combos'%sum(float(x) for x in open(n)))
    json.dump(boards,open('boards.json','w'));open('order.txt','w').write(' '.join(order))
def mean(V,Q,w,ks,h):
    l=[(w[k]*V[k][h][1],V[k][h][0],Q[k][1][h][0]) for k in ks];t=sum(x[0] for x in l)
    return [sum(x[0]*y for x,y in zip(l,ys))/t for ys in ([x[1] for x in l],[x[2] for x in l],[x[2]**2 for x in l])]
def pot(m,q0):
    me,foe,cost=P[m];app=files(m);ks=sorted(app);w=dict(zip(ks,json.load(open('weights.json'))[m]))
    fs={s:app if s=='app' else solved(m,s) for s in NAMES};shared=sorted(set.intersection(*(set(f) for f in fs.values())))
    V,Q,A={},{},{}
    for i,s in enumerate(NAMES):
        fw=[float(x) for x in open(f'r-{m}_{s}.txt')];Q[s]=table('e5.txt',q0+i);A[s]=total(Q[s]);V[s]={k:values(fs[s][k],me,foe,fw) for k in (ks if s=='app' else shared)}
    size=load(app[ks[0]])[0]['pot'];floor=math.hypot(.02*size,.03)
    hands=sorted({h for f in V['app'].values() for h in f},key=lambda h:-A['app'][h][0]);hands=[h for h in hands if sum(h in f for f in V['app'].values())>len(ks)/2]
    full,b,se=jack(V['app'],Q['app'],w,A['app'],hands);out={}
    for h in hands:
        v,raw,_=full[h];s0=b[fam(h)];r={'app':(v-cost,math.hypot(se[h],floor),0)}
        for s in NAMES[1:]:
            use=[k for k in shared if h in V[s][k] and h in V['app'][k]];n=len(use)
            if n<LEAST or not A[s][h]:continue
            def diff(l):
                x,y=mean(V[s],Q[s],w,l,h),mean(V['app'],Q['app'],w,l,h)
                return x[0]-y[0]+sum(s0[i]*((A[s][h][i]-A['app'][h][i])-(x[1+i]-y[1+i])) for i in (0,1))
            d=diff(use);p=[diff([k for k in use if k!=g]) for g in use];a=sum(p)/n;e=t95(n)*math.sqrt((n-1)/n*sum((x-a)**2 for x in p))
            r[s]=(v-cost+d,math.sqrt(se[h]**2+e**2+floor**2),e)
        out[h]=dict(raw=raw-cost,flop=se[h],floor=floor,sets=r,chart=json.load(open('chart.json'))[m][h],shared=len(shared),app=len(ks))
    return out
def mark(x,names=NAMES):
    r=x['sets']
    if any(s not in r for s in names):return 'close'
    side={('call' if v>0 else 'fold') if abs(v)>max(e,.05) else None for v,e,_ in (r[s] for s in names)}
    if len(side)>1 or None in side:return 'close'
    k=side.pop();return k if (x['raw']>0)==(k=='call') else 'close'
def weakest(x):return min(((v,e,d,s) for s,(v,e,d) in x['sets'].items()),key=lambda y:abs(y[0])/y[1])
def needed(x):
    """shared flops at which every set would be sure, or None; '-' if the sets differ in sign"""
    r=x['sets']
    if len(r)<5 or len({v>0 for v,_,_ in r.values()})>1:return '-'
    n=0
    for v,e,d in r.values():
        left=v*v-x['flop']**2-x['floor']**2
        if left<=0:return None
        n=max(n,x['shared']*d*d/left)
    return math.ceil(n)
def main():
    old={}
    for l in open(HERE+'/../vs-threebet-marks.tsv'):
        q=l.rstrip().split('\t')
        if l[0]!='#' and q[0]!='pot':old[q[0],q[2]]=q[8]
    res={}
    for i,m in enumerate(P):
        o=res[m]=pot(m,5*i);n=odd=far=0
        for left in NAMES[1:]:
            for h,x in o.items():
                k=mark(x,[s for s in NAMES if s!=left])
                if k=='close' or left not in x['sets']:continue
                v,e,_=x['sets'][left];n+=1
                if (v>0)!=(k=='call'):odd+=1;far+=abs(v)>e;print('  truth check:',m,h,k,'by four;',left,f'{v:+.2f}±{e:.2f}')
        comb=lambda h:len(CARDS[h])
        for h,x in o.items():
            x['new']=mark(x);x['old']=old.get((m,h));x['back']=x['old'] in ('call','fold') and any((v>0)!=(x['old']=='call') for v,_,_ in x['sets'].values());x['need']=needed(x);x['weak']=weakest(x)
        call=sum(comb(h)*x['chart'][1] for h,x in o.items());dead=sum(comb(h)*x['chart'][1] for h,x in o.items() if x['new']=='fold')
        any_=next(iter(o.values()));print(f"\n== {m}: {any_['app']} app flops, {any_['shared']} shared; {len(o)} hands; truth check {odd} of {n} turned, {far} beyond the error; chart calls that are clear folds {100*dead/call:.0f}%")
        for h in ('AA','KK','QQ','AKs','AQs','JJ','TT'):
            if h in o and (o[h]['new']=='fold' or min(v for v,_,_ in o[h]['sets'].values())<0):print('  STRONG HAND BELOW A FOLD',h,o[h]['sets'])
        for h,x in o.items():print(f"{h:4}{'/'.join(str(round(100*c)) for c in x['chart'][:3]):>10} old {str(x['old']):5} new {x['new']:5}{' BACK' if x['back'] else '     '} need {str(x['need']):>5} | "+' '.join(f'{s} {v:+.2f}±{e:.2f}' for s,(v,e,_) in x['sets'].items()))
    json.dump(res,open('sets.json','w'))
if __name__=='__main__':prepare() if sys.argv[1:]==['ranges'] else main()
