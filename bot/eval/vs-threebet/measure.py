from lib import *
import sys,random
def fam(h):return 'p' if len(h)==2 else h[2]
def table(path,q):
    """per flop key: (n, {hand:(eq, mass)})"""
    o={}
    for l in open(path):
        w=l.split()
        if int(w[4])==q:o[key([int(x) for x in w[:3]])]=(int(w[3]),{h:(float(w[5+2*num(h)]),float(w[6+2*num(h)])) for h in ALL})
    return o
def total(t):
    """over all flops: hand -> mean equity, mean of its square"""
    o={}
    for h in ALL:
        a=sum(n*x[h][1] for n,x in t.values())
        o[h]=(sum(n*x[h][1]*x[h][0] for n,x in t.values())/a,sum(n*x[h][1]*x[h][0]**2 for n,x in t.values())/a) if a else None
    return o
def values(p,me,foe,foew):
    """what each hand class wins from the flop on in one solved pot"""
    head,data=load(p);nodes={tuple(x['s']):x for x in head['nodes']};H=head['hands']
    def read(x):
        na,nh=len(x['acts']),len(H[x['p']]);f=data[x['off']:x['off']+na*nh];v=struct.unpack(f'<{na*nh}h',data[x['off']+na*nh:x['off']+3*na*nh])
        fr=[[f[a*nh+i]/200 for i in range(nh)] for a in range(na)]
        return fr,[sum(fr[a][i]*v[a*nh+i] for a in range(na) if fr[a][i])/100 if v[i]!=-32768 else None for i in range(nh)]
    root=nodes[()];first=root['p'];i=head['seats'].index(me);fr,val=read(root);b=[card(head['board'][j:j+2]) for j in (0,2,4)]
    if i==first:out=val
    else:
        after={a:read(nodes[(a,)])[1] for a in range(len(root['acts'])) if (a,) in nodes};out=[]
        tot={a:0 for a in range(len(root['acts']))};by={a:[0]*52 for a in tot};wt=[w/1000 for w in head['weights'][first]];ex={a:{} for a in tot}
        for j,c in enumerate(H[first]):
            for a in tot:
                x=wt[j]*fr[a][j];tot[a]+=x;ex[a][c]=x
                for k in COMBO[c]:by[a][k]+=x
        for j,c in enumerate(H[i]):
            x,y=COMBO[c];g={a:tot[a]-by[a][x]-by[a][y]+ex[a].get(c,0) for a in tot};t=sum(g.values())
            miss=sum(v for a,v in g.items() if a not in after or after[a][j] is None)
            out.append(sum(g[a]*after[a][j] for a in after if after[a][j] is not None)/(t-miss) if t>0 and miss<.02*t else None)
    # mass: the 3-bettor's hands left
    T=sum(foew[c] for c in range(1326) if not set(COMBO[c])&set(b));B=[0]*52
    for c in range(1326):
        if foew[c] and not set(COMBO[c])&set(b):
            for k in COMBO[c]:B[k]+=foew[c]
    s={}
    for c,v in zip(H[i],out):
        if v is None:continue
        x,y=COMBO[c];m=T-B[x]-B[y]+foew[c];a=s.setdefault(cls(c),[0,0]);a[0]+=m*v;a[1]+=m
    return {h:(a/m,m) for h,(a,m) in s.items() if m>0}
def slopes(V,Q,w,hands):
    """value on equity and its square, within hands: one pair of slopes for each family"""
    o={}
    for g in 'pso':
        A=[[0,0],[0,0]];r=[0,0]
        for h in hands:
            if fam(h)!=g:continue
            l=[(w[f]*V[f][h][1],Q[f][1][h][0],V[f][h][0]) for f in w if h in V[f]];t=sum(x[0] for x in l)
            if not t:continue
            m=[sum(k*z for k,z in ((x[0],y(x)) for x in l))/t for y in (lambda x:x[1],lambda x:x[1]**2,lambda x:x[2])]
            for k,e,v in l:
                d=(e-m[0],e*e-m[1]);k/=t
                for i in (0,1):
                    r[i]+=k*d[i]*(v-m[2])
                    for j in (0,1):A[i][j]+=k*d[i]*d[j]
        D=A[0][0]*A[1][1]-A[0][1]**2
        o[g]=((r[0]*A[1][1]-r[1]*A[0][1])/D,(A[0][0]*r[1]-A[0][1]*r[0])/D) if D>1e-12 else (0,0)
    return o
def average(V,Q,w,all_,hands):
    b=slopes(V,Q,w,hands);o={}
    for h in hands:
        l=[(w[f]*V[f][h][1],Q[f][1][h][0],V[f][h][0]) for f in w if h in V[f]];t=sum(x[0] for x in l)
        raw,e,e2=[sum(x[0]*y for x,y in zip(l,ys))/t for ys in ([x[2] for x in l],[x[1] for x in l],[x[1]**2 for x in l])]
        s=b[fam(h)];o[h]=(raw+s[0]*(all_[h][0]-e)+s[1]*(all_[h][1]-e2),raw,e)
    return o,b
def jack(V,Q,w,all_,hands):
    full,b=average(V,Q,w,all_,hands);n=len(w);part=[average(V,Q,{f:x for f,x in w.items() if f!=g},all_,hands)[0] for g in w]
    se={}
    for h in hands:
        l=[p[h][0] for p in part];m=sum(l)/n;se[h]=2*math.sqrt((n-1)/n*sum((x-m)**2 for x in l))
    return full,b,se
