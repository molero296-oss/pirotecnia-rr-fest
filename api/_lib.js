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

// Tasa fija en bolívares por dólar. Para cambiarla, edita este número.
const TASA = 1100;
export async function obtenerTasa() {
  return { tasa: TASA };
}
