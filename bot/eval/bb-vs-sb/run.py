# Marks for the big blind against the small blind's raise, by the rule of BB-VS-SB.md. NEW: folder of flops never used, SOLVED: folder with the ten flops solved for other raisers.
from measure import *
import sys
COST,POT=2,6;OTHERS=['tight','wide','dec23','long','s102','s103','next']
fw=[float(x) for x in open('r-sb.txt')];Q=table('e1.txt',1);A=total(Q)
T={n:total(table('e2.txt' if n=='tight' else 'e1.txt',0 if n=='tight' else 1+OTHERS.index(n))) for n in OTHERS}
W8=json.load(open('weights.json'));fs=files('sb-bb');ks=sorted(fs);w=dict(zip(ks,W8['sb-bb']));V={k:values(fs[k],1,0,fw) for k in ks}
chart=json.load(open('chart.json'))
hands=sorted({h for f in V for h in V[f]},key=lambda h:-A[h][0]);hands=[h for h in hands if sum(h in V[f] for f in V)>len(V)/2]
full,b,se=jack(V,Q,w,A,hands);ok=True
def test(name,good,text):
    global ok;ok&=good;print('PASS' if good else 'FAIL',name+':',text)
move=lambda h,t:b[fam(h)][0]*(t[h][0]-A[h][0])+b[fam(h)][1]*(t[h][1]-A[h][1])
# 1. the flops
gap=[full[h][2]-A[h][0] for h in hands];m=sum(map(abs,gap))/len(gap);test('equity on the chosen flops',m<=.01,f'{m:.4f} off on average, {sum(gap)/len(gap):+.4f} with its sign, at most {max(map(abs,gap)):.4f}')
half=[jack(V,Q,{k:w[k] for j,k in enumerate(ks) if j%2==i},A,hands) for i in (0,1)]
far=[h for h in hands if abs(half[0][0][h][0]-half[1][0][h][0])>math.hypot(half[0][2][h],half[1][2][h])];test('halves',len(far)<=.05*len(hands),f'{len(far)} of {len(hands)} hands apart: {far}')
# 2. the stand-in, on the ten flops solved for two other raisers
real=[];ten={}
for n in ('dec23','long'):
    X={key([card(p[-10+i:-8+i]) for i in (0,2,4)]):p for p in glob.glob(os.environ['SOLVED']+f'/**/sb-bb_{n}-*.bin',recursive=True)};g=[float(x) for x in open(f'r-{n}.txt')];Qn=table('e1.txt',1+OTHERS.index(n))
    U={k:values(p,1,0,g) for k,p in X.items() if k in V};d=[]
    for h in hands:
        l=[(w[k]*V[k][h][1],U[k][h][0]-V[k][h][0],Qn[k][1][h][0],Q[k][1][h][0]) for k in U if h in U[k] and h in V[k]];t=sum(x[0] for x in l)
        if not t:continue
        s=b[fam(h)];d.append((h,sum(x[0]*x[1] for x in l)/t,sum(x[0]*(s[0]*(x[2]-x[3])+s[1]*(x[2]**2-x[3]**2)) for x in l)/t))
    print(f"  {n}: {len(U)} flops, solved move {sum(abs(x[1]) for x in d)/len(d):.3f} ({sum(x[1] for x in d)/len(d):+.3f}), stand-in {sum(abs(x[2]) for x in d)/len(d):.3f} ({sum(x[2] for x in d)/len(d):+.3f}), apart {sum(abs(x[1]-x[2]) for x in d)/len(d):.3f}; furthest",[(h,round(a,2),round(c,2)) for h,a,c in sorted(d,key=lambda x:-abs(x[1]-x[2]))[:4]]);real+=d
miss=sum(abs(x[1]-x[2]) for x in real)/sum(abs(x[1]) for x in real);DB=1 if miss<=.5 else 2;print(f'  the stand-in misses {100*miss:.0f}% of the move: counts {DB} time(s)')
# 3. marks
def judge(v,raw,flop,other,h,alone):
    e=math.sqrt(flop**2+(DB*other)**2+(.02*POT)**2+.03**2);lim=max(e,.05);k='call' if v>lim and raw>0 else 'fold' if v<-lim and raw<0 else 'close';why=''
    if k!='close' and not all((v+DB*x)*(1 if k=='call' else -1)>max(flop,.05) for x in alone.values()):k,why='close','another raiser'
    return e,k,why
out={}
for h in hands:
    v,raw,_=full[h];v-=COST;raw-=COST;mv={n:move(h,T[n]) for n in OTHERS};far=max(mv,key=lambda n:abs(mv[n]));e,k,why=judge(v,raw,se[h],abs(mv[far]),h,mv)
    out[h]=dict(v=v,raw=raw,flop=se[h],other=abs(mv[far]),who=far,err=e,mark=k,why=why,eq=A[h][0],chart=chart[h])
new={}
for i in (0,1):
    for h in hands:
        v,raw,_=half[i][0][h];mv={n:move(h,T[n]) for n in OTHERS};new[i,h]=judge(v-COST,raw-COST,half[i][2][h],max(map(abs,mv.values())),h,mv)[1]
cross=[h for h in hands for i in (0,1) if {new[i,h],out[h]['mark']}=={'call','fold'}];test('half as many flops',not cross,f'call to fold or back: {cross}; clear marks with a half {[sum(new[i,h]!="close" for h in hands) for i in (0,1)]}, with all {sum(out[h]["mark"]!="close" for h in hands)}')
# 4. flops never used
D=[]
for p in sorted(glob.glob(os.environ['NEW']+'/**/sb-bb-*.bin',recursive=True)):
    k=key([card(p[-10+i:-8+i]) for i in (0,2,4)])
    if k in V:continue
    x=values(p,1,0,fw);n=d=0
    for h in hands:
        if h not in x:continue
        q=x[h][1]*len(CARDS[h])*chart[h][1];s=b[fam(h)];e=Q[k][1][h][0];guess=full[h][1]+s[0]*(e-full[h][2])+s[1]*(e*e-sum(w[f]*V[f][h][1]*Q[f][1][h][0]**2 for f in V if h in V[f])/sum(w[f]*V[f][h][1] for f in V if h in V[f]))
        n+=q;d+=q*(x[h][0]-guess)
    D.append(d/n)
if len(D)>2:
    m=sum(D)/len(D);s=math.sqrt(sum((x-m)**2 for x in D)/(len(D)-1)/len(D));test('flops never used',abs(m)<=2*s,f'{len(D)} flops, off by {m:+.3f} bb on average, standard error {s:.3f}; one by one {[round(x,2) for x in D]}')
call=sum(len(CARDS[h])*chart[h][1] for h in hands);dead=sum(len(CARDS[h])*chart[h][1] for h in hands if out[h]['mark']=='fold')/call;test('chart calls that are clear folds',dead<=.3,f'{100*dead:.0f}%')
bad=[h for h in ('AA','KK','QQ','AKs','AQs','JJ','TT') if h in out and out[h]['v']<=0];test('the best hands call',not bad,f'{[h for h in ("AA","KK","QQ","AKs","AQs","JJ","TT") if h in out]} are in it, not worth it: {bad}')
print('\n'+('NOTHING FAILED' if ok else 'THE POT STAYS CLOSED'),len(ks),'flops')
for k in ('call','fold','close'):print(k,sum(x['mark']==k for x in out.values()),' '.join(f"{h}({x['v']:+.2f}±{x['err']:.2f};{'/'.join(str(round(100*y)) for y in x['chart'][:3])}{';'+x['why'] if x['why'] else ''})" for h,x in out.items() if x['mark']==k))
print('largest move by',{n:sum(x['who']==n for x in out.values()) for n in OTHERS})
json.dump(dict(ok=ok,flops=len(ks),hands=out),open('marks.json','w'))
