// 画面の部品だけをしまう。日報の中身と値段は、いつもネットから取る（取れない時だけ、前の日報を出す）
const V='report-2',F=['./','index.html','app.js','style.css','manifest.webmanifest','icon-180.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(V).then(x=>x.put(e.request,c)))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(async r=>{if(!r)return Response.error();if(!u.pathname.endsWith('/data.json'))return r;
    return new Response(await r.blob(),{headers:{'content-type':'application/json','x-old':'1'}})}))) // 前に取った日報だと、画面に伝える
});
