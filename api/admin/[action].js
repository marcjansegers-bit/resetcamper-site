// Beheer-API (alleen met inlog). Eén functie voor alle acties.
const store = require('../../lib/store');
const auth = require('../../lib/auth');
const mail = require('../../lib/mail');
const { STATUSES, isDate, addDays, endFor, overlap, settings, busy, SETTINGS_PATH } = require('../../lib/booking');
const crypto = require('crypto');
const cms = require('../../lib/cms');

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const send = (res, code, obj) => { res.setHeader('Cache-Control', 'no-store'); res.status(code).json(obj); };

function csvCell(v) {
  let s = Array.isArray(v) ? v.join('; ') : String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // CSV-injectie voorkomen
  return '"' + s.replace(/"/g, '""') + '"';
}

// Breedte en hoogte uit een JPEG lezen (SOF-blok); null als het geen JPEG is.
function jpegSize(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) {
      const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7);
      return w && h ? { w, h } : null;
    }
    i += 2 + len;
  }
  return null;
}

module.exports = async (req, res) => {
  const action = String(req.query.action || '');
  const body = req.body && typeof req.body === 'object' ? req.body : {};

  if (action === 'users') return send(res, 200, { users: auth.publicUsers() });

  if (action === 'login') {
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    const u = auth.userById(String(body.user || ''));
    if (!u) return send(res, 400, { error: 'Kies wie er inlogt.' });
    if (!auth.configured(u)) return send(res, 503, { error: `Het wachtwoord voor ${u.naam} is nog niet ingesteld.` });
    const who = auth.ip(req);
    if ((await store.failCount('login', who, 15 * 60 * 1000)) >= 8) return send(res, 429, { error: 'Te veel pogingen. Probeer het over 15 minuten opnieuw.' });
    if (auth.checkPassword(u, String(body.password || ''))) {
      res.setHeader('Set-Cookie', auth.makeCookie(u));
      return send(res, 200, { ok: true, user: { id: u.id, naam: u.naam } });
    }
    await store.hit('login', who, 15 * 60 * 1000, 1000);
    await new Promise((r) => setTimeout(r, 700));
    return send(res, 401, { error: 'Onjuist wachtwoord.' });
  }
  if (action === 'logout') { res.setHeader('Set-Cookie', auth.clearCookie()); return send(res, 200, { ok: true }); }

  const me = auth.currentUser(req);
  if (!me) return send(res, 401, { error: 'Niet ingelogd.' });
  if (req.method !== 'GET' && req.headers['x-rc'] !== '1') return send(res, 403, { error: 'Ongeldig verzoek.' });

  try {
    if (action === 'me') return send(res, 200, { ok: true, user: { id: me.id, naam: me.naam }, users: auth.USERS.map((u) => ({ id: u.id, naam: u.naam })), mail: mail.configured() });

    if (action === 'data') {
      const [customers, bookings, blocks, set] = await Promise.all([store.readAll('crm/customers/'), store.readAll('crm/bookings/'), store.readAll('crm/blocks/'), settings(store)]);
      return send(res, 200, { customers, bookings, blocks, settings: set, mail: mail.configured(), user: { id: me.id, naam: me.naam }, users: auth.USERS.map((u) => ({ id: u.id, naam: u.naam })) });
    }

    if (action === 'export') {
      const [customers, bookings] = await Promise.all([store.readAll('crm/customers/'), store.readAll('crm/bookings/')]);
      const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));
      const head = ['Referentie', 'Status', 'Toegewezen', 'Naam', 'E-mail', 'Telefoon', 'Duur', 'Gezelschap', 'Aantal', 'Start', 'Einde', 'Periode', 'Flexibel', 'Extra', 'Bericht', 'Notities', 'Aangemaakt'];
      const rows = bookings.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((b) => {
        const c = cmap[b.customerId] || {};
        return [b.ref, b.status, b.toegewezen, c.naam, c.email, c.tel, b.duur, b.wie, b.aantal, b.startdatum, b.einddatum, b.periode, b.flexibel ? 'ja' : 'nee', b.extras, b.bericht, b.notities, b.createdAt].map(csvCell).join(',');
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="resetcamper-boekingen.csv"');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send('\ufeff' + [head.map(csvCell).join(','), ...rows].join('\n'));
    }

    if (action === 'booking') {
      const ref = str(body.ref, 20);
      if (!/^RC-[0-9A-F]{8}$/.test(ref)) return send(res, 400, { error: 'Ongeldige referentie.' });
      const p = store.P.booking(ref);
      const b = await store.readJson(p);
      if (!b) return send(res, 404, { error: 'Boeking niet gevonden.' });
      const now = new Date().toISOString();
      const log = [];
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) return send(res, 400, { error: 'Ongeldige status.' });
        if (body.status !== b.status) { log.push(`Status: ${b.status} → ${body.status}`); b.status = body.status; }
      }
      if (body.startdatum !== undefined) {
        const s = str(body.startdatum, 10);
        if (s && !isDate(s)) return send(res, 400, { error: 'Ongeldige datum.' });
        b.startdatum = s; b.einddatum = isDate(body.einddatum) ? body.einddatum : endFor(b.duur, s);
        log.push(`Periode: ${b.startdatum || '-'} t/m ${b.einddatum || '-'}`);
      } else if (body.einddatum !== undefined && isDate(body.einddatum)) { b.einddatum = body.einddatum; }
      if (b.startdatum && b.einddatum && b.einddatum <= b.startdatum) return send(res, 400, { error: 'De einddatum moet na de startdatum liggen.' });
      if (b.status === 'bevestigd') {
        if (!b.startdatum || !b.einddatum) return send(res, 400, { error: 'Vul eerst een start- en einddatum in. Pas dan kun je de reservering bevestigen.' });
        const clash = (await busy(store)).find((x) => x.ref !== b.ref && overlap(b.startdatum, b.einddatum, x.start, x.end));
        if (clash) return send(res, 409, { error: clash.soort === 'blok' ? 'Deze periode is geblokkeerd in de kalender.' : `Overlapt met bevestigde reservering ${clash.ref}.` });
      }
      if (body.notities !== undefined && str(body.notities, 4000) !== (b.notities || '')) { b.notities = str(body.notities, 4000); log.push('Notitie bijgewerkt'); }
      if (body.toegewezen !== undefined) {
        const t = body.toegewezen === '' ? '' : (auth.userById(String(body.toegewezen)) || {}).id;
        if (t === undefined) return send(res, 400, { error: 'Onbekende persoon.' });
        if (t !== (b.toegewezen || '')) { b.toegewezen = t; log.push(`Toegewezen aan: ${t ? auth.userById(t).naam : 'niemand'}`); }
      }
      b.updatedAt = now;
      log.forEach((wat) => b.historie.push({ op: now, wat, door: me.naam }));
      await store.writeJson(p, b);
      return send(res, 200, { ok: true, booking: b });
    }

    if (action === 'customer') {
      const id = str(body.id, 32);
      if (!/^[0-9a-f]{16}$/.test(id)) return send(res, 400, { error: 'Ongeldig id.' });
      const p = store.P.customer(id);
      const c = await store.readJson(p);
      if (!c) return send(res, 404, { error: 'Klant niet gevonden.' });
      if (body.naam !== undefined) c.naam = str(body.naam, 120) || c.naam;
      if (body.tel !== undefined) c.tel = str(body.tel, 40);
      if (body.notities !== undefined) c.notities = str(body.notities, 4000);
      if (body.notities !== undefined) c.notitiesDoor = me.naam;
      if (body.nieuwsbrief !== undefined && !!body.nieuwsbrief !== !!c.nieuwsbrief) {
        const now = new Date().toISOString();
        c.nieuwsbrief = !!body.nieuwsbrief;
        if (c.nieuwsbrief) { c.nieuwsbriefOp = now; c.nieuwsbriefBron = `vastgelegd door ${me.naam}`; delete c.nieuwsbriefUit; }
        else c.nieuwsbriefUit = now;
      }
      c.updatedAt = new Date().toISOString();
      await store.writeJson(p, c);
      return send(res, 200, { ok: true, customer: c });
    }

    if (action === 'photo-upload') { // foto voor de website, al verkleind in de browser
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const buf = Buffer.from(String(body.data || ''), 'base64');
      if (buf.length < 1000 || buf.length > 3 * 1024 * 1024) return send(res, 400, { error: 'De foto is te groot of leeg. Kies een andere foto.' });
      const size = jpegSize(buf);
      if (!size) return send(res, 400, { error: 'Dit bestand is geen geldige foto.' });
      const slot = String(body.key || '').replace(/^foto\./, '').replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'foto';
      const path = `cms/photos/${slot}-${Date.now().toString(36)}-${require('crypto').randomBytes(3).toString('hex')}.jpg`;
      await store.writeFile(path, buf, 'image/jpeg');
      return send(res, 200, { ok: true, src: `/api/photo?p=${path}`, w: size.w, h: size.h });
    }

    if (action === 'contact-add') { // zelf een contact toevoegen
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const naam = str(body.naam, 120), email = str(body.email, 200).toLowerCase();
      if (!naam) return send(res, 400, { error: 'Vul een naam in.' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Vul een geldig e-mailadres in.' });
      const id = store.customerId(email);
      if (await store.readJson(store.P.customer(id))) return send(res, 409, { error: 'Er staat al een contact met dit e-mailadres.', id });
      const now = new Date().toISOString();
      const nieuws = body.nieuwsbrief === true;
      const notities = str(body.notities, 4000);
      const c = {
        id, email, naam, tel: str(body.tel, 40), notities, ...(notities ? { notitiesDoor: me.naam } : {}),
        bron: 'handmatig', toegevoegdDoor: me.naam,
        nieuwsbrief: nieuws, ...(nieuws ? { nieuwsbriefOp: now, nieuwsbriefBron: `vastgelegd door ${me.naam}` } : {}),
        createdAt: now, updatedAt: now,
      };
      await store.writeJson(store.P.customer(id), c);
      return send(res, 200, { ok: true, customer: c });
    }

    if (action === 'export-contacts') {
      const [customers, bookings] = await Promise.all([store.readAll('crm/customers/'), store.readAll('crm/bookings/')]);
      const alleenNieuws = String(req.query.nieuws || '') === '1';
      const BRON = { aanmelding: 'Aanmelding', interesselijst: 'Nieuwslijst', handmatig: 'Zelf toegevoegd' };
      const head = ['Naam', 'E-mail', 'Telefoon', 'Eerste contact via', 'Wil nieuws', 'Nieuws sinds', 'Aanmeldingen', 'Contact sinds', 'Notities'];
      const rows = customers.filter((c) => !alleenNieuws || c.nieuwsbrief).sort((a, b) => (a.naam || a.email).localeCompare(b.naam || b.email)).map((c) =>
        [c.naam, c.email, c.tel, BRON[c.bron] || 'Aanmelding', c.nieuwsbrief ? 'ja' : 'nee', c.nieuwsbrief ? c.nieuwsbriefOp : '', bookings.filter((b) => b.customerId === c.id).length, c.createdAt, c.notities].map(csvCell).join(','));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="resetcamper-${alleenNieuws ? 'nieuws' : 'contacten'}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send('\ufeff' + [head.map(csvCell).join(','), ...rows].join('\n'));
    }

    if (action === 'delete') { // AVG: klant en alle bijbehorende boekingen verwijderen
      const id = str(body.customerId, 32);
      if (!/^[0-9a-f]{16}$/.test(id)) return send(res, 400, { error: 'Ongeldig id.' });
      if (body.bevestig !== 'VERWIJDER') return send(res, 400, { error: 'Bevestiging ontbreekt.' });
      const bookings = (await store.readAll('crm/bookings/')).filter((b) => b.customerId === id);
      await Promise.all(bookings.map((b) => store.remove(store.P.booking(b.ref))));
      await store.remove(store.P.customer(id));
      return send(res, 200, { ok: true, verwijderd: bookings.length });
    }

    if (action === 'mail') {
      const ref = str(body.ref, 20);
      const b = await store.readJson(store.P.booking(ref));
      if (!b) return send(res, 404, { error: 'Boeking niet gevonden.' });
      const c = await store.readJson(store.P.customer(b.customerId));
      if (!c) return send(res, 404, { error: 'Klant niet gevonden.' });
      if (!mail.configured()) return send(res, 503, { error: 'Mail is nog niet ingesteld (SMTP_USER en SMTP_PASS).' });
      await mail.sendConfirmation(b, c);
      b.mail = { ...(b.mail || {}), bevestiging: true };
      b.historie.push({ op: new Date().toISOString(), wat: 'Bevestigingsmail opnieuw verstuurd', door: me.naam });
      await store.writeJson(store.P.booking(ref), b);
      return send(res, 200, { ok: true });
    }

    if (action === 'mail-reserved') { // reservering bevestigd: mail naar de gast
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const ref = str(body.ref, 20);
      if (!/^RC-[0-9A-F]{8}$/.test(ref)) return send(res, 400, { error: 'Ongeldige referentie.' });
      const b = await store.readJson(store.P.booking(ref));
      if (!b) return send(res, 404, { error: 'Aanmelding niet gevonden.' });
      if (b.status !== 'bevestigd' || !b.startdatum || !b.einddatum) return send(res, 400, { error: 'Bevestig eerst de reservering met een start- en einddatum.' });
      const c = await store.readJson(store.P.customer(b.customerId));
      if (!c) return send(res, 404, { error: 'Contact niet gevonden.' });
      if (!mail.configured()) return send(res, 503, { error: 'Mail is nog niet ingesteld (SMTP_USER en SMTP_PASS).' });
      await mail.sendReserved(b, c);
      const now = new Date().toISOString();
      b.mail = { ...(b.mail || {}), reservering: now };
      b.historie.push({ op: now, wat: 'Mail "reservering bevestigd" verstuurd', door: me.naam });
      await store.writeJson(store.P.booking(ref), b);
      return send(res, 200, { ok: true, booking: b });
    }

    if (action === 'block-save') { // periode blokkeren, bijvoorbeeld voor onderhoud of eigen gebruik
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const start = str(body.start, 10), tot = str(body.tot, 10), reden = str(body.reden, 200);
      if (!isDate(start) || !isDate(tot)) return send(res, 400, { error: 'Vul een begin- en einddatum in.' });
      if (tot < start) return send(res, 400, { error: 'De einddatum ligt voor de begindatum.' });
      const end = addDays(tot, 1); // opgeslagen als [start, end)
      const id = body.id ? str(body.id, 20) : crypto.randomBytes(5).toString('hex');
      if (!/^[0-9a-f]{10}$/.test(id)) return send(res, 400, { error: 'Ongeldig id.' });
      const path = `crm/blocks/${id}.json`;
      const old = body.id ? await store.readJson(path) : null;
      if (body.id && !old) return send(res, 404, { error: 'Blokkade niet gevonden.' });
      const clash = (await busy(store)).find((x) => x.soort === 'reservering' && overlap(start, end, x.start, x.end));
      if (clash) return send(res, 409, { error: `In deze periode staat al bevestigde reservering ${clash.ref}.` });
      const now = new Date().toISOString();
      const blk = { ...(old || { createdAt: now, door: me.naam }), id, start, end, reden, updatedAt: now, bijgewerktDoor: me.naam };
      await store.writeJson(path, blk);
      return send(res, 200, { ok: true, block: blk });
    }

    if (action === 'block-delete') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const id = str(body.id, 20);
      if (!/^[0-9a-f]{10}$/.test(id)) return send(res, 400, { error: 'Ongeldig id.' });
      await store.remove(`crm/blocks/${id}.json`);
      return send(res, 200, { ok: true });
    }

    if (action === 'settings-save') { // vanaf wanneer en tot wanneer de website reserveringen aanneemt
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const vanaf = str(body.vanaf, 10), tot = str(body.tot, 10);
      if (!isDate(vanaf) || !isDate(tot)) return send(res, 400, { error: 'Vul beide datums in.' });
      if (tot < vanaf) return send(res, 400, { error: 'De einddatum ligt voor de begindatum.' });
      const set = { vanaf, tot, updatedAt: new Date().toISOString(), door: me.naam };
      await store.writeJson(SETTINGS_PATH, set);
      return send(res, 200, { ok: true, settings: set });
    }

    if (action === 'content') { // websiteteksten: velden, standaardtekst en wat is aangepast
      const doc = await cms.load(store);
      return send(res, 200, { fields: cms.SCHEMA, defaults: cms.defaults(), values: doc.values || {}, updatedAt: doc.updatedAt || '', door: doc.door || '' });
    }

    if (action === 'content-save') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      const doc = await cms.load(store);
      if (String(body.updatedAt || '') !== String(doc.updatedAt || '')) {
        return send(res, 409, { error: `${doc.door || 'Iemand anders'} heeft de teksten net ook aangepast. Herlaad de pagina en probeer het opnieuw.` });
      }
      const { values, errors } = cms.clean(body.values);
      if (errors.length) return send(res, 400, { error: errors.join(' ') });
      const saved = await cms.save(store, values, me.naam);
      return send(res, 200, { ok: true, values: saved.values, updatedAt: saved.updatedAt, door: saved.door });
    }

    return send(res, 404, { error: 'Onbekende actie.' });
  } catch (e) {
    return send(res, 500, { error: 'Er ging iets mis op de server.' });
  }
};
