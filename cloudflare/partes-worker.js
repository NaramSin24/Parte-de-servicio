// Servidor de partes compartidos (Cloudflare Worker + base de datos D1).
// Solo guarda partes CIFRADOS en el móvil con la clave del grupo: este servidor no puede leerlos.
// Cada parte se borra solo a los 7 días de guardarse o modificarse.
//
// Configuración en Cloudflare:
//   · Vinculación D1 con nombre de variable DB (base de datos "partes").
//   · No necesita secretos: sin la clave del grupo, los datos son ilegibles.

const DIAS = 7;
const ORIGENES = ['https://naramsin24.github.io'];
const MAX_PARTE = 200000;      // tamaño máximo de un parte cifrado (caracteres)
const MAX_POR_GRUPO = 1500;    // tope de partes guardados a la vez por grupo

let tablaLista = false;

function cors(req) {
  const o = req.headers.get('Origin') || '';
  const ok = ORIGENES.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
  return {
    'Access-Control-Allow-Origin': ok ? o : ORIGENES[0],
    'Access-Control-Allow-Methods': 'GET,PUT,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
const json = (req, obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) } });

const grupoOk = g => typeof g === 'string' && /^[a-f0-9]{40}$/.test(g);
const idOk = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(id);

async function preparar(env) {
  if (tablaLista) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS partes (g TEXT NOT NULL, id TEXT NOT NULL, b TEXT NOT NULL, ts INTEGER NOT NULL, exp INTEGER NOT NULL, imp INTEGER, PRIMARY KEY (g, id))').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS partes_exp ON partes (exp)').run();
  tablaLista = true;
}
const purgar = env => env.DB.prepare('DELETE FROM partes WHERE exp < ?').bind(Date.now()).run();

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const url = new URL(req.url);
    const ruta = url.pathname.replace(/\/+$/, '') || '/';
    if (ruta === '/ping') return json(req, { ok: true, servicio: 'partes', db: !!env.DB, dias: DIAS });
    if (!env.DB) return json(req, { error: 'sin_db', detalle: 'Falta vincular la base de datos D1 con el nombre DB' }, 500);

    try {
      await preparar(env);

      // Lista de partes del grupo (cifrados)
      if (ruta === '/partes' && req.method === 'GET') {
        const g = url.searchParams.get('g');
        if (!grupoOk(g)) return json(req, { error: 'grupo' }, 400);
        await purgar(env);
        const r = await env.DB.prepare('SELECT id, b, ts, exp, imp FROM partes WHERE g = ? AND exp >= ? ORDER BY ts').bind(g, Date.now()).all();
        return json(req, { partes: r.results || [], ahora: Date.now() });
      }

      // Guardar o actualizar un parte
      if (ruta === '/partes' && req.method === 'PUT') {
        const { g, id, b } = await req.json();
        if (!grupoOk(g) || !idOk(id)) return json(req, { error: 'datos' }, 400);
        if (typeof b !== 'string' || !/^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/.test(b) || b.length > MAX_PARTE) return json(req, { error: 'cifrado', detalle: 'El parte no llega cifrado' }, 400);
        const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM partes WHERE g = ?').bind(g).first();
        if ((n?.n || 0) >= MAX_POR_GRUPO) { await purgar(env); }
        const ahora = Date.now();
        await env.DB.prepare('INSERT INTO partes (g, id, b, ts, exp, imp) VALUES (?, ?, ?, ?, ?, NULL) ON CONFLICT (g, id) DO UPDATE SET b = excluded.b, ts = excluded.ts, exp = excluded.exp')
          .bind(g, id, b, ahora, ahora + DIAS * 864e5).run();
        return json(req, { ok: true, ts: ahora, exp: ahora + DIAS * 864e5 });
      }

      // Borrar un parte
      if (ruta === '/partes' && req.method === 'DELETE') {
        const g = url.searchParams.get('g'), id = url.searchParams.get('id');
        if (!grupoOk(g) || !idOk(id)) return json(req, { error: 'datos' }, 400);
        await env.DB.prepare('DELETE FROM partes WHERE g = ? AND id = ?').bind(g, id).run();
        return json(req, { ok: true });
      }

      // Marcar partes como impresos (o quitar la marca)
      if (ruta === '/impreso' && req.method === 'POST') {
        const { g, ids, quitar } = await req.json();
        if (!grupoOk(g) || !Array.isArray(ids) || ids.length > 300 || !ids.every(idOk)) return json(req, { error: 'datos' }, 400);
        const t = quitar ? null : Date.now();
        await env.DB.batch(ids.map(id => env.DB.prepare('UPDATE partes SET imp = ? WHERE g = ? AND id = ?').bind(t, g, id)));
        return json(req, { ok: true, imp: t });
      }

      return json(req, { error: 'ruta' }, 404);
    } catch (e) {
      return json(req, { error: 'servidor', detalle: String(e && e.message || e) }, 500);
    }
  }
};
