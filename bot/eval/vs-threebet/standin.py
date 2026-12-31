# BB-SIZES pots: solved move of the other raiser against slope x change of equity. Uses e2.txt (ranges 9..14: co chart tight wide, btn chart tight wide)
from measure import *
wt=json.load(open('w24.json'))
def pots(z,o):
    V={}
    for p in glob.glob(f'out/{z}/a/s/{o}-c-*.txt'):
        b=p[:-4].rsplit('-',1)[1];s={}
        for l in open(p):
            w=l.split()
            if w[0]!='0' or w[0]=='board':continue
            c=cls(int(w[1]));k=float(w[5]);a=s.setdefault(c,[0,0,0]);a[0]+=k*float(w[3]);a[1]+=k;a[2]+=float(w[2])*k
        V[key([card(b[i:i+2]) for i in (0,2,4)])]={h:(a[0]/a[1],a[1]) for h,a in s.items() if a[1] and a[2]/a[1]>=.05}
    return V
w={key([card(b[i:i+2]) for i in (0,2,4)]):x for b,x in wt.items()}
allr=[]
for q0,o in ((9,'co'),(12,'btn')):
    Q=table('e2.txt',q0);A=total(Q)
    for z,x,q in (('2','wide',q0+2),('3','tight',q0+1)):
        V,X=pots(z,o),pots(z+'x',o);B=total(table('e2.txt',q));assert set(V)==set(w)==set(X),(len(V),len(w))
        hands=sorted({h for f in V for h in V[f]});b=slopes(V,Q,w,hands);r=[]
        for h in hands:
            l=[(w[f]*V[f][h][1],X[f][h][0]-V[f][h][0]) for f in w if h in V[f] and h in X[f]];t=sum(a for a,_ in l)
            if not t:continue
            real=sum(a*d for a,d in l)/t;s=b[fam(h)];fake=s[0]*(B[h][0]-A[h][0])+s[1]*(B[h][1]-A[h][1]);r.append((h,real,fake))
        m=lambda f:sum(f(a) for a in r)/len(r)
        ab=(m(lambda a:abs(a[1])),m(lambda a:abs(a[2])),m(lambda a:abs(a[1]-a[2])));allr+=r
        print(z,o,x,len(r),'hands: solved move %.3f, stand-in %.3f, apart %.3f; mean solved %+.3f stand-in %+.3f'%(*ab,m(lambda a:a[1]),m(lambda a:a[2])),'furthest',sorted(r,key=lambda a:-abs(a[1]-a[2]))[:3])
a=sum(abs(x[1]) for x in allr);d=sum(abs(x[1]-x[2]) for x in allr);print('ALL apart/solved = %.2f'%(d/a),'-> counts','once' if d<=a/2 else 'DOUBLE');open('double.txt','w').write('1' if d<=a/2 else '2')
