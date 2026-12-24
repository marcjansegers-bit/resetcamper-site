// Opslag in een PRIVÉ Vercel Blob store (alleen de server kan lezen en schrijven).
const { put, get, list, del } = require('@vercel/blob');
const crypto = require('crypto');

const OPT = { access: 'private' };

async function readJson(pathname) {
  const r = await get(pathname, { ...OPT, useCache: false });
  if (!r || !r.stream) return null;
  const chunks = [];
  for await (const c of r.stream) chunks.push(Buffer.from(c));
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

async function writeJson(pathname, data) {
  await put(pathname, JSON.stringify(data), {
    ...OPT, allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json',
  });
}

// Bestanden (foto's) in dezelfde privé store.
async function writeFile(pathname, buffer, contentType) {
  await put(pathname, buffer, { ...OPT, allowOverwrite: false, addRandomSuffix: false, contentType });
}
async function readFile(pathname) {
  const r = await get(pathname, { ...OPT });
  return r && r.stream ? r : null;
}

async function listAll(prefix) {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    out.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

async function readAll(prefix) {
  const blobs = await listAll(prefix);
  const rows = await Promise.all(blobs.map((b) => readJson(b.pathname)));
  return rows.filter(Boolean);
}

const customerId = (email) =>
  crypto.createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex').slice(0, 16);

const P = {
  customer: (id) => `crm/customers/${id}.json`,
  booking: (ref) => `crm/bookings/${ref}.json`,
};

async function remove(pathname) { await del(pathname); }

// Eenvoudige beperking van het aantal pogingen per IP (blob-teller per uur / 15 min).
async function hit(kind, ip, windowMs, max) {
  const key = crypto.createHash('sha256').update(kind + '|' + ip).digest('hex').slice(0, 24);
  const path = `crm/limits/${kind}-${key}.json`;
  const now = Date.now();
  let d = (await readJson(path)) || { t: [] };
  d.t = d.t.filter((x) => now - x < windowMs);
  const blocked = d.t.length >= max;
  if (!blocked) { d.t.push(now); await writeJson(path, d); }
  return blocked;
}
async function failCount(kind, ip, windowMs) {
  const key = crypto.createHash('sha256').update(kind + '|' + ip).digest('hex').slice(0, 24);
  const d = (await readJson(`crm/limits/${kind}-${key}.json`)) || { t: [] };
  const now = Date.now();
  return d.t.filter((x) => now - x < windowMs).length;
}

module.exports = { readJson, writeJson, writeFile, readFile, readAll, listAll, remove, customerId, P, hit, failCount };
