// names used in a module that are declared nowhere in it and are no globals
const fs=require("fs"),acorn=require("internal/deps/acorn/acorn/dist/acorn");
const D=process.argv[2]+"/";let bad=0,n=0;
const G=new Set([...Object.getOwnPropertyNames(globalThis),..."window document location history localStorage sessionStorage indexedDB navigator self caches matchMedia requestAnimationFrame cancelAnimationFrame getComputedStyle innerWidth innerHeight scrollTo scrollBy scrollX scrollY Image Audio AudioContext Worker FileReader Element HTMLElement Node NodeFilter ResizeObserver IntersectionObserver MutationObserver CustomEvent KeyboardEvent PointerEvent visualViewport screen devicePixelRatio addEventListener removeEventListener dispatchEvent CSS Option DOMParser confirm prompt alert open close postMessage importScripts clients skipWaiting registration parent top name arguments undefined Notification speechSynthesis requestIdleCallback cancelIdleCallback DOMException print isSecureContext DOMMatrix onmessage getSelection Range IDBKeyRange".split(" ")]);
for(const f of fs.readdirSync(D).filter(f=>f.endsWith(".js"))){n++;const s=fs.readFileSync(D+f,"utf8");let t;try{t=acorn.parse(s,{ecmaVersion:"latest",sourceType:"module"})}catch(e){console.log("PARSE",f,e.message);continue}
 const dec=new Set(),use=new Map();
 const pat=p=>{if(!p)return;if(p.type==="Identifier")dec.add(p.name);else if(p.type==="ObjectPattern")p.properties.forEach(q=>pat(q.type==="RestElement"?q.argument:q.value));else if(p.type==="ArrayPattern")p.elements.forEach(pat);else if(p.type==="AssignmentPattern")pat(p.left);else if(p.type==="RestElement")pat(p.argument)};
 const walk=(x,par,key)=>{if(!x||typeof x!=="object")return;if(Array.isArray(x)){x.forEach(y=>walk(y,par,key));return}if(!x.type)return;
  if(x.type==="VariableDeclarator")pat(x.id);if(/Function/.test(x.type)){if(x.id)dec.add(x.id.name);x.params.forEach(pat)}if(/^Class/.test(x.type)&&x.id)dec.add(x.id.name);if(x.type==="CatchClause")pat(x.param);if(/^Import.*Specifier$/.test(x.type)){dec.add(x.local.name);return}
  if(x.type==="ExportSpecifier"&&par.source)return;
  if(x.type==="Identifier"){if((par.type==="MemberExpression"&&key==="property"&&!par.computed)||(/^(Property|MethodDefinition|PropertyDefinition)$/.test(par.type)&&key==="key"&&!par.computed)||/Labeled|Break|Continue|MetaProperty/.test(par.type)||(par.type==="ExportSpecifier"&&key==="exported"))return;if(!use.has(x.name))use.set(x.name,x.start);return}
  for(const k in x)if(k!=="type"&&k!=="start"&&k!=="end")walk(x[k],x,k)};
 walk(t,{},"");
 for(const [k,i] of use)if(!dec.has(k)&&!G.has(k)){bad++;console.log(f+":"+s.slice(0,i).split("\n").length,k)}}
console.log(n, "files,", bad, "names without a source");
process.exit(bad ? 1 : 0);
