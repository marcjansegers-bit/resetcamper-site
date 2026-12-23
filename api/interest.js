// Publiek: inschrijven voor "Hou me op de hoogte". Zet de persoon in het CRM met nieuwsbrief aan.
const store = require('../lib/store');
const { ip } = require('../lib/auth');

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (b.website) return res.status(200).json({ ok: true }); // honeypot

  try {
    if (await store.hit('interest', ip(req), 60 * 60 * 1000, 10)) {
      return res.status(429).json({ error: 'Te veel pogingen. Probeer het later opnieuw.' });
    }
    const email = str(b.email, 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Vul een geldig e-mailadres in.' });
    if (b.akkoord !== true) return res.status(400).json({ error: 'Vink aan dat je nieuws wilt ontvangen.' });

    const now = new Date().toISOString();
    const cid = store.customerId(email);
    const cp = store.P.customer(cid);
    const existing = await store.readJson(cp);
    const customer = {
      ...(existing || {}),
      id: cid, email,
      naam: existing?.naam || '', tel: existing?.tel || '', notities: existing?.notities || '',
      bron: existing?.bron || 'interesselijst',
      nieuwsbrief: true,
      nieuwsbriefOp: existing?.nieuwsbrief ? existing.nieuwsbriefOp : now,
      nieuwsbriefBron: existing?.nieuwsbrief ? existing.nieuwsbriefBron : 'ingeschreven via de website',
      createdAt: existing?.createdAt || now, updatedAt: now,
    };
    await store.writeJson(cp, customer);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: 'Inschrijven lukt nu niet. Probeer het later opnieuw.' });
  }
};
