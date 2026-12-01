import crypto from 'crypto';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'text/plain');
  let toSign = req.body?.request;
  if (!toSign && req.query?.request) toSign = req.query.request;
  if (!toSign) {
    return res.status(400).send('Falta request');
  }
  if (!process.env.QZ_PRIVATE_KEY) {
    return res.status(500).send('QZ_PRIVATE_KEY no configurada');
  }
  const privateKey = process.env.QZ_PRIVATE_KEY.replace(/\\n/g, '\n');
  const signature = crypto.sign('sha512', Buffer.from(toSign, 'utf8'), privateKey).toString('base64');
  return res.status(200).send(signature);
}
