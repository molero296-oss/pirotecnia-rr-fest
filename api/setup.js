// Abrir UNA vez después de desplegar:  https://TU-PAGINA.vercel.app/api/setup?clave=TU_TELEGRAM_WEBHOOK_SECRET
import { telegram } from './_lib.js';

export async function GET(request) {
  const url = new URL(request.url);
  const secreto = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secreto || url.searchParams.get('clave') !== secreto) return new Response('No autorizado', { status: 401 });
  try {
    await telegram('setWebhook', { url: `https://${url.host}/api/telegram`, secret_token: secreto, allowed_updates: ['callback_query'] });
    await telegram('sendMessage', { chat_id: process.env.TELEGRAM_CHAT_ID, text: '✅ Pirotecnia RR Fest conectada.' });
    return new Response('Listo. Revisa tu Telegram.');
  } catch (e) {
    return new Response(e.message, { status: 500 });
  }
}
