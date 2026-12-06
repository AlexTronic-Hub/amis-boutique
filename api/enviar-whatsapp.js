export default async function handler(req, res) {
  // Cabeceras CORS
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    return res.status(500).json({
      ok: false,
      error: 'Faltan las variables de entorno WHATSAPP_TOKEN y/o WHATSAPP_PHONE_NUMBER_ID',
    });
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

    const { idToken } = body;

    if (!idToken) {
      return res.status(401).json({ ok: false, error: 'No autorizado' });
    }

    const apiKey = process.env.FIREBASE_WEB_API_KEY;

    const authResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!authResponse.ok) {
      return res.status(401).json({ ok: false, error: 'No autorizado' });
    }

    const authData = await authResponse.json().catch(() => null);
    const uid = authData?.users?.[0]?.localId;

    if (!uid) {
      return res.status(401).json({ ok: false, error: 'No autorizado' });
    }

    const firestoreResponse = await fetch(
      `https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/users/${uid}?key=${apiKey}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
      }
    );

    const firestoreData = firestoreResponse.ok
      ? await firestoreResponse.json().catch(() => null)
      : null;
    const role = firestoreData?.fields?.role?.stringValue;

    if (role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'Solo admin' });
    }

    const { to, template, params, text } = body;

    if (!to) {
      return res.status(400).json({ ok: false, error: 'Falta el campo "to"' });
    }

    const digits = String(to).replace(/\D/g, '');
    const normalizedTo = digits.length === 10 ? `52${digits}` : digits;

    if (!normalizedTo) {
      return res.status(400).json({ ok: false, error: 'El campo "to" no contiene un número válido' });
    }

    let payload;

    if (template) {
      const paramList = Array.isArray(params) ? params : params ? [params] : [];

      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedTo,
        type: 'template',
        template: {
          name: template,
          language: { code: 'es_MX' },
          ...(paramList.length > 0
            ? {
                components: [
                  {
                    type: 'body',
                    parameters: paramList.map((param) => ({ type: 'text', text: String(param) })),
                  },
                ],
              }
            : {}),
        },
      };
    } else if (text) {
      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedTo,
        type: 'text',
        text: { body: String(text) },
      };
    } else {
      return res.status(400).json({ ok: false, error: 'Debes enviar "template" o "text"' });
    }

    const response = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const errorDetail = data?.error?.message || data?.error || data;
      return res.status(502).json({ ok: false, error: errorDetail });
    }

    const messageId = data?.messages?.[0]?.id;
    return res.status(200).json({ ok: true, messageId });
  } catch (error) {
    console.error('Error al enviar WhatsApp:', error);
    return res.status(500).json({
      ok: false,
      error: error.message || 'Error al enviar el mensaje de WhatsApp',
    });
  }
}
