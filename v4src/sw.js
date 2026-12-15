/* ScoreSnap 4 service worker
 * หน้าเว็บ: ดึงใหม่จากเน็ตก่อน ถ้าไม่มีเน็ตใช้ฉบับที่เก็บไว้
 * ไลบรารี ไอคอน ฟอนต์: ใช้ฉบับที่เก็บไว้ก่อน (เร็ว)
 * ข้อมูล (Supabase) และการเข้าระบบ Google ไม่ผ่านไฟล์นี้ */
const CACHE='scoresnap4-4.0.2';
const CORE=['./','manifest.json','../icons/icon-192.png','../icons/icon-512.png','../icons/icon-180.png',
  '../lib/xlsx.full.min.js','../lib/qrcode.min.js','../lib/html5-qrcode.min.js','../lib/jspdf.umd.min.js','../lib/supabase.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('scoresnap4-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  const font=/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if(u.origin!==location.origin&&!font)return;
  if(!font&&/\/(rest|auth|storage|functions)\/v1\//.test(u.pathname))return; // ข้อมูล/การเข้าระบบ ห้ามเก็บแคช
  const scope=new URL(self.registration.scope).pathname;
  if(r.mode==='navigate'||u.pathname===scope||u.pathname===scope+'index.html'){
    if(u.pathname!==scope&&u.pathname!==scope+'index.html')return;
    e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(CACHE).then(x=>x.put('./',c));return res;})
      .catch(()=>caches.match('./')));return;}
  e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c));}return res;})));
});
