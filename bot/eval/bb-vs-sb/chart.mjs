// The charts' own shares for the big blind, before the app puts any measured play in their place.
globalThis.pokeyAllSpots=false;
const {load}=await import(new URL("../../../trainer/test/tutor/app.mjs",import.meta.url));
const [E,C]=await Promise.all(["engine.js","cards.js"].map(load));
import fs from "node:fs";const pf=await E.chartPreflop("f f f f r3".split(" "),{players:6,stack:100}),o={};
pf.grid.forEach((q,k)=>{if(!q)return;const s=q.reduce((a,b)=>a+b,0),n=[0,0,0];q.forEach((x,i)=>(n[{f:0,c:1}[pf.acts[i].t]??2]+=x/s));o[C.className(k)]=n;});
console.log(pf.acts.map(a=>a.t+(a.to??"")).join(" "));fs.writeFileSync("chart.json",JSON.stringify(o));process.exit(0)
