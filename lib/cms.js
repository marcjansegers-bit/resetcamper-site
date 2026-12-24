// Websiteteksten: de pagina's in /templates hebben elementen met data-cms="sleutel".
// De standaardtekst staat in het sjabloon; wat de beheerders aanpassen staat in de blob store.
const fs = require('fs');
const path = require('path');
const SCHEMA = require('./cms-schema.json');

const DIR = path.join(__dirname, '..', 'templates');
const PATH = 'cms/content.json';
const PREV = 'cms/content-prev.json';
const BYKEY = Object.fromEntries(SCHEMA.map((f) => [f.key, f]));
const LIMIT = { text: 200, para: 1200, item: 300, items: 30, q: 300, a: 3000 };

// Elk element met data-cms. Lijsten en vragen zitten in een container zonder geneste tag van hetzelfde soort.
// Foto's: <img data-cms-img="sleutel" ...>. Een vervangen foto staat in de blob store en komt via /api/photo.
const RXIMG = /<img\b([^>]*?)\sdata-cms-img="([\w.-]+)"([^>]*)>/g;
const PHOTO_SRC = /^\/api\/photo\?p=cms\/photos\/[a-z0-9-]{8,80}\.jpg$/;
const attr = (a, n) => { const m = a.match(new RegExp('\\s' + n + '="([^"]*)"')); return m ? m[1] : ''; };

const RX = /<(\w+)\b([^>]*?)\sdata-cms="([\w.-]+)"(\s+data-cms-opt)?([^>]*)>([\s\S]*?)<\/\1>/g;

const tpl = {};
function template(name) {
  if (!tpl[name]) tpl[name] = fs.readFileSync(path.join(DIR, name + '.html'), 'utf8');
  return tpl[name];
}

const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENT[m]);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// HTML uit het sjabloon naar bewerkbare tekst: <br> wordt een nieuwe regel, links worden [tekst](adres).
function toText(html) {
  return decode(html
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (m, href, t) => `[${t.replace(/<[^>]+>/g, '')}](${href})`)
    .replace(/<[^>]+>/g, '')).trim();
}
// Bewerkbare tekst naar veilige HTML. Alleen links naar http(s), mailto of een pagina van de site.
function toHtml(text) {
  const parts = [];
  let last = 0;
  const s = String(text);
  s.replace(/\[([^\]\n]{1,200})\]\(((?:https?:\/\/|mailto:|\/)[^\s)]{0,300})\)/g, (m, t, href, at) => {
    parts.push(esc(s.slice(last, at)));
    parts.push(`<a href="${esc(href)}">${esc(t)}</a>`);
    last = at + m.length;
    return m;
  });
  parts.push(esc(s.slice(last)));
  return parts.join('').replace(/\r?\n/g, '<br>');
}

function valueFrom(type, inner) {
  if (type === 'list') return [...inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => toText(m[1]));
  if (type === 'faq') {
    return [...inner.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/g)].map((m) => {
      const q = (m[1].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/) || [])[1] || '';
      const a = [...m[1].matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((p) => toText(p[1])).join('\n\n');
      return { q: toText(q), a };
    });
  }
  return toText(inner);
}

function htmlFor(type, v) {
  if (type === 'list') return v.map((x) => `<li>${toHtml(x)}</li>`).join('');
  if (type === 'faq') {
    return v.map((x) => `<details><summary>${esc(x.q)}</summary>${String(x.a).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${toHtml(p)}</p>`).join('')}</details>`).join('\n');
  }
  if (type === 'text') return esc(v);
  return toHtml(v);
}

// Standaardteksten zoals ze nu in de sjablonen staan.
let DEFAULTS;
function defaults() {
  if (DEFAULTS) return DEFAULTS;
  const out = {};
  const pages = [...new Set(SCHEMA.flatMap((f) => f.pages))];
  for (const p of pages) {
    for (const m of template(p).matchAll(RX)) {
      const f = BYKEY[m[3]];
      if (f && !(f.key in out)) out[f.key] = valueFrom(f.type, m[6]);
    }
    for (const m of template(p).matchAll(RXIMG)) {
      const f = BYKEY[m[2]]; const a = m[1] + m[3];
      if (f && !(f.key in out)) out[f.key] = { src: attr(a, 'src'), w: Number(attr(a, 'width')), h: Number(attr(a, 'height')), alt: decode(attr(a, 'alt')) };
    }
  }
  return (DEFAULTS = out);
}

const isSet = (v) => v !== undefined && v !== null;

// Pagina opbouwen met de opgeslagen teksten; wat niet is aangepast blijft zoals in het sjabloon.
function render(name, values) {
  const vals = values || {};
  return template(name).replace(RXIMG, (all, a1, key, a2) => {
    const v = vals[key];
    let a = a1 + a2;
    if (v && typeof v === 'object' && v.src) {
      const set = (n, val) => { a = new RegExp('\\s' + n + '="[^"]*"').test(a) ? a.replace(new RegExp('\\s' + n + '="[^"]*"'), ` ${n}="${esc(val)}"`) : `${a} ${n}="${esc(val)}"`; };
      if (v.src !== (defaults()[key] || {}).src) a = a.replace(/\sstyle="[^"]*"/, ''); // eigen foto: geen uitsnede van de oude foto
      set('src', v.src); set('alt', v.alt); set('width', v.w); set('height', v.h);
    }
    if (!attr(a, 'src')) return ''; // optionele foto zonder foto: niets tonen
    return `<img${a}>`;
  }).replace(RX, (all, tag, a1, key, opt, a2, inner) => {
    const f = BYKEY[key];
    const v = vals[key];
    const open = `<${tag}${a1}${a2}>`;
    if (!f || !isSet(v)) {
      if (opt && !inner.trim()) return '';
      return `${open}${inner}</${tag}>`;
    }
    if (opt && (v === '' || (Array.isArray(v) && !v.length))) return '';
    return `${open}${htmlFor(f.type, v)}</${tag}>`;
  });
}

const clip = (v, n) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, n);

// Controleert wat de beheerders opsturen. null betekent: terug naar de standaardtekst.
function clean(input) {
  const out = {};
  const errors = [];
  for (const [key, raw] of Object.entries(input || {})) {
    const f = BYKEY[key];
    if (!f) continue;
    if (raw === null) continue;
    if (f.type === 'photo') {
      const d = defaults()[key] || {};
      const src = String((raw && raw.src) || '');
      if (!src && f.opt) continue; // optionele foto leeg: terug naar geen foto
      if (src !== d.src && !PHOTO_SRC.test(src)) { errors.push(`${f.label}: deze foto is niet goed geüpload. Kies hem opnieuw.`); continue; }
      const alt = clip(raw && raw.alt, 200).replace(/\n+/g, ' ');
      if (!alt) { errors.push(`${f.label}: beschrijf kort wat er op de foto staat.`); continue; }
      const w = Math.round(Number(raw.w)), h = Math.round(Number(raw.h));
      if (!(w > 0 && w <= 8000 && h > 0 && h <= 8000)) { errors.push(`${f.label}: onbekende afmetingen, kies de foto opnieuw.`); continue; }
      out[key] = { src, w, h, alt };
      continue;
    }
    if (f.type === 'list') {
      const items = (Array.isArray(raw) ? raw : []).map((x) => clip(x, LIMIT.item)).filter(Boolean).slice(0, LIMIT.items);
      if (!items.length && !f.opt) { errors.push(`${f.label}: vul minstens één regel in.`); continue; }
      out[key] = items;
    } else if (f.type === 'faq') {
      const items = (Array.isArray(raw) ? raw : []).map((x) => ({ q: clip(x && x.q, LIMIT.q), a: clip(x && x.a, LIMIT.a) })).filter((x) => x.q && x.a).slice(0, LIMIT.items);
      if (!items.length) { errors.push(`${f.label}: houd minstens één vraag met antwoord over.`); continue; }
      out[key] = items;
    } else {
      const s = clip(raw, f.type === 'text' ? LIMIT.text : LIMIT.para);
      const v = f.type === 'text' ? s.replace(/\n+/g, ' ') : s;
      if (!v && !f.opt) { errors.push(`${f.label}: mag niet leeg zijn.`); continue; }
      out[key] = v;
    }
  }
  return { values: out, errors };
}

async function load(store) {
  const d = await store.readJson(PATH);
  return d && typeof d === 'object' ? d : { values: {}, updatedAt: '', door: '' };
}

async function save(store, values, who) {
  const prev = await load(store);
  if (prev.updatedAt) await store.writeJson(PREV, prev);
  const doc = { values, updatedAt: new Date().toISOString(), door: who };
  await store.writeJson(PATH, doc);
  return doc;
}

module.exports = { SCHEMA, defaults, render, clean, load, save, toText, toHtml };
