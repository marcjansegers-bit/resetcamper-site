// Toont een foto die via het beheer is geüpload. De bestandsnaam is uniek, dus de CDN mag hem lang bewaren.
const store = require('../lib/store');

module.exports = async (req, res) => {
  const p = String(req.query.p || '');
  if (!/^cms\/photos\/[a-z0-9-]{8,80}\.jpg$/.test(p)) { res.status(404).send('Niet gevonden'); return; }
  try {
    const r = await store.readFile(p);
    if (!r) { res.status(404).send('Niet gevonden'); return; }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    const chunks = [];
    for await (const c of r.stream) chunks.push(Buffer.from(c));
    res.status(200).send(Buffer.concat(chunks));
  } catch (e) {
    res.status(500).send('Fout');
  }
};
