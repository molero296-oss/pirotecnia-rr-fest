import { db, telegram, obtenerTasa } from './_lib.js';

const METODOS = ['Pago móvil', 'Transferencia bancaria', 'Binance', 'Dólares en efectivo'];
const BILLETES = [1, 5, 10, 20, 50, 100];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const limpio = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const usd = (c) => '$' + (c / 100).toFixed(2);
const fallo = (error, status = 400) => Response.json({ error }, { status });
const esFoto = (f) => f && typeof f !== 'string' && f.size > 0 && f.type === 'image/jpeg';

export async function POST(request) {
  let form, p;
  try {
    form = await request.formData();
    p = JSON.parse(form.get('pedido'));
  } catch {
    return fallo('Solicitud inválida.');
  }

  const nombre = limpio(p?.nombre, 80);
  const cedula = limpio(p?.cedula, 12);
  const telefono = limpio(p?.telefono, 20);
  const direccion = limpio(p?.direccion, 300);
  const metodo = limpio(p?.metodo, 30);
  const referencia = limpio(p?.referencia, 40);
  const punto = /^-?\d{1,2}\.\d+,-?\d{1,3}\.\d+$/.test(p?.punto) ? p.punto : '';
  const efectivo = metodo === 'Dólares en efectivo';

  if (p?.mayorEdad !== true) return fallo('Debes ser mayor de 18 años.');
  if (nombre.split(' ').length < 2) return fallo('Escribe nombre y apellido.');
  if (!/^[VE]-\d{6,9}$/.test(cedula)) return fallo('Revisa la cédula.');
  if (telefono.replace(/\D/g, '').length < 10) return fallo('Revisa el teléfono.');
  if (direccion.length < 8 && !punto) return fallo('Indica la ubicación de despacho.');
  if (!METODOS.includes(metodo)) return fallo('Forma de pago inválida.');

  // Fotos
  const fotos = [];
  let entregado = 0;
  const billetes = Array.isArray(p.billetes) ? p.billetes : [];
  if (efectivo) {
    if (!billetes.length || billetes.length > 8) return fallo('Sube entre 1 y 8 billetes.');
    for (let i = 0; i < billetes.length; i++) {
      const valor = Number(billetes[i]);
      const frente = form.get(`frente${i}`);
      const reverso = form.get(`reverso${i}`);
      if (!BILLETES.includes(valor) || !esFoto(frente) || !esFoto(reverso)) {
        return fallo('Cada billete necesita foto del frente y del reverso.');
      }
      entregado += valor * 100;
      fotos.push({ file: frente, texto: `$${valor} frente` }, { file: reverso, texto: `$${valor} reverso` });
    }
  } else {
    const comp = form.get('comprobante');
    if (!referencia || !esFoto(comp)) return fallo('Falta la referencia o el comprobante.');
    fotos.push({ file: comp, texto: 'Comprobante' });
  }

  // Carrito
  const cant = new Map();
  for (const it of Array.isArray(p.items) ? p.items : []) {
    if (!UUID.test(it?.id) || !Number.isInteger(it.cantidad) || it.cantidad < 1 || it.cantidad > 9999) return fallo('Carrito inválido.');
    cant.set(it.id, it.cantidad);
  }
  if (!cant.size || cant.size > 60) return fallo('Carrito vacío o demasiado grande.');

  let pedido;
  try {
    const productos = await db(`productos?select=*&disponible=eq.true&id=in.(${[...cant.keys()].join(',')})`);
    if (productos.length !== cant.size) return fallo('Un producto se agotó. Actualiza la página.', 409);
    const { tasa } = await obtenerTasa();

    // Precios calculados en el servidor, en centavos
    let subtotal = 0;
    const lineas = productos.map((x) => {
      const c = cant.get(x.id);
      const mayor = c >= x.cantidad_min_mayor;
      const unit = Math.round(Number(mayor ? x.precio_mayor : x.precio_detal) * 100);
      subtotal += unit * c;
      return `• ${c} × ${esc(x.nombre)} (${mayor ? 'MAYOR' : 'detal'} ${usd(unit)}) = ${usd(unit * c)}`;
    });
    const descuento = efectivo ? Math.round((subtotal * 5) / 100) : 0;
    const total = subtotal - descuento;
    if (efectivo && entregado < total) return fallo(`Los billetes no cubren el total (${usd(total)}).`);
    const bs = ((total / 100) * tasa).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const visto = Math.round(Number(p.total) * 100);

    [pedido] = await db('pedidos', {
      method: 'POST',
      body: { total_usd: total / 100, datos: { nombre, cedula, telefono, direccion, punto, metodo, referencia, tasa, lineas } },
    });
    const codigo = 'RR-' + String(pedido.numero).padStart(4, '0');
    const chat = process.env.TELEGRAM_CHAT_ID;

    // 1) Las fotos (en grupos de máximo 10)
    for (let i = 0; i < fotos.length; i += 10) {
      const grupo = fotos.slice(i, i + 10);
      const f = new FormData();
      f.append('chat_id', chat);
      if (grupo.length === 1) {
        f.append('photo', grupo[0].file, 'foto.jpg');
        f.append('caption', `${codigo} · ${grupo[0].texto}`);
        await telegram('sendPhoto', f);
      } else {
        f.append('media', JSON.stringify(grupo.map((g, n) => ({ type: 'photo', media: `attach://f${n}`, caption: `${codigo} · ${g.texto}` }))));
        grupo.forEach((g, n) => f.append(`f${n}`, g.file, `f${n}.jpg`));
        await telegram('sendMediaGroup', f);
      }
    }

    // 2) El resumen con los botones, de último
    const mensaje = [
      `🎆 <b>NUEVO PEDIDO ${codigo}</b>`, '',
      `👤 ${esc(nombre)}`, `🪪 ${cedula}`, `📞 ${esc(telefono)}`,
      `📍 ${esc(direccion) || 'Ver mapa'}`,
      ...(punto ? [`🗺 https://maps.google.com/?q=${punto}`] : []), '',
      ...lineas, '',
      ...(descuento ? [`Subtotal ${usd(subtotal)}`, `Descuento efectivo 5%: −${usd(descuento)}`] : []),
      `💵 <b>TOTAL ${usd(total)}</b>` + (efectivo ? '' : ` · <b>Bs. ${bs}</b>`),
      `💶 Tasa Euro BCV: ${tasa}`,
      `💳 ${metodo}`,
      efectivo ? `Entrega ${usd(entregado)} · Vuelto ${usd(entregado - total)}` : `🔢 Ref: ${esc(referencia)}`,
      ...(Math.abs(visto - total) > 0 ? [`⚠️ El cliente vio un total de ${usd(visto || 0)} (cambiaron precios).`] : []),
    ];
    const partes = [''];
    for (const linea of mensaje) {
      if (partes.at(-1).length + linea.length > 3900) partes.push('');
      partes[partes.length - 1] += linea + '\n';
    }
    const wa = telefono.replace(/\D/g, '').replace(/^0/, '58');
    for (let i = 0; i < partes.length; i++) {
      await telegram('sendMessage', {
        chat_id: chat,
        text: partes[i],
        parse_mode: 'HTML',
        ...(i === partes.length - 1 && {
          reply_markup: {
            inline_keyboard: [
              [{ text: '✅ Aprobar', callback_data: `si:${pedido.id}` }, { text: '❌ Rechazar', callback_data: `no:${pedido.id}` }],
              [{ text: '💬 WhatsApp al cliente', url: `https://wa.me/${wa}` }],
            ],
          },
        }),
      });
    }
    return Response.json({ id: pedido.id, codigo });
  } catch (e) {
    console.error(e.message);
    if (pedido) await db(`pedidos?id=eq.${pedido.id}`, { method: 'DELETE' }).catch(() => {});
    return fallo('No se pudo enviar el pedido. Intenta de nuevo.', 502);
  }
}
