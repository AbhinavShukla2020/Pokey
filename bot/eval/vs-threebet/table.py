# marks.json -> ../vs-threebet-marks.tsv, and what changed against the table that was there
import json
from lib import HERE,POTS,files
m=json.load(open('marks.json'));f=HERE+'/../vs-threebet-marks.tsv';old={}
for l in open(f):
    w=l.rstrip('\n').split('\t')
    if l[0]!='#' and w[0]!='pot':old[w[0],w[2]]=(w[8],float(w[6]),float(w[7]),w[1])
head=[l for l in open(f)][:3];n={p:len(files(p)) for p in POTS};rows=[]
for p,l in m.items():
    k=[0,0]
    for h,x in l.items():
        rows.append('\t'.join([p,str(n[p]),h,*(str(round(100*c)) for c in x['chart'][:3]),f"{x['v']:+.3f}",f"{x['err']:.3f}",x['mark'],f"{x['raw']:+.3f}",f"{x['flop']:.3f}",f"{x['other']:.3f}",f"{x['eq']:.3f}"]))
        o=old.get((p,h))
        if o and o[0]!=x['mark']:print(f"{p} {h}: {o[0]} {o[1]:+.2f}±{o[2]:.2f} -> {x['mark']} {x['v']:+.2f}±{x['err']:.2f}");k[0]+=1
        if o and abs(o[1]-x['v'])>o[2]:print(f"{p} {h}: moved beyond its old error, {o[1]:+.2f} -> {x['v']:+.2f}");k[1]+=1
    print(p,'flops',{o[3] for (q,_),o in old.items() if q==p},'->',n[p],'| other marks',k[0],'| beyond the old error',k[1],'| hands gone',[h for (q,h) in old if q==p and h not in l])
open(f,'w').writelines(head+[r+'\n' for r in rows])
