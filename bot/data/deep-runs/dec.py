"""What the chart's choice loses, hand by hand: python3 dec.py dec_live_btn_1.txt dec_live_btn_2.txt
Values are bb over folding, means of the repeats. The margin is two errors: that of measuring and that between repeats."""
import sys
D={}
for f in sys.argv[1:]:
    for l in open(f):
        w=l.split()
        if w and w[0]=="hand":
            x=list(map(float,w[2:])); n=3
            D.setdefault(w[1],[]).append((x[0],x[1:4],x[4:7],[x[7+2*i] for i in range(n)],[x[8+2*i] for i in range(n)],[x[13+2*i] for i in range(n)],[x[14+2*i] for i in range(n)]))
N=("fold","call","3-bet"); R={}
k=len(sys.argv)-1
# spread between repeats, pooled over hands, for call and 3-bet
sp=[0,0,0]
if k>1:
    for i in (1,2): sp[i]=(sum((d[0][3][i]-d[1][3][i])**2/2 for d in D.values())/len(D))**.5
else: sp=[0,.15,.3]
for which,name in ((3,"both sides well trained"),(5,"against the chart's own opener")):
    T=L=Lt=0; rows=[]
    for h,d in D.items():
        c=d[0][0]; q=d[0][1]; s=sum(q) or 1; q=[x/s for x in q]
        v=[sum(x[which][i] for x in d)/len(d) for i in range(3)]
        e=[2*max(sp[i],(sum(x[which+1][i]**2 for x in d)/len(d))**.5)/len(d)**.5 for i in range(3)]
        b=max(range(3),key=lambda i:v[i]); loss=v[b]-sum(a*x for a,x in zip(q,v)); t=max(range(3),key=lambda i:q[i])
        T+=c; L+=c*loss; Lt+=c*(v[b]-v[t]); rows.append((h,c,q,v,e,b,t,loss,d))
    print(f"== {name}: the chart's mix loses {L/T:.3f} bb a decision, its commonest choice {Lt/T:.3f}")
    if which==3:
        print(f"   spread between repeats: call {sp[1]:.2f}, 3-bet {sp[2]:.2f}")
    for a,label in ((0,"folds"),(1,"calls"),(2,"3-bets")):
        g=sum(r[1]*r[2][a] for r in rows); print(f"   where it {label} ({g/T:.0%} of hands): loses {sum(r[1]*r[2][a]*(r[3][r[5]]-r[3][a]) for r in rows)/max(g,1e-9):.3f} on average; most: "+", ".join(f"{r[0]} {r[3][r[5]]-r[3][a]:.2f} ({N[r[5]]} better, ±{(r[4][r[5]]**2+r[4][a]**2)**.5:.2f}, does it {r[2][a]:.0%})" for r in sorted((r for r in rows if r[2][a]>.1),key=lambda r:r[3][a]-r[3][r[5]])[:12]))
    if which==3:
        sure=[r for r in rows if r[3][r[5]]-r[3][r[6]]>(r[4][r[5]]**2+r[4][r[6]]**2)**.5 and r[3][r[5]]-r[3][r[6]]>.1]
        print("   commonest choice wrong beyond the margin and by over 0.1: "+(", ".join(f"{r[0]} {N[r[6]]}->{N[r[5]]} {r[3][r[5]]-r[3][r[6]]:.2f}" for r in sorted(sure,key=lambda r:r[3][r[6]]-r[3][r[5]])) or "none"))
        print("   accept two (or three) answers, within 0.15 bb of the best: "+", ".join(f"{r[0]} "+"/".join(N[i] for i in range(3) if r[3][r[5]]-r[3][i]<.15) for r in rows if sum(r[3][r[5]]-r[3][i]<.15 for i in range(3))>1))
        print("   chart and values: all hands\n     "+" ".join(f"{r[0]}:{r[3][1]:+.2f}/{r[3][2]:+.2f}" for r in rows)) if "-v" in sys.argv else None
