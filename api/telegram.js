// Recibe los toques a los botones Aprobar / Rechazar
import { db, telegram } from './_lib.js';

export async function POST(request) {
  const secreto = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secreto || request.headers.get('x-telegram-bot-api-secret-token') !== secreto) {
    return new Response('No autorizado', { status: 401 });
  }
  const q = (await request.json()).callback_query;
  if (!q) return new Response('ok');
  try {
    const m = /^(si|no):([0-9a-f-]{36})$/.exec(q.data || '');
    if (!m || String(q.message?.chat?.id) !== String(process.env.TELEGRAM_CHAT_ID)) return new Response('ok');
    const estado = m[1] === 'si' ? 'aprobado' : 'rechazado';
    // Solo cambia si sigue en revisión (evita aprobar y rechazar el mismo)
    const [fila] = await db(`pedidos?id=eq.${m[2]}&estado=eq.revision`, { method: 'PATCH', body: { estado } });
    const texto = fila ? `Pedido ${estado}` : 'Este pedido ya fue respondido';
    await telegram('answerCallbackQuery', { callback_query_id: q.id, text: texto });
    if (fila) {
      const wa = q.message.reply_markup.inline_keyboard[1];
      await telegram('editMessageReplyMarkup', {
        chat_id: q.message.chat.id,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: [[{ text: estado === 'aprobado' ? '✅ APROBADO' : '❌ RECHAZADO', callback_data: 'listo' }], wa] },
      });
    }
  } catch (e) {
    console.error(e.message);
    await telegram('answerCallbackQuery', { callback_query_id: q.id, text: 'Error, intenta de nuevo' }).catch(() => {});
  }
  return new Response('ok');
}
