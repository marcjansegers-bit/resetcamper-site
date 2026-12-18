const crypto = require('crypto');

const COOKIE = 'rc_admin';
const TTL_MS = 12 * 60 * 60 * 1000;

// Twee beheerders, elk met een eigen wachtwoord (ingesteld als omgevingsvariabele in Vercel).
const USERS = [
  { id: 'marcjan', naam: 'Marc-Jan Segers', env: 'ADMIN_PW_MARCJAN' },
  { id: 'thirze', naam: 'Thirze Eskes', env: 'ADMIN_PW_THIRZE' },
];
const userById = (id) => USERS.find((u) => u.id === id);
const pwOf = (u) => (u && process.env[u.env]) || '';
const configured = (u) => !!u && pwOf(u).length >= 10;
const publicUsers = () => USERS.map((u) => ({ id: u.id, naam: u.naam, actief: configured(u) }));

function secretKey(u) {
  const tok = process.env.BLOB_READ_WRITE_TOKEN || '';
  return crypto.createHash('sha256').update('rc-admin|' + u.id + '|' + pwOf(u) + '|' + tok).digest();
}
const sign = (u, payload) => crypto.createHmac('sha256', secretKey(u)).update(payload).digest('hex');

function safeEqual(a, b) {
  const A = crypto.createHash('sha256').update(String(a)).digest();
  const B = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(A, B);
}

function checkPassword(u, pw) { return configured(u) && safeEqual(pw || '', pwOf(u)); }

function makeCookie(u) {
  const payload = `${u.id}.${Date.now() + TTL_MS}`;
  return `${COOKIE}=${payload}.${sign(u, payload)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${TTL_MS / 1000}`;
}
const clearCookie = () => `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;

// Geeft de ingelogde gebruiker terug of null.
function currentUser(req) {
  const raw = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(COOKIE + '='));
  if (!raw) return null;
  const [id, exp, mac] = raw.slice(COOKIE.length + 1).split('.');
  const u = userById(id);
  if (!u || !configured(u) || !/^\d+$/.test(exp || '') || !mac) return null;
  if (Number(exp) < Date.now()) return null;
  return safeEqual(mac, sign(u, `${id}.${exp}`)) ? u : null;
}

const ip = (req) => String((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket?.remoteAddress || 'x').trim();

module.exports = { USERS, userById, publicUsers, configured, checkPassword, makeCookie, clearCookie, currentUser, ip };
