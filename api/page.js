// Bouwt een pagina uit het sjabloon met de teksten uit het beheer.
// Lukt het ophalen van de teksten niet, dan toont de pagina de standaardtekst.
const store = require('../lib/store');
const cms = require('../lib/cms');

const PAGES = new Set(['index', 'hoe-het-werkt', 'camper', 'pilot', 'over-ons', 'vragen', 'boeken', 'privacy']);

module.exports = async (req, res) => {
  const name = String(req.query.p || 'index');
  if (!PAGES.has(name)) { res.status(404).send('Niet gevonden'); return; }
  let values = {};
  try { values = (await cms.load(store)).values || {}; } catch (e) { values = {}; }
  const html = cms.render(name, values);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
  res.status(200).send(html);
};
