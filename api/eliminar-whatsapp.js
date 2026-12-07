// Eliminar un mensaje de WhatsApp enviado por la tienda.
// Recibe { idToken, messageId } (docId opcional: id del documento en
// 'whatsappMessages'; si no viene, se usa messageId, que es el id del
// documento cuando el mensaje se guardo con su waMessageId).
// 1) Verifica que quien llama es admin, exactamente como
// api/enviar-whatsapp.js (uid del JWT, users/{uid}, role === 'admin').
// 2) Pide a Meta borrar el mensaje para todos (DELETE /v21.0/{messageId}).
//    Si Meta lo rechaza, no se borra nada y se devuelve su error.
// 3) Solo si Meta acepta, borra el documento de 'whatsappMessages'.
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido. Usa POST.' });
  }
  try {
    const body = req.body || {};
    const { idToken, messageId, docId } = body;
    if (!idToken || !messageId) {
      return res.status(400).json({ ok: false, error: 'Faltan idToken o messageId.' });
    }
    const parts = idToken.split('.');
    if (parts.length !== 3) {
      return res.status(401).json({ ok: false, error: 'Token inválido.' });
    }
    const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
    const uid = payload.user_id || payload.sub;
    if (!uid) {
      return res.status(401).json({ ok: false, error: 'Token inválido.' });
    }
    const userRes = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/users/${uid}`, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!userRes.ok) {
      return res.status(401).json({ ok: false, error: 'No se pudo verificar el usuario.' });
    }
    const userDoc = await userRes.json();
    const role = userDoc.fields && userDoc.fields.role && userDoc.fields.role.stringValue;
    if (role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'Solo un administrador puede eliminar mensajes de WhatsApp.' });
    }
    const token = process.env.WHATSAPP_TOKEN;
    if (!token) {
      return res.status(500).json({ ok: false, error: 'Falta configurar WHATSAPP_TOKEN en Vercel.' });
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
};
