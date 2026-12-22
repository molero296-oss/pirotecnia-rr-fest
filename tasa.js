import { obtenerTasa } from './_lib.js';

export async function GET() {
  try {
    return Response.json(await obtenerTasa(), { headers: { 'Cache-Control': 's-maxage=600' } });
  } catch (e) {
    console.error(e.message);
    return Response.json({ error: 'Tasa no disponible' }, { status: 503 });
  }
}
