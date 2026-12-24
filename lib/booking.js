const DAYS = { 'Een weekend': 2, 'Een midweek': 4, 'Een week of langer': 7 };
const STATUSES = ['nieuw', 'in_gesprek', 'bevestigd', 'afgerond', 'geannuleerd'];
// Op welke dag een reset begint (0 = zondag). Zo staat het ook op het formulier:
// een weekend is vrijdag tot zondag, een midweek maandag tot vrijdag. Een week kan elke dag.
const START_DOW = { 'Een weekend': 5, 'Een midweek': 1 };
// Standaard: reserveren kan in de pilotperiode van 2027. Aan te passen in het beheer (Kalender).
const DEFAULT_SETTINGS = { vanaf: '2027-03-01', tot: '2027-12-31' };
const SETTINGS_PATH = 'crm/settings.json';

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s));
function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function endFor(duur, start) { return isDate(start) ? addDays(start, DAYS[duur] || 2) : ''; }
const overlap = (a1, a2, b1, b2) => a1 < b2 && b1 < a2; // [start, end)
const dow = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();
const startOk = (duur, start) => START_DOW[duur] === undefined || dow(start) === START_DOW[duur];
// Vandaag in Nederland (de server draait in UTC).
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });

async function settings(store) {
  const s = (await store.readJson(SETTINGS_PATH)) || {};
  return {
    vanaf: isDate(s.vanaf) ? s.vanaf : DEFAULT_SETTINGS.vanaf,
    tot: isDate(s.tot) ? s.tot : DEFAULT_SETTINGS.tot,
    ...(s.updatedAt ? { updatedAt: s.updatedAt, door: s.door || '' } : {}),
  };
}

// Alles wat de camper bezet houdt: bevestigde reserveringen en periodes die het beheer blokkeert.
async function busy(store) {
  const [bookings, blocks] = await Promise.all([store.readAll('crm/bookings/'), store.readAll('crm/blocks/')]);
  return [
    ...bookings.filter((b) => b.status === 'bevestigd' && isDate(b.startdatum) && isDate(b.einddatum))
      .map((b) => ({ start: b.startdatum, end: b.einddatum, soort: 'reservering', ref: b.ref })),
    ...blocks.filter((x) => isDate(x.start) && isDate(x.end))
      .map((x) => ({ start: x.start, end: x.end, soort: 'blok', id: x.id })),
  ];
}

// Waarom een startdatum op de website niet kan, of '' als hij kan.
function checkStart(duur, start, set, ranges) {
  if (!isDate(start)) return 'Kies een geldige datum.';
  if (start < today()) return 'Deze datum is al voorbij. Kies een latere datum.';
  if (start < set.vanaf || start > set.tot) return 'Op deze datum kun je nog niet reserveren. Kies een andere datum.';
  if (!startOk(duur, start)) return duur === 'Een weekend' ? 'Een weekend begint op een vrijdag.' : 'Een midweek begint op een maandag.';
  const end = endFor(duur, start);
  if (ranges.some((r) => overlap(start, end, r.start, r.end))) return 'BEZET';
  return '';
}

module.exports = { DAYS, STATUSES, START_DOW, DEFAULT_SETTINGS, SETTINGS_PATH, isDate, addDays, endFor, overlap, startOk, today, settings, busy, checkStart };
