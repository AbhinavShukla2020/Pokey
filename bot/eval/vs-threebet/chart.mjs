// The charts' own shares, before the app puts the measured play in their place (else a second run would read its own marks).
globalThis.pokeyAllSpots=false;
const W=new URL("../../../trainer",import.meta.url).pathname;
const {load}=await import(W+"/test/tutor/app.mjs");
const [E,C]=await Promise.all(["engine.js","cards.js"].map(load));
import fs from "node:fs";const o={};
for(const [m,l] of [["btn-bb3","f f f r2.5 f r10"],["btn-sb3","f f f r2.5 r10 f"],["co-btn3","f f r2.5 r7.5 f f"]]){
 const pf=await E.chartPreflop(l.split(" "),{players:6,stack:100});o[m]={};
 pf.grid.forEach((q,k)=>{if(!q)return;const s=q.reduce((a,b)=>a+b,0);o[m][C.className(k)]=[q[0]/s,q[1]/s,1-(q[0]+q[1])/s,pf.seats[pf.seat].reach[k]]});}
fs.writeFileSync("chart.json",JSON.stringify(o));process.exit(0)
