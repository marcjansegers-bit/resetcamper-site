// Mail via Gmail SMTP (app-wachtwoord). Zonder SMTP_USER en SMTP_PASS wordt niets verstuurd.
const nodemailer = require('nodemailer');

function configured() { return !!(process.env.SMTP_USER && process.env.SMTP_PASS); }
function transport() {
  return nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
}
const FROM = () => `De Resetcamper <${process.env.SMTP_USER}>`;
const OWNER = () => process.env.NOTIFY_TO || process.env.SMTP_USER;

const clean = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').slice(0, 300);

// 2027-03-05 wordt "vrijdag 5 maart 2027".
function nlDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
const period = (b) => (b.startdatum ? `${nlDate(b.startdatum)} tot en met ${nlDate(b.einddatum)}` : '');

function summary(b) {
  return [
    `Referentie: ${b.ref}`,
    `Duur: ${b.duur}`,
    `Gezelschap: ${b.wie} (${b.aantal} ${Number(b.aantal) === 1 ? 'persoon' : 'personen'})`,
    `Wanneer: ${period(b) || b.periode || 'nog niet bekend'}${b.flexibel ? ' (flexibel)' : ''}`,
    b.extras && b.extras.length ? `Extra: ${b.extras.join(', ')}` : '',
  ].filter(Boolean).join('\n');
}

async function sendConfirmation(b, c) {
  if (!configured()) return { sent: false, reason: 'mail niet ingesteld' };
  const text = `Hoi ${clean(c.naam)},

Bedankt voor je aanvraag bij De Resetcamper. We hebben hem ontvangen en nemen persoonlijk contact met je op.

${summary(b)}

Dit is nog geen definitieve boeking en je betaalt nu niets. De pilot start in maart 2027.

Heb je een vraag? Reageer gewoon op deze mail.

Rust, ontmoeting en een nieuwe koers,
De Resetcamper`;
  await transport().sendMail({ from: FROM(), to: c.email, replyTo: process.env.SMTP_USER, subject: `Je aanvraag bij De Resetcamper (${b.ref})`, text });
  return { sent: true };
}

async function sendOwnerNotice(b, c) {
  if (!configured()) return { sent: false, reason: 'mail niet ingesteld' };
  const text = `Nieuwe aanvraag in het klantensysteem.

Naam: ${clean(c.naam)}
E-mail: ${clean(c.email)}
Telefoon: ${clean(c.tel) || '-'}

${summary(b)}

Bericht: ${String(b.bericht || '-').slice(0, 1000)}

Bekijk en beheer: https://beheer-resetcamper.vercel.app`;
  await transport().sendMail({ from: FROM(), to: OWNER(), replyTo: c.email, subject: `Nieuwe aanvraag ${b.ref}: ${clean(c.naam)}`, text });
  return { sent: true };
}

// Pas na bevestiging in het beheer: de reservering staat vast in de kalender.
// Bewust zonder prijs, ophaalplaats of voorwaarden: die spreken de beheerders persoonlijk af.
async function sendReserved(b, c) {
  if (!configured()) return { sent: false, reason: 'mail niet ingesteld' };
  const text = `Hoi ${clean(c.naam)},

Goed nieuws: je reservering bij De Resetcamper is bevestigd. De camper staat voor je klaar van ${period(b)}.

Referentie: ${b.ref}
Duur: ${b.duur}
Gezelschap: ${b.wie} (${b.aantal} ${Number(b.aantal) === 1 ? 'persoon' : 'personen'})

We nemen persoonlijk contact met je op over de praktische afspraken.

Heb je een vraag, of kun je toch niet? Reageer gewoon op deze mail.

Rust, ontmoeting en een nieuwe koers,
De Resetcamper`;
  await transport().sendMail({ from: FROM(), to: c.email, replyTo: process.env.SMTP_USER, subject: `Je reservering is bevestigd (${b.ref})`, text });
  return { sent: true };
}

module.exports = { configured, sendConfirmation, sendOwnerNotice, sendReserved, nlDate };
