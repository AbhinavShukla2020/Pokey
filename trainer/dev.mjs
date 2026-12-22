// Serves the app for testing, with no caching: node trainer/dev.mjs 8123
import http from 'http';import fs from 'fs';import path from 'path';
const R=new URL('./web',import.meta.url).pathname,T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const f=path.join(R,u==='/'?'/index.html':u);fs.readFile(f,(e,b)=>{if(e){r.writeHead(404,{'content-type':'application/json'});return r.end('{}')}r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});r.end(b)})}).listen(+process.argv[2]||8123);
