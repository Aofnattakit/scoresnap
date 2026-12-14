/* ScoreSnap service worker 3.0.2
 * หน้าเว็บ: ดึงใหม่จากเน็ตก่อน ถ้าไม่มีเน็ตใช้ฉบับที่เก็บไว้
 * ไลบรารี ไอคอน ฟอนต์: ใช้ฉบับที่เก็บไว้ก่อน (เร็ว)
 * การบันทึกคะแนน (ส่งไป Google) ไม่ผ่านไฟล์นี้ */
const CACHE='scoresnap-3.0.2';
const CORE=['./','index.html','manifest.json','icons/icon-192.png','icons/icon-512.png','icons/icon-180.png',
  'lib/xlsx.full.min.js','lib/qrcode.min.js','lib/html5-qrcode.min.js','lib/jspdf.umd.min.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  const font=/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if(u.origin!==location.origin&&!font)return;
  const scope=new URL(self.registration.scope).pathname;
  if(u.origin===location.origin&&!font&&u.pathname!==scope&&u.pathname!==scope+'index.html'&&(r.mode==='navigate'||u.pathname.endsWith('/')))return; // หน้าอื่น (เช่น v4/) ไม่ยุ่ง
  if(u.origin===location.origin&&u.pathname.startsWith(scope+'v4/'))return;
  if(r.mode==='navigate'||u.pathname.endsWith('/')||u.pathname.endsWith('index.html')){
    e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(CACHE).then(x=>x.put('index.html',c));return res;})
      .catch(()=>caches.match('index.html')));return;}
  e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c));}return res;})));
});
