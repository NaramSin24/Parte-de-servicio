/* Guarda en el móvil la app y el lector de documentos para que funcionen sin conexión.
   La app se pide siempre primero a internet (así llegan las versiones nuevas); la copia guardada solo se usa si no hay cobertura. */
const CACHE='parte-lector-v1';
const simd=WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));
const ARCHIVOS=['lector-doc.js?v=2026-12-28c','ocr/tesseract.min.js','ocr/worker.min.js','ocr/tesseract-core-'+(simd?'simd-':'')+'lstm.wasm.js','ocr/eng.traineddata.gz'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  for(const f of ARCHIVOS)if(!await c.match(f))await c.add(f);
  const r=await fetch('index.html',{cache:'reload'});if(!r.ok)throw new Error('index');await c.put('index.html',r);
  await c.add('manifest.json');
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET')return;
  const raiz=new URL('./',self.location).pathname;
  if(e.request.mode==='navigate'&&(u.pathname===raiz||u.pathname===raiz+'index.html'))return e.respondWith(app(e,'index.html'));
  if(u.pathname===raiz+'manifest.json')return e.respondWith(app(e,'manifest.json'));
  if(!/\/(ocr\/[^/]+|lector-doc\.js)$/.test(u.pathname))return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    const g=await c.match(e.request);if(g)return g;
    const r=await fetch(e.request);if(r.ok)c.put(e.request,r.clone());return r;
  }));
});
/* Internet primero; si no responde en 4 s o falla, la copia guardada */
async function app(e,clave){
  const c=await caches.open(CACHE);
  const red=fetch(e.request.url,{cache:'no-cache'}).then(async r=>{if(r.ok){await c.put(clave,r.clone());return r}throw new Error(r.status)});
  e.waitUntil(red.catch(()=>{}));
  try{return await Promise.race([red,new Promise((_,ko)=>setTimeout(ko,4000))])}
  catch(_){return await c.match(clave)||red}
}
