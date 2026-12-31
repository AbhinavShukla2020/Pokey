// How decisions of turn and river spread in "Play the hand out" on Hard, and how much the last card tells of the right answer.   node test/practice/late-tells.mjs files...   (written by REC=file node test/practice/whole-hand-count.mjs)
import fs from "node:fs";
const all=process.argv.slice(2).flatMap((f,j)=>JSON.parse(fs.readFileSync(f)).map(x=>({...x,h:j+"."+x.h})));
const rk=c=>c>>2, su=c=>c&3;
export const cls=(b)=>{const c=b.at(-1),r=b.slice(0,-1);const s=r.filter(x=>su(x)===su(c)).length;return rk(c)===undefined?"":r.some(x=>rk(x)===rk(c))?"pairs":s>=2?"flush":r.every(x=>rk(x)<rk(c))?"over":r.some(x=>Math.abs(rk(x)-rk(c))<=2)?"near":"blank"};
// Chi square of card against right answer, against the same with the answers dealt out anew: near 0 the card tells something
const luck=(a)=>{if(a.length<10)return null;const chi=(r)=>{const A={},B={},C={};a.forEach((x,i)=>{const p=cls(x.b),q=r[i];A[p]=(A[p]||0)+1;B[q]=(B[q]||0)+1;C[p+q]=(C[p+q]||0)+1});let s=0;for(const p in A)for(const q in B){const e=A[p]*B[q]/a.length;s+=((C[p+q]||0)-e)**2/e}return s};
 const r=a.map(x=>x.right),was=chi(r);let n=0;for(let k=0;k<2000;k++){const y=[...r];for(let i=y.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[y[i],y[j]]=[y[j],y[i]]}n+=chi(y)>=was-1e-9}return n/2000};
for(const s of [2,3])for(const face of [false,true]){const l=all.filter(x=>x.s===s&&x.face===face);if(!l.length)continue;const g=l.filter(x=>x.right);const t=g.filter(x=>x.wrong.length);
 const cnt=(a,f)=>a.reduce((m,x)=>(m[f(x)]=(m[f(x)]||0)+1,m),{});
 // leave one out: guess the right kind from the situation alone, and with the class of the last card
 const guess=(a,key)=>{let ok=0;for(const x of a){const m=cnt(a.filter(y=>y.h!==x.h&&key(y)===key(x)),y=>y.right);const b=Object.keys(m).sort((p,q)=>m[q]-m[p])[0];ok+=b===x.right}return a.length?Math.round(100*ok/a.length):null};
 console.log(s===2?"turn":"river",face?"facing":"free",{n:l.length,graded:g.length,trap:t.length,right:cnt(t,x=>x.right),card:cnt(l,x=>cls(x.b)),"guess blind %":guess(t,()=>""),"guess by card %":guess(t,x=>cls(x.b)),"this much by luck":luck(t)})}
