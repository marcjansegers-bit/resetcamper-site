// Publiek: alleen bezette periodes en het reserveervenster (geen persoonsgegevens, geen redenen).
const store = require('../lib/store');
const { busy, settings, today } = require('../lib/booking');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  try {
    const [ranges, set] = await Promise.all([busy(store), settings(store)]);
    res.status(200).json({
      busy: ranges.map((r) => ({ start: r.start, end: r.end })).sort((a, b) => a.start.localeCompare(b.start)),
      vanaf: set.vanaf, tot: set.tot, vandaag: today(),
    });
  } catch (e) {
    res.status(200).json({ busy: [], fout: true });
  }
};
