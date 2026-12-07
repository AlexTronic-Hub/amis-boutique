// Envía un archivo por WhatsApp (imagen, PDF, audio o sticker) desde el panel del admin.
// El archivo NO se guarda en Firebase: se sube a Meta y se envía con su media id.
// Verificación de admin igual que en enviar-whatsapp.js: uid del idToken JWT y
// lectura de users/{uid} por Firestore REST, exige role === 'admin'.

const FIREBASE_WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY;
// Verificación igual que en enviar-whatsapp.js (proyecto amis-boutique).
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_STICKER_BYTES = 100 * 1024;

function decodeJwtPayload(token) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Token inválido');
  const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }
  try {
    const { idToken, to, fileBase64, fileName, mimeType, caption, mediaType: mediaTypePedido } = req.body || {};
    if (!idToken) {
      return res.status(401).json({ error: 'No autenticado' });
    }
    if (!to || !fileBase64 || !fileName || !mimeType) {
      return res.status(400).json({ error: 'Faltan datos: to, fileBase64, fileName y mimeType son obligatorios' });
    }

    let uid;
    try {
      const payload = decodeJwtPayload(idToken);
      uid = payload.user_id || payload.sub;
    } catch {
      return res.status(401).json({ error: 'Token inválido' });
    }
    if (!uid) {
      return res.status(401).json({ error: 'Token inválido' });
    }

    const userRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/users/${uid}?key=${FIREBASE_WEB_API_KEY}`, { headers: { Authorization: 'Bearer ' + idToken } }
    );
    if (!userRes.ok) {
      return res.status(401).json({ error: 'No se pudo verificar el usuario' });
    }
    const userDoc = await userRes.json();
    const role = userDoc.fields?.role?.stringValue;
    if (role !== 'admin') {
      return res.status(403).json({ error: 'No autorizado: se requiere rol admin' });
    }

    let mediaType = 'document';
    if (mediaTypePedido === 'sticker') {
      if (mimeType !== 'image/webp') {
        return res.status(400).json({ error: 'El sticker debe ser una imagen WebP.' });
      }
      mediaType = 'sticker';
    } else if (mimeType.startsWith('image/')) {
      mediaType = 'image';
    } else if (mimeType.startsWith('audio/')) {
      mediaType = 'audio';
    } else if (mimeType !== 'application/pdf') {
      return res.status(400).json({ error: 'Tipo de archivo no admitido. Solo imágenes, PDF y audio.' });
    }

    const fileBuffer = Buffer.from(fileBase64, 'base64');
    if (!fileBuffer.length) {
      return res.status(400).json({ error: 'Archivo vacío' });
    }
    if (fileBuffer.length > MAX_FILE_BYTES) {
      return res.status(400).json({ error: 'El archivo es muy pesado, máximo 4 MB' });
    }
    if (mediaType === 'sticker' && fileBuffer.length > MAX_STICKER_BYTES) {
      return res.status(400).json({ error: 'El sticker supera los 100 KB que permite Meta.' });
    }

    // Normalizar el teléfono igual que en enviar-whatsapp.js.
    let digits = String(to).replace(/\D/g, '');
    if (digits.length === 10) {
      digits = '521' + digits;
    } else if (digits.length === 12 && digits.startsWith('52')) {
      digits = '521' + digits.slice(2);
    } else if (digits.length === 13 && digits.startsWith('521')) {
      digits = digits;
    }
    if (!/^[0-9]{10,15}$/.test(digits)) {
      return res.status(400).json({ error: 'Teléfono no válido' });
    }

    // 1) Subir el archivo a Meta y obtener su media id.
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('file', new Blob([fileBuffer], { type: mimeType }), fileName);
    const uploadRes = await fetch(
      `https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/media`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` },
        body: form,
      }
    );
    const uploadJson = await uploadRes.json();
    if (!uploadRes.ok) {
      return res.status(uploadRes.status).json({
        error: uploadJson.error?.message || 'Meta rechazó la subida del archivo',
        details: uploadJson,
      });
    }
    const mediaId = uploadJson.id;
    if (!mediaId) {
      return res.status(502).json({ error: 'Meta no devolvió el id del archivo' });
    }

    // 2) Enviar el mensaje con el media id.
    let messageBody;
    if (mediaType === 'image') {
      messageBody = {
        type: 'image',
        image: { id: mediaId, ...(caption ? { caption: String(caption) } : {}) },
      };
    } else if (mediaType === 'audio') {
      messageBody = { type: 'audio', audio: { id: mediaId } };
    } else if (mediaType === 'sticker') {
      messageBody = { type: 'sticker', sticker: { id: mediaId } };
    } else {
      messageBody = { type: 'document', document: { id: mediaId, filename: fileName } };
    }
    const sendRes = await fetch(
      `https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: digits, ...messageBody }),
      }
    );
    const sendJson = await sendRes.json();
    if (!sendRes.ok) {
      return res.status(sendRes.status).json({
        error: sendJson.error?.message || 'Meta rechazó el mensaje',
        details: sendJson,
      });
    }
    return res.status(200).json({
      ok: true,
      messageId: sendJson.messages?.[0]?.id || null,
      mediaType,
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Error interno', message: e.message });
  }
}
