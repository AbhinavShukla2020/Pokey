// share of plays (kinds) that get a grade, weighted by how often place and hand come up, at places dealt; and hands where the solver's own play gets a grade
const T=new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots=true;
const {load,stop}=await import(T+"test/tutor/app.mjs");
const [L,M,MW,C]=await Promise.all(["multiway-lib","model","multiway","cards"].map(f=>load(f+".js"))); await MW.pots;
for(const e of (await L.multiIndex()).filter(x=>x.live===3)){const pot=await L.openPot(e.id);const o={};
 for(const s of pot.streets)for(const x of s.nodes){if(x.in.reduce((t,q)=>t+q,0)<3||x.acts.length<2||x.odds<.01)continue;const v=pot.node(s.k,x.s)?.priced();if(!v||(v.doubt===null&&!v.marked))continue;
  const r=v.reach[v.p];let all=0;for(const[c]of v.hands)all+=r[c];
  const k=v.street+(v.toCall>0?" bet":" none");const a=(o[k]??={n:0,w:0,g:0,best:0});a.n++;
  for(const[c,y]of v.hands){if(!(r[c]>0))continue;const d=MW.decision(v,[...C.COMBOS[c]].reverse());const w=x.odds*r[c]/all;a.w+=w;
   const kinds=[...new Set(d.acts.map(M.kindOf))];a.g+=w*kinds.filter(q=>M.counts(M.grade(d,d.acts.findIndex(z=>M.kindOf(z)===q),{simple:true}))).length/kinds.length;
   a.best+=w*M.counts(M.grade(d,M.mainOf(d),{simple:true}));}}
 for(const[k,a]of Object.entries(o))console.log(e.id,k,"places",a.n,"plays graded",(100*a.g/a.w).toFixed(0)+"%","solver's play graded",(100*a.best/a.w).toFixed(0)+"%");}
stop();process.exit();
