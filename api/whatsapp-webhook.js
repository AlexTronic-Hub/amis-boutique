const ADMINS_PRODUCTO = ['5213322167960', '5213312467018'];
function parseProductoWhatsApp(texto) { const lineas = String(texto || '').split('\n').map((l) => l.trim()).filter(Boolean); if (!lineas.length || lineas[0].toUpperCase() !== 'PRODUCTO') return null; const d = {}; lineas.slice(1).forEach((l) => { const i = l.indexOf(':'); if (i > 0) d[l.slice(0, i).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] = l.slice(i + 1).trim(); }); return d; }
function precioDesdeCosto(costo) { let p = Math.ceil(costo * 1.5); while (![0, 5, 9].includes(p % 10)) p += 1; return p; }
async function responderWhatsApp(para, texto) { const token = process.env.WHATSAPP_TOKEN; const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID; if (!token || !phoneNumberId) return; try { await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ messaging_product: 'whatsapp', to: para, type: 'text', text: { body: texto } }) }); } catch (e) { console.error('Error respondiendo WhatsApp:', e); } }
async function crearBorradorProducto(message, apiKey, webhookSecret) { const caption = (message.image && message.image.caption) || ''; const datos = parseProductoWhatsApp(caption); if (!datos) return false; if (!ADMINS_PRODUCTO.includes(message.from)) return true; const faltan = []; if (!datos.nombre) faltan.push('Nombre'); if (!datos.costo || isNaN(parseFloat(datos.costo))) faltan.push('Costo'); if (!datos.tallas) faltan.push('Tallas'); if (!datos.colores) faltan.push('Colores'); if (faltan.length) { await responderWhatsApp(message.from, 'No pude crear el borrador, falta: ' + faltan.join(', ') + '. Manda la foto con la estructura PRODUCTO completa.'); return true; } let foto = ''; try { const token = process.env.WHATSAPP_TOKEN; const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${message.image.id}`, { headers: { Authorization: `Bearer ${token}` } }); const media = await mediaRes.json(); if (media.url) { const imgRes = await fetch(media.url, { headers: { Authorization: `Bearer ${token}` } }); const buf = Buffer.from(await imgRes.arrayBuffer()); if (buf.length < 700000) foto = 'data:' + (media.mime_type || 'image/jpeg') + ';base64,' + buf.toString('base64'); } } catch (e) { console.error('Error bajando foto WhatsApp:', e); } const costo = parseFloat(datos.costo); const precio = datos.precio && !isNaN(parseFloat(datos.precio)) ? parseFloat(datos.precio) : precioDesdeCosto(costo); const tallas = datos.tallas.split(',').map((t) => t.trim()).filter(Boolean); const colores = datos.colores.split(',').map((c) => c.trim()).filter(Boolean); const esProveedor = (datos.tipo || '').toLowerCase().startsWith('proveedor'); const cantidad = datos.cantidad && !isNaN(parseInt(datos.cantidad, 10)) ? parseInt(datos.cantidad, 10) : 0; const stockFields = {}; tallas.forEach((t) => colores.forEach((c) => { stockFields[t + '|' + c] = esProveedor ? { stringValue: 'proveedor' } : { integerValue: String(cantidad) }; })); const codigo = 'AMIS' + String(Math.floor(1000 + Math.random() * 9000)); const fields = { name: { stringValue: datos.nombre }, description: { stringValue: datos.descripcion || '' }, details: { stringValue: '' }, cost: { doubleValue: costo }, price: { doubleValue: precio }, category: { stringValue: datos.categoria || 'Conjuntos' }, codigo: { stringValue: codigo }, sizes: { arrayValue: { values: tallas.map((t) => ({ stringValue: t })) } }, colors: { arrayValue: { values: colores.map((c) => ({ mapValue: { fields: { name: { stringValue: c }, hex: { stringValue: '#000000' }, imgIdx: { integerValue: '0' } } } })) } }, images: { arrayValue: { values: foto ? [{ stringValue: foto }] : [] } }, stock: { mapValue: { fields: stockFields } }, stockMinimo: { integerValue: '1' }, active: { booleanValue: false }, borrador: { booleanValue: true }, ubicacion: { stringValue: esProveedor ? '' : (datos.ubicacion || '') }, webhookSecret: { stringValue: webhookSecret }, createdAt: { timestampValue: new Date().toISOString() } }; const res = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/products?key=${apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) }); if (!res.ok) { console.error('Error creando borrador:', await res.text()); await responderWhatsApp(message.from, 'Hubo un error creando el borrador de ' + datos.nombre + '. Inténtalo de nuevo.'); return true; } await responderWhatsApp(message.from, 'Borrador creado: ' + datos.nombre + ' (' + codigo + '), precio $' + precio + '. Revísalo en Administrar Productos y dale Publicar.'); return true; }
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
          if (!message) continue;
          if (message.image && message.image.caption && parseProductoWhatsApp(message.image.caption)) { try { await crearBorradorProducto(message, apiKey, webhookSecret); } catch (e) { console.error(e); } continue; }
          if (message.text && message.text.body && parseProductoWhatsApp(message.text.body) && ADMINS_PRODUCTO.includes(message.from)) { await responderWhatsApp(message.from, 'Manda la estructura PRODUCTO pegada a la foto, no en mensaje aparte.'); continue; }
          if (!message.text || !message.text.body) continue;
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
            const patchResponse = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/whatsappMessages/${status.id}?updateMask.fieldPaths=status&updateMask.fieldPaths=webhookSecret&key=${apiKey}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fields: {
                  status: { stringValue: status.status }, webhookSecret: { stringValue: webhookSecret }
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
