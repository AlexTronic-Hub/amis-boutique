import admin from 'firebase-admin';

let db = null;

function getFirestore() {
  if (db) return db;
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) {
    console.error('FIREBASE_SERVICE_ACCOUNT_JSON no está configurada');
    return null;
  }
  try {
    if (!admin.apps.length) {
      const svc = JSON.parse(serviceAccountJson);
      admin.initializeApp({
        credential: admin.credential.cert(svc),
        projectId: svc.project_id,
      });
    }
    db = admin.firestore();
    return db;
  } catch (error) {
    console.error('Error inicializando Firebase Admin:', error);
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method === 'GET') {
    const mode = req.query?.['hub.mode'];
    const verifyToken = req.query?.['hub.verify_token'];
    const challenge = req.query?.['hub.challenge'];
    if (mode === 'subscribe' && verifyToken === process.env.WHATSAPP_VERIFY_TOKEN) {
      res.setHeader('Content-Type', 'text/plain');
      res.status(200).end(challenge);
      return;
    }
    res.status(403).end();
    return;
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (error) {
        console.error('Error parseando body del webhook:', error);
        res.status(200).json({ ok: true });
        return;
      }
    }
    if (!body || body.object !== 'whatsapp_business_account') {
      res.status(200).json({ ok: true });
      return;
    }
    const firestore = getFirestore();
    if (firestore) {
      try {
        for (const entry of body.entry || []) {
          for (const change of entry.changes || []) {
            if (change.field !== 'messages') continue;
            const value = change.value || {};
            if (Array.isArray(value.messages)) {
              for (const message of value.messages) {
                if (message.type !== 'text') continue;
                await firestore.collection('whatsappMessages').add({
                  phone: message.from,
                  direction: 'in',
                  text: message.text?.body,
                  waMessageId: message.id,
                  timestamp: new Date(parseInt(message.timestamp) * 1000),
                  status: 'received',
                  createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });
              }
            }
            if (Array.isArray(value.statuses)) {
              for (const status of value.statuses) {
                const snapshot = await firestore
                  .collection('whatsappMessages')
                  .where('waMessageId', '==', status.id)
                  .limit(1)
                  .get();
                if (!snapshot.empty) {
                  await snapshot.docs[0].ref.update({ status: status.status });
                }
              }
            }
          }
        }
      } catch (error) {
        console.error('Error procesando webhook de WhatsApp:', error);
      }
    }
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).end();
}
