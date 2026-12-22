// Funciones compartidas (los archivos con "_" no son rutas públicas en Vercel)
export async function db(ruta, { method = 'GET', body } = {}) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY: key } = process.env;
  const headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // clave service_role antigua
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, { method, headers, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

export async function telegram(metodo, body) {
  const json = !(body instanceof FormData);
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${metodo}`, {
    method: 'POST',
    headers: json ? { 'Content-Type': 'application/json' } : undefined,
    body: json ? JSON.stringify(body) : body,
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram ${metodo}: ${j.description}`);
  return j.result;
}

// Tasa Euro BCV: se consulta la API; si falla se usa la última guardada
export async function obtenerTasa() {
  try {
    const r = await fetch('https://ve.dolarapi.com/v1/euros/oficial', { signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    const tasa = Number(j.promedio);
    if (r.ok && tasa > 0) {
      const fecha = String(j.fechaActualizacion || '').slice(0, 10);
      await db('configuracion?id=eq.1', { method: 'PATCH', body: { tasa_euro: tasa, fecha_tasa: fecha, actualizado_en: new Date().toISOString() } })
        .catch((e) => console.error(e.message));
      return { tasa, fecha, enVivo: true };
    }
  } catch (e) {
    console.error('API tasa:', e.message);
  }
  const [c] = await db('configuracion?select=tasa_euro,fecha_tasa&id=eq.1');
  if (!c?.tasa_euro) throw new Error('No hay tasa disponible');
  return { tasa: Number(c.tasa_euro), fecha: c.fecha_tasa, enVivo: false };
}
