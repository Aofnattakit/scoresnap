/* ระบบย้ายไป /smartscore/ แล้ว: ล้างแคชเก่า ถอนตัวเอง แล้วพาหน้าที่เปิดค้างไปที่ใหม่ */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const ks=await caches.keys();await Promise.all(ks.filter(k=>k.startsWith('scoresnap4-')).map(k=>caches.delete(k)));
  await self.registration.unregister();
  const cs=await self.clients.matchAll({type:'window'});cs.forEach(c=>{try{const u=new URL(c.url);c.navigate('/smartscore/'+u.search+u.hash);}catch(e){}});
})()));
