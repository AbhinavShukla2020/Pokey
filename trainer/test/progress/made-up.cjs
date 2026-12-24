// A made-up history for tests: (hands, days) to session documents, always the same. `off`: answers of today, whose solution's distance is kept.
module.exports=(n=700,days=40)=>{let seed=11;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
const pots=[["raised pot",.55],["3-bet pot",.2],["limped pot",.1],["4-bet pot",.03]];const pick=(l)=>{let x=r()*l.reduce((s,y)=>s+y[1],0);for(const y of l)if((x-=y[1])<0)return y[0];return l[0][0]};
const out={};const now=Date.now();const per=Math.ceil(n/(days*.6));let made=0;
for(let d=days;d>=0&&made<n;d--){if(r()<.4)continue;const start=now-d*864e5-36e5;const hands=[];
for(let i=0;i<per;i++){made++;const used=[];const card=()=>{let c;do c=Math.floor(r()*52);while(used.includes(c));used.push(c);return c};const c=[card(),card()].sort((a,b)=>b-a);const good=1-d/days*.35;
const t=start+i*4e4;
if(r()<.33){const k=pick([["f f f",.3],["f f f r2.5 f",.3],["f f r2.5",.2],["f f r2.5 r7.5 f f",.12],["c f f",.1]]);const p={"f f f":"BTN","f f f r2.5 f":"BB","f f r2.5":"BTN","f f r2.5 r7.5 f f":"CO","c f f":"BTN"}[k];const miss=r()>.72+.15*good;const mix=r()<.4;
hands.push({t,k:"pf|"+k,d:"open",s:0,c,b:[],p,a:miss?0:1,acts:k==="f f f"?["f","r2.5"]:["f","c","r9"],f:k==="f f f"?(mix?[20,80]:[2,98]):(mix?[15,70,15]:[3,95,2]),e:null,g:miss?"mistake":"best",l:null,pot:4,n:p+" "+({"f f f":"first in","f f f r2.5 f":"vs BTN open","f f r2.5":"vs CO open","f f r2.5 r7.5 f f":"vs BTN 3-bet","c f f":"vs UTG limp"}[k]),conf:r()<.5?"sure":"guess"});continue}
const s=pick([[1,.5],[2,.3],[3,.2]]);const ip=r()<.55;const face=r()<.5;const hard=r()<.55;const pot=pick(pots);const b=Array.from({length:s+2},card);
const bad={3:.45,2:.3,1:.2}[s]*(face?1.2:.7)*(hard?1.3:.35)*(1.5-good*.7)*(pot==="3-bet pot"?1.25:1);const miss=r()<bad;const P={1:6,2:14,3:30}[s]*(pot==="3-bet pot"?3:1);const l=hard?P*(.01+r()*.05):P*(.1+r()*.2);
const acts=face?["f","c","r"+(P*1.1).toFixed(1)]:["x","b"+(P/3).toFixed(1),"b"+(P*.75).toFixed(1)];const e=face?[0,l,l-.2]:[l+1,1,.9];const top=face?1:0;
hands.push({t,k:"btn-bb-x|0."+i,off:5e-4,d:face?["","vs-cbet","turn-defence","river-call"][s]:["","cbet-ip","turn-barrel","river-bet"][s],s,c,b,p:ip?"BTN":"BB",a:miss?(face?0:1):top,acts,f:face?[4,88,8]:[80,14,6],e,g:miss?(l/P>.08?"blunder":l/P>.025?"mistake":"inaccuracy"):"best",l:miss?l:0,pot:+P.toFixed(1),n:(ip?"BTN vs BB, ":"BB vs BTN, ")+pot,...(r()<.03&&{star:true})});}
out["s"+d]={start,drill:"mixed",mode:"endless",hands,at:start}}
return out};
