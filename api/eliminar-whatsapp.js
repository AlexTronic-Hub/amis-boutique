// Eliminar un mensaje de WhatsApp enviado por la tienda.
// Recibe { idToken, messageId } (docId opcional: id del documento en
// 'whatsappMessages'; si no viene, se usa messageId, que es el id del
// documento cuando el mensaje se guardo con su waMessageId).
// 1) Verifica que quien llama es admin, exactamente como
// api/enviar-whatsapp.js (uid del JWT, users/{uid}, role === 'admin').
// 2) Pide a Meta borrar el mensaje para todos (DELETE /v21.0/{messageId}).
//    Si Meta lo rechaza, no se borra nada y se devuelve su error.
// 3) Solo si Meta acepta, borra el documento de 'whatsappMessages'.
// Nota: el proyecto usa "type": "module" en package.json, por eso este
// endpoint es ESM (export default) y no CommonJS (module.exports).
export default async function handler(req, res) {
  // Cabeceras CORS
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS, PATCH, DELETE, POST, PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }
  const token = process.env.WHATSAPP_TOKEN;
  if (!token) {
    return res.status(500).json({ ok: false, error: 'Falta la variable de entorno WHATSAPP_TOKEN' });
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
    const { idToken, messageId, docId } = body;
    if (!idToken) {
      return res.status(401).json({ ok: false, error: 'No autorizado' });
    }
    if (!messageId) {
      return res.status(400).json({ ok: false, error: 'Falta messageId.' });
    }
    const apiKey = process.env.FIREBASE_WEB_API_KEY;
    // El uid se saca del token (JWT). La verificación real la hace Firestore:
    // al leer users/{uid} con este mismo token, Firestore rechaza el token
    // si es falso o está vencido, y las reglas solo dejan leer el propio
    // documento (o a un admin), así que un token ajeno no pasa.
    // (accounts:lookup no se usa: la clave web del proyecto no está
    // habilitada para Identity Toolkit y devuelve "API key not valid".)
    let uid = null;
    try {
      const payloadPart = String(idToken).split('.')[1] || '';
      const payloadJson = Buffer.from(
        payloadPart.replace(/-/g, '+').replace(/_/g, '/'),
        'base64'
      ).toString('utf8');
      uid = JSON.parse(payloadJson)?.sub || null;
    } catch {
      uid = null;
    }
    if (!uid) {
      return res.status(401).json({ ok: false, error: 'No autorizado' });
    }
    const firestoreResponse = await fetch(
      `https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/users/${uid}`,
      { headers: { Authorization: `Bearer ${idToken}` } }
    );
    const firestoreData = firestoreResponse.ok
      ? await firestoreResponse.json().catch(() => null)
      : null;
    const role = firestoreData?.fields?.role?.stringValue;
    if (role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'Solo admin' });
    }
    const metaRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(messageId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    const metaText = await metaRes.text();
    let metaData = null;
    try { metaData = JSON.parse(metaText); } catch (e) { metaData = null; }
    if (!metaRes.ok) {
      const metaError = (metaData && metaData.error && metaData.error.message) || metaText || ('Meta devolvió el estado ' + metaRes.status);
      return res.status(502).json({ ok: false, error: 'Meta no aceptó el borrado: ' + metaError });
    }
    const docToDelete = docId || messageId;
    let firestoreDeleted = true;
    let firestoreWarning = null;
    try {
      const delRes = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/whatsappMessages/${encodeURIComponent(docToDelete)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${idToken}` } });
      if (!delRes.ok && delRes.status !== 404) {
        firestoreDeleted = false;
        firestoreWarning = 'El mensaje se eliminó de WhatsApp, pero no se pudo borrar del panel (Firestore devolvió el estado ' + delRes.status + ').';
      }
    } catch (e) {
      firestoreDeleted = false;
      firestoreWarning = 'El mensaje se eliminó de WhatsApp, pero no se pudo borrar del panel.';
    }
    return res.status(200).json({ ok: true, firestoreDeleted, warning: firestoreWarning });
  } catch (err) {
    console.error('Error en eliminar-whatsapp:', err);
    return res.status(500).json({ ok: false, error: 'Error interno del servidor.' });
  }
}
