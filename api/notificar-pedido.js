// Endpoint de avisos automáticos de pedidos por WhatsApp.
// Recibe { docId, evento } y envía la plantilla de WhatsApp
// correspondiente al teléfono guardado en el pedido (colección orders).
// Anti-duplicados: el campo avisosEnviados del pedido registra los
// eventos ya enviados, para no mandar el mismo aviso dos veces.
// No pide idToken ni verifica admin: solo manda al teléfono guardado
// en el pedido y solo una vez por evento.

const EVENTOS = {
  recibido: 'pedido_recibido',
  pagado: 'pago_confirmado',
  enviado: 'pedido_enviado',
  entregado: 'pedido_entregado',
};

// Textos de las plantillas de Meta (mismo cuerpo que las plantillas
// pedido_recibido, pago_confirmado, pedido_enviado y pedido_entregado
// configuradas en Meta). Solo se usan para guardar en el chat del panel
// el texto que recibió el cliente; el envío usa el nombre de la plantilla.
const TEMPLATES = {
  pedido_recibido: 'Hola {{1}}, ¡gracias por tu pedido en Amis Boutique! Tu folio es {{2}}. Te avisaremos cuando tu pago sea confirmado.',
  pago_confirmado: 'Hola {{1}}, tu pago del pedido {{2}} fue confirmado. ¡Gracias por tu compra en Amis Boutique!',
  pedido_enviado: 'Hola {{1}}, tu pedido {{2}} ya va en camino. ¡Gracias por comprar en Amis Boutique!',
  pedido_entregado: 'Hola {{1}}, tu pedido {{2}} fue entregado. ¡Gracias por comprar en Amis Boutique!'
};

// Lee un campo de texto de la respuesta REST de Firestore.
function getStringField(fields, name) {
  const value = fields?.[name];
  if (!value) return '';
  if (typeof value.stringValue === 'string') return value.stringValue;
  if (value.integerValue !== undefined) return String(value.integerValue);
  return '';
}

// Lee un campo arreglo de la respuesta REST de Firestore.
function getArrayField(fields, name) {
  const values = fields?.[name]?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((item) => item?.stringValue)
    .filter((item) => typeof item === 'string');
}

// Normaliza un teléfono mexicano a 13 dígitos con código de país 521.
// Devuelve '' si no es válido (10 dígitos, o 12 dígitos empezando con 52, o 13 dígitos empezando con 521).
function normalizePhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  const withCountryCode = digits.length === 10 ? '521' + digits : digits.length === 12 && digits.startsWith('52') ? '521' + digits.slice(2) : digits.length === 13 && digits.startsWith('521') ? digits : digits;
  if (withCountryCode.length !== 13 || !withCountryCode.startsWith('521')) {
    return '';
  }
  return withCountryCode;
}

export default async function handler(req, res) {
  // Cabeceras CORS (mismo patrón que api/enviar-pdf.js).
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  try {
    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    const { docId, evento } = body;
    const templateName = EVENTOS[evento];
    if (!docId || !templateName) {
      return res.status(400).json({ ok: false, error: 'Datos incompletos' });
    }

    const apiKey = process.env.FIREBASE_WEB_API_KEY;
    const token = process.env.WHATSAPP_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!apiKey || !token || !phoneNumberId) {
      return res.status(500).json({
        ok: false,
        error: 'Faltan variables de entorno: FIREBASE_WEB_API_KEY, WHATSAPP_TOKEN y/o WHATSAPP_PHONE_NUMBER_ID',
      });
    }

    // Lee el pedido con la API REST de Firestore.
    const docUrl = `https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/orders/${encodeURIComponent(docId)}?key=${apiKey}`;
    const orderResponse = await fetch(docUrl);
    if (!orderResponse.ok) {
      return res.status(404).json({ ok: false, error: 'Pedido no encontrado' });
    }

    const orderData = await orderResponse.json().catch(() => ({}));
    const fields = orderData.fields || {};
    const orderId = getStringField(fields, 'orderId');
    const clientName = getStringField(fields, 'clientName');
    const clientPhone = getStringField(fields, 'clientPhone');

    const to = normalizePhone(clientPhone);
    if (!to) {
      return res.status(400).json({ ok: false, error: 'Sin teléfono válido' });
    }

    // Anti-duplicados: no reenviar un evento ya registrado.
    const avisosEnviados = getArrayField(fields, 'avisosEnviados');
    if (avisosEnviados.includes(evento)) {
      return res.status(200).json({ ok: true, yaEnviado: true });
    }

    // Envía la plantilla de WhatsApp con Meta (categoría Utilidad, es_MX).
    const metaResponse = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'es_MX' },
            components: [
              {
                type: 'body',
                parameters: [clientName, orderId].map((value) => ({
                  type: 'text',
                  text: String(value),
                })),
              },
            ],
          },
        }),
      }
    );

    const metaData = await metaResponse.json().catch(() => ({}));
    if (!metaResponse.ok) {
      // No se marca el evento como enviado para poder reintentarlo después.
      const metaError = metaData?.error?.message || metaData?.error || 'Error al enviar el mensaje de WhatsApp';
      return res.status(502).json({ ok: false, error: metaError });
    }

    const messageId = metaData?.messages?.[0]?.id;

    // Guarda el aviso enviado en whatsappMessages para que aparezca en el chat del panel de WhatsApp.
    // Si falla, solo se registra en el log: el mensaje ya se envió y no debe fallar la respuesta
    // ni impedir que el evento se marque como enviado.
    try {
      const webhookSecret = process.env.WHATSAPP_WEBHOOK_SECRET;
      if (apiKey && webhookSecret && messageId) {
        const renderedText = TEMPLATES[templateName]
          .replace('{{1}}', () => String(clientName))
          .replace('{{2}}', () => String(orderId));
        const saveResponse = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/whatsappMessages?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              phone: { stringValue: to },
              direction: { stringValue: 'out' },
              text: { stringValue: renderedText },
              waMessageId: { stringValue: messageId },
              timestamp: { timestampValue: new Date().toISOString() },
              status: { stringValue: 'sent' },
              createdAt: { timestampValue: new Date().toISOString() },
              webhookSecret: { stringValue: webhookSecret }
            }
          })
        });
        if (!saveResponse.ok) {
          console.error('Error creando documento en Firestore:', await saveResponse.text());
        }
      }
    } catch (saveError) {
      console.error('Error creando documento en Firestore:', saveError);
    }

    // Marca el evento como enviado en el pedido.
    const nuevosAvisos = [...avisosEnviados, evento];
    const patchResponse = await fetch(`${docUrl}&updateMask=avisosEnviados`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          avisosEnviados: {
            arrayValue: {
              values: nuevosAvisos.map((value) => ({ stringValue: value })),
            },
          },
        },
      }),
    });
    if (!patchResponse.ok) {
      console.error('No se pudo registrar el aviso en Firestore:', await patchResponse.text().catch(() => ''));
    }

    return res.status(200).json({ ok: true, messageId });
  } catch (error) {
    console.error('Error al enviar el aviso de pedido por WhatsApp:', error);
    return res.status(500).json({
      ok: false,
      error: error.message || 'Error al enviar el aviso de pedido',
    });
  }
}
