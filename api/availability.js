// Publiek: alleen bezette periodes (geen persoonsgegevens).
const { readAll } = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  try {
    const rows = await readAll('crm/bookings/');
    const busy = rows
      .filter((b) => b.status === 'bevestigd' && b.startdatum && b.einddatum)
      .map((b) => ({ start: b.startdatum, end: b.einddatum }));
    res.status(200).json({ busy });
  } catch (e) {
    res.status(200).json({ busy: [] });
  }
};
