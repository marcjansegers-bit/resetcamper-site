const DAYS = { 'Een weekend': 2, 'Een midweek': 4, 'Een week of langer': 7 };
const STATUSES = ['nieuw', 'in_gesprek', 'bevestigd', 'afgerond', 'geannuleerd'];

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s));
function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function endFor(duur, start) { return isDate(start) ? addDays(start, DAYS[duur] || 2) : ''; }
const overlap = (a1, a2, b1, b2) => a1 < b2 && b1 < a2; // [start, end)

module.exports = { DAYS, STATUSES, isDate, addDays, endFor, overlap };
