// Publiek: nieuwe aanvraag vanaf de website. Maakt/bijwerkt klant en maakt een boeking (status nieuw).
const crypto = require('crypto');
const store = require('../lib/store');
const { ip } = require('../lib/auth');
const { DAYS, isDate, endFor, settings, busy, checkStart } = require('../lib/booking');
const mail = require('../lib/mail');

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const WIE = ['Alleen', 'Met mijn partner', 'Met vrienden of vriendinnen', 'Ouder en kind'];
const PERIODES = ['', 'Maart 2027 (pilot)', 'April tot en met juni 2027', 'Zomer 2027', 'Later in 2027', 'Ik weet het nog niet'];
const EXTRAS = ['stilte en gebed', 'gespreksvragen', 'kampeerplekken', 'Resettracker eerst'];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (b.website) return res.status(200).json({ ok: true, ref: 'RC-000000' }); // honeypot

  try {
    if (await store.hit('request', ip(req), 60 * 60 * 1000, 8)) {
      return res.status(429).json({ error: 'Te veel aanvragen. Probeer het later opnieuw.' });
    }
    const naam = str(b.naam, 120), email = str(b.email, 200).toLowerCase();
    const duur = str(b.duur, 40), wie = str(b.wie, 60);
    const aantal = Math.max(1, Math.min(4, parseInt(b.aantal, 10) || 1));
    const periode = str(b.periode, 60), start = str(b.startdatum, 10);
    if (!naam || !/^\S+@\S+\.\S+$/.test(email) || !DAYS[duur] || !WIE.includes(wie) || !PERIODES.includes(periode)
        || (start && !isDate(start)) || b.akkoord !== true) {
      return res.status(400).json({ error: 'Controleer je gegevens en probeer het opnieuw.' });
    }
    const einddatum = endFor(duur, start);
    if (start) {
      const [set, ranges] = await Promise.all([settings(store), busy(store)]);
      const why = checkStart(duur, start, set, ranges);
      if (why === 'BEZET') return res.status(409).json({ error: 'Deze periode is al bezet. Kies een andere datum.' });
      if (why) return res.status(400).json({ error: why, veld: 'start' });
    }
    const now = new Date().toISOString();
    const cid = store.customerId(email);
    const cp = store.P.customer(cid);
    const existing = await store.readJson(cp);
    const customer = {
      ...(existing || {}), // nieuwsbrief, bron en notities blijven bewaard
      id: cid, email, naam, tel: str(b.tel, 40) || existing?.tel || '',
      notities: existing?.notities || '',
      bron: existing?.bron || 'aanmelding',
      createdAt: existing?.createdAt || now, updatedAt: now, toestemmingOp: now,
    };
    await store.writeJson(cp, customer);

    const ref = 'RC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const booking = {
      ref, customerId: cid, status: 'nieuw',
      duur, wie, aantal, startdatum: start, einddatum, periode,
      flexibel: b.flexibel === true,
      extras: (Array.isArray(b.extras) ? b.extras : []).filter((x) => EXTRAS.includes(x)),
      bericht: str(b.bericht, 1500), notities: '',
      createdAt: now, updatedAt: now,
      historie: [{ op: now, wat: 'Aanvraag ontvangen via de website' }],
      mail: { bevestiging: false, melding: false },
    };
    try { const r = await mail.sendConfirmation(booking, customer); booking.mail.bevestiging = !!r.sent; } catch (e) { booking.mail.fout = 'bevestiging mislukt'; }
    try { const r = await mail.sendOwnerNotice(booking, customer); booking.mail.melding = !!r.sent; } catch (e) { booking.mail.fout = 'melding mislukt'; }
    await store.writeJson(store.P.booking(ref), booking);
    return res.status(200).json({ ok: true, ref, bevestigingsmail: booking.mail.bevestiging });
  } catch (e) {
    return res.status(500).json({ error: 'Opslaan lukt nu niet.' });
  }
};
