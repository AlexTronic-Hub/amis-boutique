export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method === 'GET') {
    const query = req.query || {};
    let urlParams = null;
    try {
      urlParams = new URL(req.url || '', 'http://localhost').searchParams;
    } catch {}
    const mode = query['hub.mode'] ?? urlParams?.get('hub.mode');
    const token = query['hub.verify_token'] ?? urlParams?.get('hub.verify_token');
    const challenge = query['hub.challenge'] ?? urlParams?.get('hub.challenge');
    if (mode === 'subscribe' && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
      res.status(200).send(challenge);
      return;
    }
    res.status(403).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).end();
    return;
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    if (!body || body.object !== 'whatsapp_business_account') {
      res.status(200).json({ ok: true });
      return;
    }

    const apiKey = process.env.FIREBASE_WEB_API_KEY;
    const webhookSecret = process.env.WHATSAPP_WEBHOOK_SECRET;
    if (!apiKey || !webhookSecret) {
      console.error('Missing FIREBASE_WEB_API_KEY or WHATSAPP_WEBHOOK_SECRET environment variables');
      res.status(200).json({ ok: true });
      return;
    }

    const entries = body.entry || [];
    for (const entry of entries) {
      const changes = entry.changes || entry.change || [];
      const changeList = Array.isArray(changes) ? changes : [changes];
      for (const change of changeList) {
        if (!change || change.field !== 'messages') continue;
        const value = change.value || {};

        const messages = value.messages || [];
        for (const message of messages) {
          if (!message || !message.text || !message.text.body) continue;
          try {
            const response = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/whatsappMessages?key=${apiKey}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fields: {
                  phone: { stringValue: message.from },
                  direction: { stringValue: 'in' },
                  text: { stringValue: message.text.body },
                  waMessageId: { stringValue: message.id },
                  timestamp: { timestampValue: new Date(parseInt(message.timestamp) * 1000).toISOString() },
                  status: { stringValue: 'received' },
                  createdAt: { timestampValue: new Date().toISOString() },
                  webhookSecret: { stringValue: webhookSecret }, profileName: { stringValue: (value.contacts && value.contacts[0] && value.contacts[0].profile && value.contacts[0].profile.name) || '' }, waId: { stringValue: (value.contacts && value.contacts[0] && value.contacts[0].wa_id) || '' }
                }
              })
            });
            if (!response.ok) {
              console.error('Error creando documento en Firestore:', await response.text());
            }
          } catch (error) {
            console.error('Error creando documento en Firestore:', error);
          }
        }

        const statuses = value.statuses || [];
        for (const status of statuses) {
          if (!status || !status.id) continue;
          try {
            const queryResponse = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents:runQuery?key=${apiKey}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                structuredQuery: {
                  from: [{ collectionId: 'whatsappMessages' }],
                  where: {
                    fieldFilter: {
                      field: { fieldPath: 'waMessageId' },
                      op: 'EQUAL',
                      value: { stringValue: status.id }
                    }
                  },
                  limit: 1
                }
              })
            });
            if (!queryResponse.ok) {
              console.error('Error buscando documento en Firestore:', await queryResponse.text());
              continue;
            }
            const results = await queryResponse.json();
            const found = Array.isArray(results) ? results.find((r) => r.document && r.document.name) : null;
            if (!found) continue;
            const documentName = found.document.name;
            const patchResponse = await fetch(`https://firestore.googleapis.com/v1/${documentName}?updateMask.fieldPaths=status&key=${apiKey}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fields: {
                  status: { stringValue: status.status }
                }
              })
            });
            if (!patchResponse.ok) {
              console.error('Error actualizando estado en Firestore:', await patchResponse.text());
            }
          } catch (error) {
            console.error('Error actualizando estado en Firestore:', error);
          }
        }
      }
    }
  } catch (error) {
    console.error(error);
  }

  res.status(200).json({ ok: true });
}
