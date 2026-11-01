// Local browser fixture. Never loads .env or calls a real network API.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createHandler } from '../api/send.js';
const root=resolve('dist');
let apiCalls=0;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/jpeg','.ico':'image/x-icon','.svg':'image/svg+xml','.mp4':'video/mp4','.txt':'text/plain','.xml':'application/xml'};
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/_test/status') { res.setHeader('Content-Type','application/json');res.end(JSON.stringify({apiCalls}));return; }
  if(url.pathname==='/api/send') {
    apiCalls++;
    let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>12000){res.writeHead(413);res.end('{}');return;}}
    req.body=raw;
    const scenario=new URL(req.headers.referer || 'http://localhost').searchParams.get('scenario');
    const handler=createHandler({env:scenario==='unavailable'?{}:{TELEGRAM_BOT_TOKEN:'local-fixture-only',TELEGRAM_CHAT_ID:'1'},timeoutMs:50,
      fetchImpl:async()=>scenario==='timeout'?new Promise(()=>{}):{ok:true,json:async()=>({ok:true,result:{message_id:1}})}});
    res.status=n=>{res.statusCode=n;return res;};res.json=body=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));};
    await handler(req,res);return;
  }
  const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
  if(!path.startsWith(root+sep)){res.writeHead(403);res.end();return;}
  try {const bytes=await readFile(path);res.setHeader('Content-Type',mime[extname(path)] || 'application/octet-stream');res.end(bytes);}
  catch {res.writeHead(404);res.end('Not found');}
}).listen(3000,'127.0.0.1',()=>console.log('MOCK ONLY browser fixture: http://127.0.0.1:3000 (scenario=unavailable|timeout; default=mock success)'));
