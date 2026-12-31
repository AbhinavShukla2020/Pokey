from measure import *
import os,time
W8=json.load(open('weights.json'));DB=float(open('double.txt').read())
chart=json.load(open('chart.json'))
def go(m):
    q=list(POTS).index(m);me,foe,cost=POTS[m];fs=files(m);ks=sorted(fs);w=dict(zip(ks,W8[m]))
    fw=[float(x) for x in open(f'r-{m}-foe.txt')];Q=table('e2.txt',q);A=total(Q);T=[total(table('e2.txt',i)) for i in (3+q,6+q)]
    V={k:values(fs[k],me,foe,fw) for k in ks};pot=load(fs[ks[0]])[0]['pot']
    hands=sorted({h for f in V for h in V[f]},key=lambda h:-A[h][0]);hands=[h for h in hands if sum(h in V[f] for f in V)>len(V)/2]
    full,b,se=jack(V,Q,w,A,hands);out={}
    halves=[];odd=0
    for i in (0,1):
        x={k:w[k] for j,k in enumerate(ks) if j%2==i};halves.append(jack(V,Q,x,A,hands))
    for h in hands:
        v,raw,_=full[h];v-=cost;raw-=cost;s=b[fam(h)];mv=[s[0]*(t[h][0]-A[h][0])+s[1]*(t[h][1]-A[h][1]) for t in T];o=DB*max(map(abs,mv))
        err=math.sqrt(se[h]**2+o**2+(.02*pot)**2+.03**2);lim=max(err,.05)
        mark='call' if v>lim and raw>0 else 'fold' if v<-lim and raw<0 else 'close'
        apart=abs(halves[0][0][h][0]-halves[1][0][h][0]);odd+=apart>math.hypot(halves[0][2][h],halves[1][2][h])
        c=chart[m][h];out[h]=dict(v=v,raw=raw,flop=se[h],other=o,err=err,mark=mark,eq=A[h][0],chart=c)
    comb=lambda h:len(CARDS[h]);call=sum(comb(h)*out[h]['chart'][1] for h in hands);dead=sum(comb(h)*out[h]['chart'][1] for h in hands if out[h]['mark']=='fold')
    print(f'\n== {m}: {len(ks)} flops, pot {pot}; dead calls {100*dead/call:.0f}% ; halves apart {odd} of {len(hands)}')
    for k in ('call','fold','close'):print(k,sum(out[h]['mark']==k for h in hands),' '.join(f"{h}({out[h]['v']:+.2f}±{out[h]['err']:.2f};{'/'.join(str(round(100*x)) for x in out[h]['chart'])})" for h in hands if out[h]['mark']==k))
    return out
def kept(m): # a pot that is done is kept, so a run that was stopped goes on after it
    f=f'part-{m}.json'
    if not os.path.exists(f):
        t=time.time();x=go(m);json.dump(x,open(f+'.new','w'));os.rename(f+'.new',f);print(f'{m}: {time.time()-t:.0f} s',flush=True)
    return json.load(open(f))
if __name__=='__main__': # run.py POT: only that one, kept for the run that puts all together
    if sys.argv[1:]:kept(sys.argv[1])
    else:json.dump({m:kept(m) for m in POTS},open('marks.json','w'))
