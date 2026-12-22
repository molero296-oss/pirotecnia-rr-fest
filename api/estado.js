// El cliente consulta su pedido con el id secreto que recibió al enviarlo
import { db } from './_lib.js';

export async function GET(request) {
  const id = new URL(request.url).searchParams.get('id') || '';
  const headers = { 'Cache-Control': 'no-store' };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return Response.json({ error: 'No válido' }, { status: 400, headers });
  }
  try {
    const [p] = await db(`pedidos?select=numero,estado,total_usd&id=eq.${id}`);
    if (!p) return Response.json({ error: 'No encontrado' }, { status: 404, headers });
    return Response.json({ codigo: 'RR-' + String(p.numero).padStart(4, '0'), estado: p.estado, total: Number(p.total_usd) }, { headers });
  } catch (e) {
    console.error(e.message);
    return Response.json({ error: 'Intenta más tarde' }, { status: 502, headers });
  }
}
