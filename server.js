import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { openStore, AppError } from './lib/store.js';

const root = fileURLToPath(new URL('./public/', import.meta.url));
const digest = s => createHash('sha256').update(s).digest();
export function createApp({dbPath=process.env.DB_PATH || './data/streetlight.sqlite',password=process.env.DEMO_PASSWORD,user=process.env.DEMO_USER || 'officer',assist}={}) {
  if (typeof password !== 'string' || password.length < 20) throw new Error('Set a fresh DEMO_PASSWORD of at least 20 characters before startup.');
  const store = openStore(dbPath); store.seed();
  const sessions = new Map(), attempts = new Map();
  const secure = process.env.COOKIE_SECURE === 'true';
  const cookie = value => `session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${value?28800:0}${secure?'; Secure':''}`;
  const send = (res,status,data) => {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(data));};
  async function body(req) {
    let raw='';
    for await (const chunk of req) { raw+=chunk; if (Buffer.byteLength(raw)>32000) throw new AppError(413,'கோரிக்கை மிகவும் பெரியது.'); }
    try { return JSON.parse(raw || '{}'); } catch { throw new AppError(400,'சரியான JSON தேவை.'); }
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const url=new URL(req.url,'http://localhost');
      if (url.pathname==='/health') return send(res,200,{ok:true});
      if (!url.pathname.startsWith('/api/')) {
        if(req.method!=='GET') throw new AppError(405,'Method not allowed');
        const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};
        const file=files[url.pathname];
        if(!file) throw new AppError(404,'Not found');
        const data=await readFile(root+file);
        res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-cache'}); return res.end(data);
      }
      if (!['GET','POST'].includes(req.method)) throw new AppError(405,'Method not allowed');
      if(req.method==='POST') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError(415,'JSON required');
        if(req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new AppError(403,'Origin rejected');
      }
      const now=Date.now();
      for (const [key,value] of sessions) if(value.expires<now) sessions.delete(key);
      for (const [key,value] of attempts) if(value.until<now) attempts.delete(key);
      if (url.pathname==='/api/login' && req.method==='POST') {
        const key=req.socket.remoteAddress;
        const rate=attempts.get(key) || {count:0,until:now+600000};
        if(rate.count>=10) throw new AppError(429,'சிறிது நேரம் கழித்து முயலவும்.');
        const input=await body(req);
        if(typeof input.password!=='string' || !timingSafeEqual(digest(input.password),digest(password)) || input.username!==user) { rate.count++; attempts.set(key,rate); throw new AppError(401,'பயனர் பெயர் அல்லது கடவுச்சொல் தவறு.'); }
        attempts.delete(key);
        const token=randomBytes(32).toString('hex');
        sessions.set(token,{expires:now+28800000,actor:'மாதிரி வார்டு அதிகாரி',aiCount:0,aiReset:now+3600000});
        res.setHeader('Set-Cookie',cookie(token)); return send(res,200,{ok:true});
      }
      const token=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith('session='))?.slice(8);
      const session=sessions.get(token);
      if(!session) throw new AppError(401,'மீண்டும் உள்நுழையவும்.');
      if(url.pathname==='/api/logout' && req.method==='POST') { sessions.delete(token); res.setHeader('Set-Cookie',cookie('')); return send(res,200,{ok:true}); }
      if(url.pathname==='/api/me' && req.method==='GET') return send(res,200,{actor:session.actor});
      if(url.pathname==='/api/complaints') {
        if(req.method==='GET') return send(res,200,store.list());
        return send(res,201,store.create(await body(req),session.actor));
      }
      const match=url.pathname.match(/^\/api\/complaints\/([\w-]+)(?:\/(history|action|assist))?$/);
      if(!match) throw new AppError(404,'Not found');
      const [,id,route]=match;
      if(req.method==='GET' && !route) return send(res,200,store.get(id));
      if(req.method==='GET' && route==='history') return send(res,200,store.history(id));
      if(req.method==='POST' && route==='action') return send(res,200,store.mutate(id,await body(req),session.actor));
      if(req.method==='POST' && route==='assist') {
        const complaint=store.get(id);
        if(complaint.status!=='open') throw new AppError(400,'புகார் ஏற்கனவே முடிக்கப்பட்டது.');
        if(now>session.aiReset) {session.aiCount=0;session.aiReset=now+3600000;}
        if(session.aiCount>=30) throw new AppError(429,'இந்த மணிநேர உதவி வரம்பு முடிந்தது.');
        session.aiCount++;
        if(!assist) throw new AppError(503,'AI உதவி இன்னும் இணைக்கப்படவில்லை.');
        return send(res,200,{...await assist(complaint),version:complaint.version,stage:complaint.stage});
      }
      throw new AppError(405,'Method not allowed');
    } catch(e) { if(!res.headersSent) send(res,e.status || 500,{error:e.status?e.message:'சேவையில் பிழை. மீண்டும் முயலவும்.'}); }
  });
  server.on('close',()=>store.db.close());
  return {server,store};
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {assistComplaint}=await import('./lib/ai.js');
  const {server}=createApp({assist:assistComplaint});
  server.listen(Number(process.env.PORT || 3000),process.env.HOST || '127.0.0.1',()=>console.log(`Streetlight demo: http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 3000}`));
}
