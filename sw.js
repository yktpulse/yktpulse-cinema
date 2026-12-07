const CACHE='yktpulse-cinema-v17';
const CORE=['./','./index.html','./title.html','./extensions.html','./title.js','./live-search.js','./manifest.webmanifest','./icon.svg','./icon-180.png','./apple-touch-icon.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
async function cachedByPath(pathname){
 const cache=await caches.open(CACHE),keys=await cache.keys();
 const match=keys.find(request=>new URL(request.url).pathname===pathname);
 return match?cache.match(match):undefined;
}
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==location.origin)return;
 if(request.mode==='navigate'||/\\.html$/.test(url.pathname)){
  event.respondWith(fetch(request).then(response=>{
   if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy))}
   return response;
  }).catch(async()=>await caches.match(request)||await caches.match('./index.html')));
  return;
 }
 if(/\\.(?:js|css|svg|webmanifest)$/.test(url.pathname)){
  event.respondWith(fetch(request).then(response=>{
   if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy))}
   return response;
  }).catch(()=>caches.match(request)));
  return;
 }
 if(/(?:^|\\/)data\\/(?:catalog|film-news)\\.json$/.test(url.pathname)){
  event.respondWith(fetch(request).then(async response=>{
   if(response.ok){const copy=response.clone();await caches.open(CACHE).then(cache=>cache.put(request,copy));return response}
   return await caches.match(request)||await cachedByPath(url.pathname)||response;
  }).catch(async()=>await caches.match(request)||await cachedByPath(url.pathname)||Response.error()));
 }
});