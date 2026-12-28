/* Guarda en el móvil solo los archivos del lector de documentos, para que lea sin conexión. El resto de la app no pasa por aquí. */
const CACHE='parte-lector-v1';
const simd=WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));
const ARCHIVOS=['lector-doc.js?v=2026-12-28c','ocr/tesseract.min.js','ocr/worker.min.js','ocr/tesseract-core-'+(simd?'simd-':'')+'lstm.wasm.js','ocr/eng.traineddata.gz'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  for(const f of ARCHIVOS)if(!await c.match(f))await c.add(f);
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||!/\/(ocr\/[^/]+|lector-doc\.js)$/.test(u.pathname))return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    const g=await c.match(e.request);if(g)return g;
    const r=await fetch(e.request);if(r.ok)c.put(e.request,r.clone());return r;
  }));
});
