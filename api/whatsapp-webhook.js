const ADMINS_PRODUCTO = ['5213322167960', '5213312467018'];
function parseProductoWhatsApp(texto) { const lineas = String(texto || '').split('\n').map((l) => l.trim()).filter(Boolean); if (!lineas.length || lineas[0].toUpperCase() !== 'PRODUCTO') return null; const d = {}; lineas.slice(1).forEach((l) => { const i = l.indexOf(':'); if (i > 0) d[l.slice(0, i).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] = l.slice(i + 1).trim(); }); return d; }
function precioDesdeCosto(costo) { let p = Math.ceil(costo * 1.5); while (![0, 5, 9].includes(p % 10)) p += 1; return p; }
async function responderWhatsApp(para, texto) { const token = process.env.WHATSAPP_TOKEN; const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID; if (!token || !phoneNumberId) return; try { await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ messaging_product: 'whatsapp', to: para, type: 'text', text: { body: texto } }) }); } catch (e) { console.error('Error respondiendo WhatsApp:', e); } }
const HEX_COLORES = {'negro':'#000000','blanco':'#FFFFFF','hueso':'#F2EDE4','crema':'#EFEAD7','beige':'#D9C7A7','beis':'#D9C7A7','champan':'#E7CE8C','dorado':'#C9A227','plateado':'#C0C0C0','gris':'#808080','gris oscuro':'#4A4A4A','gris claro':'#C8C8C8','cafe':'#6F4E37','cafe oscuro':'#3E2723','cafe claro':'#A67B5B','camel':'#C19A6B','nude':'#E3BC9A','piel':'#E8C39E','vino':'#722F37','tinto':'#47141B','rojo':'#C0392B','rojo oscuro':'#7B1E1E','rosa':'#F4A7B9','rosa palo':'#D8A7B1','rosa fuerte':'#E75480','fucsia':'#D6336C','morado':'#6C3483','lila':'#C3A6D9','lavanda':'#B9A7D9','azul':'#2E6FDB','azul marino':'#1B2A4A','azul cielo':'#87CEEB','azul claro':'#A8C8EC','azul rey':'#1D4ED8','celeste':'#A8D8EA','turquesa':'#40C4B8','verde':'#2E7D32','verde oscuro':'#14532D','verde claro':'#8FD18B','verde olivo':'#6B7C3F','verde menta':'#98E4C8','amarillo':'#F2C94C','mostaza':'#D4A017','naranja':'#E67E22','coral':'#FF7F50','salmon':'#FA8072','marron':'#5D4037','chocolate':'#4E2A1E','terracota':'#C96F4A','ladrillo':'#9C4A2F','guinda':'#6E1423','khaki':'#B8A67A','caqui':'#B8A67A','arena':'#D6C7A8','taupe':'#8B7D6B','topo':'#8B7D6B','marfil':'#FFFFF0','perla':'#EDE6D6','esmeralda':'#0E7C61','jade':'#00A86B','menta':'#B8E8D4','pistache':'#A8C686','limon':'#E8E04A','melon':'#F5B78E','durazno':'#F7C59F','ciruela':'#6E2B4E','uva':'#5B2C6F','magenta':'#C2187A','multicolor':'#B565A7','violeta':'#7D3C98','violeta oscuro':'#4A235A','morado oscuro':'#4A235A','rosa mexicano':'#E4007C','azul petroleo':'#14586B','verde botella':'#0B4F3A','verde militar':'#4B5320','amarillo pastel':'#F7E7A0','rosa pastel':'#F6C6D8','azul pastel':'#B7D3F2','lila pastel':'#DCC7EC','cafe con leche':'#B08968','chocolate oscuro':'#3B1F16','rojo quemado':'#8E2A22','naranja quemado':'#B85C2E','gris perla':'#D9D9D6','blanco roto':'#F5F0E8','negro azabache':'#0A0A0A','dorado rosa':'#E0A899','plata':'#C7C9CC','cobre':'#B87333','bronce':'#A97142','marino':'#1B2A4A','rey':'#1D4ED8','cielo':'#87CEEB','olivo':'#6B7C3F','menta pastel':'#C8EEDC','fresa':'#E75480','cereza':'#9B1B30','frambuesa':'#B03060','berenjena':'#4B2142','mostaza oscuro':'#B8860B','arena oscura':'#B8A67A','humo':'#6E6E6E','carbon':'#2B2B2B','grafito':'#3A3A3A'}; function hexColorAmis(nombre) { var n = String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); if (HEX_COLORES[n]) return HEX_COLORES[n]; var mejor = null; Object.keys(HEX_COLORES).forEach(function(k) { if (n.indexOf(k) >= 0 && (!mejor || k.length > mejor.length)) mejor = k; }); return mejor ? HEX_COLORES[mejor] : '#000000'; } async function bajarFotoWhatsApp(message) { try { const token = process.env.WHATSAPP_TOKEN; const mediaRes = await fetch('https://graph.facebook.com/v21.0/' + message.image.id, { headers: { Authorization: 'Bearer ' + token } }); const media = await mediaRes.json(); if (media.url) { const imgRes = await fetch(media.url, { headers: { Authorization: 'Bearer ' + token } }); const buf = Buffer.from(await imgRes.arrayBuffer()); if (buf.length < 700000) return 'data:' + (media.mime_type || 'image/jpeg') + ';base64,' + buf.toString('base64'); } } catch (e) { console.error('Error bajando foto WhatsApp:', e); } return ''; } async function agregarFotoBorrador(message, apiKey, webhookSecret) { if (!ADMINS_PRODUCTO.includes(message.from)) return false; const foto = await bajarFotoWhatsApp(message); if (!foto) return false; for (let espera = 0; espera <= 9; espera++) { let encontroBorrador = false; for (let intento = 0; intento < 6; intento++) { const q = await fetch('https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents:runQuery?key=' + apiKey, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'products' }], where: { fieldFilter: { field: { fieldPath: 'borrador' }, op: 'EQUAL', value: { booleanValue: true } } }, limit: 20 } }) }); const rows = await q.json(); let mejor = null; (Array.isArray(rows) ? rows : []).forEach(function(r) { if (!r.document) return; const f = r.document.fields || {}; if (!f.creadoPor || f.creadoPor.stringValue !== message.from) return; const imgs = (f.images && f.images.arrayValue && f.images.arrayValue.values) || []; const cols = (f.colors && f.colors.arrayValue && f.colors.arrayValue.values) || []; if (imgs.length >= cols.length) return; const creado = f.createdAt && f.createdAt.timestampValue ? Date.parse(f.createdAt.timestampValue) : 0; if (Date.now() - creado > 3 * 60 * 1000) return; if (!mejor || creado > mejor.creado) mejor = { doc: r.document, f: f, imgs: imgs, cols: cols, creado: creado }; }); if (!mejor) break; encontroBorrador = true; const idx = mejor.imgs.length; const nuevasImgs = mejor.imgs.concat([{ stringValue: foto }]); const nuevasCols = mejor.cols.map(function(c, i) { const cf = (c.mapValue && c.mapValue.fields) || {}; return { mapValue: { fields: { name: cf.name || { stringValue: '' }, hex: cf.hex || { stringValue: '#000000' }, imgIdx: { integerValue: String(i <= idx ? i : idx) } } } }; }); const docId = mejor.doc.name.split('/').pop(); const res = await fetch('https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/products/' + docId + '?updateMask.fieldPaths=images&updateMask.fieldPaths=colors&updateMask.fieldPaths=webhookSecret&key=' + apiKey + '&currentDocument.updateTime=' + encodeURIComponent(mejor.doc.updateTime), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { images: { arrayValue: { values: nuevasImgs } }, colors: { arrayValue: { values: nuevasCols } }, webhookSecret: { stringValue: webhookSecret } } }) }); if (res.ok) { const nombreColor = (mejor.cols[idx] && mejor.cols[idx].mapValue.fields.name.stringValue) || ''; await responderWhatsApp(message.from, 'Foto agregada al color ' + nombreColor + ' (' + (idx + 1) + ' de ' + mejor.cols.length + ').'); return true; } console.error('Error agregando foto:', await res.text()); if (intento < 5) await new Promise(function(r) { setTimeout(r, 700); }); } if (encontroBorrador) return false; if (espera < 9) await new Promise(function(r) { setTimeout(r, 5000); }); } return false; } async function crearBorradorProducto(message, apiKey, webhookSecret) { const caption = (message.image && message.image.caption) || ''; const datos = parseProductoWhatsApp(caption); if (!datos) return false; if (!ADMINS_PRODUCTO.includes(message.from)) return true; const faltan = []; if (!datos.nombre) faltan.push('Nombre'); if (!datos.costo || isNaN(parseFloat(datos.costo))) faltan.push('Costo'); if (!datos.tallas) faltan.push('Tallas'); if (!datos.colores) faltan.push('Colores'); if (faltan.length) { await responderWhatsApp(message.from, 'No pude crear el borrador, falta: ' + faltan.join(', ') + '. Manda la foto con la estructura PRODUCTO completa.'); return true; } let foto = ''; try { const token = process.env.WHATSAPP_TOKEN; const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${message.image.id}`, { headers: { Authorization: `Bearer ${token}` } }); const media = await mediaRes.json(); if (media.url) { const imgRes = await fetch(media.url, { headers: { Authorization: `Bearer ${token}` } }); const buf = Buffer.from(await imgRes.arrayBuffer()); if (buf.length < 700000) foto = 'data:' + (media.mime_type || 'image/jpeg') + ';base64,' + buf.toString('base64'); } } catch (e) { console.error('Error bajando foto WhatsApp:', e); } const costo = parseFloat(datos.costo); const precio = datos.precio && !isNaN(parseFloat(datos.precio)) ? parseFloat(datos.precio) : precioDesdeCosto(costo); const tallas = datos.tallas.split(',').map((t) => t.trim()).filter(Boolean); const colores = datos.colores.split(',').map((c) => c.trim()).filter(Boolean); const esProveedor = (datos.tipo || '').toLowerCase().startsWith('proveedor'); const cantidad = datos.cantidad && !isNaN(parseInt(datos.cantidad, 10)) ? parseInt(datos.cantidad, 10) : 0; const stockFields = {}; tallas.forEach((t) => colores.forEach((c) => { stockFields[t + '|' + c] = esProveedor ? { stringValue: 'proveedor' } : { integerValue: String(cantidad) }; })); const codigo = 'AMIS' + String(Math.floor(1000 + Math.random() * 9000)); const fields = { name: { stringValue: datos.nombre }, description: { stringValue: datos.descripcion || '' }, details: { stringValue: datos.detalles || '' }, cost: { doubleValue: costo }, price: { doubleValue: precio }, category: { stringValue: (datos.categoria || 'conjuntos').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim() }, codigo: { stringValue: codigo }, sizes: { arrayValue: { values: tallas.map((t) => ({ stringValue: t })) } }, colors: { arrayValue: { values: colores.map((c) => ({ mapValue: { fields: { name: { stringValue: c }, hex: { stringValue: hexColorAmis(c) }, imgIdx: { integerValue: '0' } } } })) } }, images: { arrayValue: { values: foto ? [{ stringValue: foto }] : [] } }, stock: { mapValue: { fields: stockFields } }, stockMinimo: { integerValue: '1' }, active: { booleanValue: false }, borrador: { booleanValue: true }, creadoPor: { stringValue: message.from }, ubicacion: { stringValue: esProveedor ? '' : (datos.ubicacion || '') }, webhookSecret: { stringValue: webhookSecret }, createdAt: { timestampValue: new Date().toISOString() } }; const res = await fetch(`https://firestore.googleapis.com/v1/projects/amis-boutique/databases/(default)/documents/products?key=${apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) }); if (!res.ok) { console.error('Error creando borrador:', await res.text()); await responderWhatsApp(message.from, 'Hubo un error creando el borrador de ' + datos.nombre + '. Inténtalo de nuevo.'); return true; } await responderWhatsApp(message.from, 'Borrador creado: ' + datos.nombre + ' (' + codigo + '), precio $' + precio + '. Revísalo en Administrar Productos y dale Publicar.'); return true; }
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
          if (message.image && !message.image.caption) { try { if (await agregarFotoBorrador(message, apiKey, webhookSecret)) continue; } catch (e) { console.error(e); } } if (!message.text || !message.text.body) continue;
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
