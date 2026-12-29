import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import nodemailer from 'nodemailer';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));

const adminApp = getApps().length
  ? getApps()[0]
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);
const adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://*.firebaseapp.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https://*.mzstatic.com https://books.google.com https://*.googleusercontent.com https://covers.openlibrary.org https://*.googleapis.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  'upgrade-insecure-requests',
].join('; ');

// Security headers and HTTPS enforcement
app.use((req, res, next) => {
  if (process.env.K_SERVICE && req.headers['x-forwarded-proto'] === 'http') {
    return res.redirect(301, `${DEFAULT_PUBLIC_APP_URL}${req.originalUrl}`);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Content-Security-Policy', CSP_HEADER);
  if (req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.K_SERVICE) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  } else if (req.path === '/sw.js') {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (req.path === '/manifest.webmanifest') {
    res.type('application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
  }
  return next();
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_DOC_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const DEFAULT_PUBLIC_APP_URL = 'https://livrosemfiltro.cloud.run';

function getAppBaseUrl() {
  if (process.env.APP_BASE_URL) {
    return process.env.APP_BASE_URL.replace(/\/+$/, '');
  }
  if (process.env.K_SERVICE) {
    return DEFAULT_PUBLIC_APP_URL;
  }
  const port = Number(process.env.PORT || 8080);
  return `http://localhost:${port}`;
}

function getTodayIsoSaoPaulo() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function readStringField(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeTimingEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Lightweight per-IP/user in-memory sliding-window rate limiter
function createRateLimiter({ windowMs, max, keyFn, message }) {
  const buckets = new Map();
  let lastPrune = Date.now();

  return (req, res, next) => {
    const now = Date.now();
    if (now - lastPrune > windowMs * 2) {
      for (const [k, entry] of buckets.entries()) {
        if (now - entry.start > windowMs) buckets.delete(k);
      }
      lastPrune = now;
    }

    const key = keyFn ? keyFn(req) : req.ip || 'unknown';
    const existing = buckets.get(key);
    if (!existing || now - existing.start > windowMs) {
      buckets.set(key, { start: now, count: 1 });
      return next();
    }

    existing.count += 1;
    if (existing.count > max) {
      return res.status(429).json({
        error: message || 'Muitas tentativas em sequência. Aguarde um instante e tente novamente.',
      });
    }
    return next();
  };
}

const booksSearchLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 45,
  message: 'Muitas buscas de livros em sequência. Aguarde alguns segundos.',
});

const joinClubLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 15,
  keyFn: (req) => req.user?.uid || req.ip || 'unknown',
  message: 'Muitas tentativas de código de convite. Aguarde alguns minutos.',
});

const sendReminderLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 10,
  keyFn: (req) => `${req.user?.uid || req.ip}:${req.params.clubId}`,
  message: 'Muitos disparos de lembretes em sequência. Aguarde alguns minutos.',
});

function formatNameListPt(names) {
  const clean = [...new Set(names.map((n) => (n || '').trim()).filter(Boolean))];
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} e ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} e ${clean[clean.length - 1]}`;
}

function buildContributorsSummary(entries) {
  const finalNames = entries
    .filter((e) => e.hasFinalSubmission && Number(e.rating) > 0)
    .map((e) => e.memberName);

  if (finalNames.length === 0) {
    return 'Ninguém opinou ainda — dá pra abrir os trabalhos!';
  }
  const list = formatNameListPt(finalNames);
  const verb = finalNames.length === 1 ? 'já deixou' : 'já deixaram';
  return `${list} ${verb} nota e opinião por lá.`;
}

function formatDateBr(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function buildReminderContent({ club, cycle, recipientName, contributorsSummary, appUrl }) {
  const firstName = (recipientName || 'Oi').trim().split(' ')[0];
  const meetingDateBr = formatDateBr(cycle.meetingDate);
  const bookLabel = `"${cycle.bookTitle}" (${cycle.bookAuthor})`;

  const subject = `[${club.name}] Nosso encontro de ${cycle.bookTitle} tá chegando`;
  const intro = `Oi, ${firstName}! Nosso encontro pra falar de ${bookLabel} tá previsto pro dia ${meetingDateBr} e ainda falta a sua opinião por lá.`;
  const encouragement =
    'Passa rapidinho pra dar sua nota, contar o que achou e guardar um trecho que chamou atenção — assim você já libera o que o resto do grupo escreveu.';
  const text = [
    intro,
    '',
    contributorsSummary,
    '',
    encouragement,
    '',
    `Entrar no clube: ${appUrl}`,
  ].join('\n');

  const html = buildEmailHtml({
    clubName: club.name,
    eyebrow: 'LEMBRETE DO ENCONTRO',
    title: `Falta pouco pra conversar sobre ${cycle.bookTitle}`,
    greeting: `Oi, ${firstName}!`,
    body: intro,
    contributorsSummary,
    encouragement,
    meetingLine: `Encontro previsto: ${meetingDateBr}`,
    ctaLabel: 'Deixar minha opinião',
    appUrl,
  });
  return { subject, text, html };
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEmailHtml({
  clubName,
  eyebrow,
  title,
  greeting,
  body,
  contributorsSummary,
  encouragement,
  meetingLine,
  ctaLabel,
  appUrl,
}) {
  return `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#F8F5EE;font-family:Georgia,'Times New Roman',serif;color:#1E1B18;">
  <div style="max-width:560px;margin:0 auto;background:#FDFBF7;border:1px solid #E3DDD1;border-radius:10px;padding:32px;">
    <div style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:0.14em;color:#8C3B2B;font-weight:700;margin-bottom:8px;">
      ${escapeHtml(clubName.toUpperCase())} • ${escapeHtml(eyebrow)}
    </div>
    <h1 style="margin:0 0 18px;font-size:24px;line-height:1.25;color:#1E1B18;font-weight:600;">
      ${escapeHtml(title)}
    </h1>
    <p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;margin:0 0 12px;color:#2E2925;">
      ${escapeHtml(greeting)}
    </p>
    <p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;margin:0 0 16px;color:#2E2925;">
      ${escapeHtml(body)}
    </p>
    <div style="background:#EFEAE0;border-left:3px solid #8C3B2B;padding:14px 16px;margin:18px 0;border-radius:4px;font-family:Arial,sans-serif;font-size:14px;line-height:1.55;color:#1E1B18;">
      <strong>Quem já participou:</strong><br/>
      ${escapeHtml(contributorsSummary)}
    </div>
    <p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;margin:0 0 20px;color:#2E2925;">
      ${escapeHtml(encouragement)}
    </p>
    <p style="font-family:Arial,sans-serif;font-size:13px;color:#5C554D;margin:0 0 24px;">
      ${escapeHtml(meetingLine)}
    </p>
    <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#8C3B2B;color:#FDFBF7;text-decoration:none;font-family:Arial,sans-serif;font-size:14px;font-weight:600;padding:12px 22px;border-radius:6px;">
      ${escapeHtml(ctaLabel)}
    </a>
    <hr style="border:none;border-top:1px solid #E3DDD1;margin:28px 0 14px;"/>
    <p style="font-family:Arial,sans-serif;font-size:12px;color:#7A7267;margin:0;">
      Você recebeu este aviso porque faz parte de ${escapeHtml(clubName)} no Livro Sem Filtro.
    </p>
  </div>
</body>
</html>`;
}

function getEmailProviderMode() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return 'smtp';
  }
  if (process.env.BREVO_API_KEY && process.env.EMAIL_FROM_EMAIL) {
    return 'brevo';
  }
  return 'preview';
}

async function deliverEmail({ to, toName, subject, text, html }) {
  const mode = getEmailProviderMode();
  if (mode === 'smtp') {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    const from = process.env.EMAIL_FROM || `Livro Sem Filtro <${process.env.SMTP_USER}>`;
    await transporter.sendMail({ from, to, subject, text, html });
    return { mode: 'smtp', status: 'sent' };
  }

  if (mode === 'brevo') {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: process.env.EMAIL_FROM_NAME || 'Livro Sem Filtro',
          email: process.env.EMAIL_FROM_EMAIL,
        },
        to: [{ email: to, name: toName || to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });
    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Brevo ${response.status}: ${errText}`);
    }
    return { mode: 'brevo', status: 'sent' };
  }

  return { mode: 'preview', status: 'preview' };
}

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autenticação necessária.' });
  }
  const idToken = authHeader.slice(7).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.user = decoded;
    return next();
  } catch (err) {
    console.error('verifyIdToken failed:', err?.message || err);
    return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

async function computeReminderPlan(clubId, cycleId) {
  if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(cycleId)) {
    throw Object.assign(new Error('Identificador inválido.'), { status: 400 });
  }

  const [clubSnap, cycleSnap, membersSnap, contactsSnap, entriesSnap, logsSnap] = await Promise.all([
    adminDb.collection('clubs').doc(clubId).get(),
    adminDb.collection('cycles').doc(cycleId).get(),
    adminDb.collection('clubMembers').where('clubId', '==', clubId).get(),
    adminDb.collection('clubMemberContacts').where('clubId', '==', clubId).get(),
    adminDb.collection('entries').where('cycleId', '==', cycleId).get(),
    adminDb.collection('reminderLogs').where('cycleId', '==', cycleId).get(),
  ]);

  if (!clubSnap.exists) throw Object.assign(new Error('Clube não encontrado.'), { status: 404 });
  if (!cycleSnap.exists) throw Object.assign(new Error('Ciclo não encontrado.'), { status: 404 });

  const club = { id: clubSnap.id, ...clubSnap.data() };
  const cycle = { id: cycleSnap.id, ...cycleSnap.data() };
  if (cycle.clubId !== clubId) {
    throw Object.assign(new Error('Ciclo não pertence a este clube.'), { status: 400 });
  }

  const contactById = new Map();
  for (const d of contactsSnap.docs) {
    contactById.set(d.id, d.data());
  }
  const members = membersSnap.docs.map((d) => {
    const contact = contactById.get(d.id) || {};
    return {
      id: d.id,
      ...d.data(),
      email: contact.email || d.data().email || '',
    };
  });
  const entries = entriesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const logs = logsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const entryByUserId = new Map();
  for (const e of entries) {
    if (e.userId) entryByUserId.set(e.userId, e);
  }

  // Only actual sent deliveries mark a recipient as already notified;
  // preview logs never block a future real delivery once SMTP/Brevo is configured.
  const sentSet = new Set(
    logs
      .filter((l) => l.status === 'sent' && l.type === 'deadline')
      .map((l) => String(l.recipientEmail || '').trim().toLowerCase())
      .filter(Boolean)
  );

  const deadlinePending = [];

  for (const m of members) {
    if (m.remindersEnabled === false) continue;
    const entry = m.userId ? entryByUserId.get(m.userId) : null;
    const hasFinal = Boolean(entry && entry.hasFinalSubmission && Number(entry.rating) > 0);
    const emailLower = String(m.email || '').trim().toLowerCase();

    if (!hasFinal) {
      deadlinePending.push({
        memberId: m.id,
        name: m.name,
        email: m.email || '',
        status: m.status,
        hasValidEmail: EMAIL_REGEX.test(emailLower),
        alreadyNotified: emailLower ? sentSet.has(emailLower) : false,
      });
    }
  }

  return {
    club,
    cycle,
    members,
    entries,
    logs: logs.sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || ''))),
    deadlineSummary: buildContributorsSummary(entries),
    deadlinePending,
    providerMode: getEmailProviderMode(),
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, database: firebaseConfig.firestoreDatabaseId });
});

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeBookKey(title, author) {
  return `${title}::${author}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9:]+/g, ' ')
    .trim();
}

function isLatinScript(text) {
  if (!text) return false;
  return /^[A-Za-zÀ-ÖØ-öø-ÿ0-9\s.,'’\-()&]+$/.test(text);
}

app.get('/api/books/search', requireAuth, booksSearchLimiter, async (req, res) => {
  const q = readStringField(typeof req.query.q === 'string' ? req.query.q : '', 120);
  if (q.length < 2) {
    return res.json({ books: [] });
  }

  // 1. Primary: Apple Books Brazil (Brazilian Portuguese titles, authors, and synopses)
  try {
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=br&media=ebook&lang=pt_br&limit=16`;
    const itRes = await fetch(itunesUrl, { signal: AbortSignal.timeout(7000) });
    if (itRes.ok) {
      const itData = await itRes.json();
      const results = Array.isArray(itData.results) ? itData.results : [];
      if (results.length > 0) {
        const seen = new Set();
        const books = [];
        for (const item of results) {
          const title = String(item.trackName || '').trim().slice(0, 160);
          const author = String(item.artistName || '').trim().slice(0, 120);
          if (!title || !author) continue;
          const dedupeKey = normalizeBookKey(title, author);
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          const rawArt = String(item.artworkUrl100 || item.artworkUrl60 || '');
          const coverUrl = rawArt
            .replace(/^http:\/\//i, 'https://')
            .replace(/100x100bb|60x60bb/g, '600x600bb')
            .slice(0, 600);
          books.push({
            source: 'apple_books',
            externalId: String(item.trackId || dedupeKey),
            title,
            author,
            coverUrl,
            synopsis: decodeHtmlEntities(item.description || '').slice(0, 1200),
            publishedYear: item.releaseDate ? String(item.releaseDate).slice(0, 4) : '',
          });
          if (books.length >= 8) break;
        }
        if (books.length > 0) {
          return res.json({ books });
        }
      }
    }
  } catch (err) {
    console.warn('Apple Books BR lookup fallback:', err?.message || err);
  }

  // 2. Secondary: Google Books filtered to Brazilian Portuguese
  try {
    const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&langRestrict=pt&country=BR&maxResults=8&printType=books`;
    const gbRes = await fetch(gbUrl, { signal: AbortSignal.timeout(7000) });
    if (gbRes.ok) {
      const gbData = await gbRes.json();
      const items = Array.isArray(gbData.items) ? gbData.items : [];
      if (items.length > 0) {
        const books = items.map((item) => {
          const info = item.volumeInfo || {};
          const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || '';
          const coverUrl = rawThumb.replace(/^http:\/\//i, 'https://').slice(0, 600);
          return {
            source: 'google_books',
            externalId: item.id,
            title: String(info.title || 'Sem título').slice(0, 160),
            author: (Array.isArray(info.authors) ? info.authors.join(', ') : 'Autor desconhecido').slice(0, 120),
            coverUrl,
            synopsis: decodeHtmlEntities(info.description || '').slice(0, 1200),
            pages: typeof info.pageCount === 'number' ? info.pageCount : undefined,
            publishedYear: info.publishedDate ? String(info.publishedDate).slice(0, 4) : '',
          };
        });
        return res.json({ books });
      }
    }
  } catch (err) {
    console.warn('Google Books PT lookup fallback:', err?.message || err);
  }

  // 3. Tertiary: Open Library restricted to Portuguese editions and Latin-script authors
  try {
    const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&language=por&limit=10`;
    const olRes = await fetch(olUrl, { signal: AbortSignal.timeout(7000) });
    if (olRes.ok) {
      const olData = await olRes.json();
      const docs = Array.isArray(olData.docs) ? olData.docs : [];
      const books = docs
        .map((doc) => {
          const authors = Array.isArray(doc.author_name) ? doc.author_name : [];
          const latinAuthors = authors.filter((a) => isLatinScript(a));
          const author = ((latinAuthors.length > 0 ? latinAuthors : authors).join(', ') || 'Autor desconhecido').slice(0, 120);
          return {
            source: 'open_library',
            externalId: doc.key || doc.title,
            title: String(doc.title || 'Sem título').slice(0, 160),
            author,
            coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : '',
            synopsis: '',
            pages: typeof doc.number_of_pages_median === 'number' ? doc.number_of_pages_median : undefined,
            publishedYear: doc.first_publish_year ? String(doc.first_publish_year) : '',
          };
        })
        .slice(0, 8);
      return res.json({ books });
    }
  } catch (err) {
    console.warn('Open Library lookup failed:', err?.message || err);
  }

  return res.json({ books: [] });
});

app.get('/api/books/pages', requireAuth, booksSearchLimiter, async (req, res) => {
  const rawTitle = readStringField(typeof req.query.title === 'string' ? req.query.title : '', 160);
  const rawAuthor = readStringField(typeof req.query.author === 'string' ? req.query.author : '', 120);
  if (!rawTitle) {
    return res.json({ pages: null });
  }

  const cleanTitle = rawTitle.replace(/\s*[:(\[][^)\]]*[\])]?\s*$/g, '').trim() || rawTitle;
  const authorParts = rawAuthor.split(/\s+/).filter(Boolean);
  const authorLastName = authorParts[authorParts.length - 1] || '';

  const candidateUrls = [
    `https://openlibrary.org/search.json?title=${encodeURIComponent(rawTitle)}&author=${encodeURIComponent(rawAuthor)}&fields=number_of_pages_median&limit=6`,
    `https://openlibrary.org/search.json?q=${encodeURIComponent(`${cleanTitle} ${authorLastName}`.trim())}&fields=number_of_pages_median&limit=6`,
    `https://openlibrary.org/search.json?title=${encodeURIComponent(cleanTitle)}&fields=number_of_pages_median&limit=6`,
  ];

  // Query candidates concurrently with tight timeout so lookup never stalls UI
  const lookups = candidateUrls.map(async (url) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) return null;
      const data = await r.json();
      const docs = Array.isArray(data.docs) ? data.docs : [];
      const found = docs.find(
        (d) => typeof d.number_of_pages_median === 'number' && d.number_of_pages_median > 0
      );
      return found ? Math.round(found.number_of_pages_median) : null;
    } catch {
      return null;
    }
  });

  const results = await Promise.all(lookups);
  const pages = results.find((p) => typeof p === 'number' && p > 0) || null;
  return res.json({ pages });
});

app.post('/api/clubs/join', requireAuth, joinClubLimiter, async (req, res) => {
  try {
    const rawCode = readStringField(req.body?.inviteCode, 24).toUpperCase();
    const displayName =
      readStringField(req.body?.displayName, 80) ||
      readStringField(req.user.name, 80) ||
      readStringField(req.user.email?.split('@')[0], 80) ||
      'Membro';
    const reminderEmail = (
      readStringField(req.body?.reminderEmail, 160) || readStringField(req.user.email, 160)
    ).toLowerCase();

    if (!rawCode || rawCode.length < 4 || !/^[A-Z0-9-]+$/.test(rawCode)) {
      return res.status(400).json({ error: 'Informe um código de convite válido.' });
    }
    if (!EMAIL_REGEX.test(reminderEmail)) {
      return res.status(400).json({ error: 'Informe um e-mail válido para receber lembretes.' });
    }

    const clubsSnap = await adminDb
      .collection('clubs')
      .where('inviteCode', '==', rawCode)
      .limit(1)
      .get();

    if (clubsSnap.empty) {
      return res.status(404).json({ error: 'Nenhum clube encontrado com este código de convite.' });
    }

    const clubDoc = clubsSnap.docs[0];
    const clubId = clubDoc.id;
    const uid = req.user.uid;
    const now = new Date().toISOString();

    // Preserve user's existing remindersEnabled preference if profile already exists
    const userRef = adminDb.collection('users').doc(uid);
    const existingUserSnap = await userRef.get();
    const existingRemindersEnabled = existingUserSnap.exists
      ? existingUserSnap.data()?.remindersEnabled !== false
      : true;

    await userRef.set(
      {
        uid,
        displayName,
        email: (req.user.email || reminderEmail).toLowerCase(),
        reminderEmail,
        photoURL: req.user.picture || '',
        remindersEnabled: existingRemindersEnabled,
        ...(existingUserSnap.exists ? {} : { createdAt: now }),
        updatedAt: now,
      },
      { merge: true }
    );

    const membershipId = `${clubId}_${uid}`;
    const memberRef = adminDb.collection('clubMembers').doc(membershipId);
    const contactRef = adminDb.collection('clubMemberContacts').doc(membershipId);

    const [invitedSnap, invitedContactsSnap] = await Promise.all([
      adminDb
        .collection('clubMembers')
        .where('clubId', '==', clubId)
        .where('status', '==', 'invited')
        .get(),
      adminDb.collection('clubMemberContacts').where('clubId', '==', clubId).get(),
    ]);

    const invitedContactMap = new Map();
    for (const d of invitedContactsSnap.docs) {
      invitedContactMap.set(d.id, d.data());
    }

    const verifiedAuthEmail = String(req.user.email || '').trim().toLowerCase();
    const matchedInvitedDocs = verifiedAuthEmail
      ? invitedSnap.docs.filter((d) => {
          const contact = invitedContactMap.get(d.id);
          const invitedEmail = String(contact?.email || d.data().email || '').trim().toLowerCase();
          return invitedEmail === verifiedAuthEmail;
        })
      : [];

    const result = await adminDb.runTransaction(async (tx) => {
      const [freshClubSnap, existingMemberSnap] = await Promise.all([
        tx.get(clubDoc.ref),
        tx.get(memberRef),
      ]);
      if (!freshClubSnap.exists) {
        throw Object.assign(new Error('Clube não encontrado.'), { status: 404 });
      }
      const freshClub = freshClubSnap.data();
      const memberIds = Array.isArray(freshClub.memberIds) ? [...freshClub.memberIds] : [];
      let rotationOrder = Array.isArray(freshClub.rotationOrder) ? [...freshClub.rotationOrder] : [];

      if (existingMemberSnap.exists) {
        tx.update(memberRef, {
          name: displayName,
          status: 'active',
          updatedAt: now,
        });
        tx.set(
          contactRef,
          {
            id: membershipId,
            clubId,
            userId: uid,
            email: reminderEmail,
            updatedAt: now,
          },
          { merge: true }
        );
        if (!memberIds.includes(uid)) memberIds.push(uid);
        tx.update(clubDoc.ref, {
          memberIds,
          updatedAt: now,
        });
        return { clubName: freshClub.name, alreadyMember: true };
      }

      const matchedIds = new Set(matchedInvitedDocs.map((d) => d.id));
      const firstMatched = matchedInvitedDocs[0];

      if (firstMatched) {
        const invData = firstMatched.data();
        let replaced = false;
        rotationOrder = rotationOrder.reduce((acc, key) => {
          if (matchedIds.has(key)) {
            if (!replaced && !acc.includes(uid)) {
              acc.push(uid);
              replaced = true;
            }
          } else {
            acc.push(key);
          }
          return acc;
        }, []);
        if (!rotationOrder.includes(uid)) {
          rotationOrder.push(uid);
        }

        tx.set(memberRef, {
          id: membershipId,
          clubId,
          userId: uid,
          name: displayName || invData.name,
          role: 'member',
          status: 'active',
          remindersEnabled: existingRemindersEnabled,
          joinedAt: now,
          updatedAt: now,
        });
        tx.set(contactRef, {
          id: membershipId,
          clubId,
          userId: uid,
          email: reminderEmail,
          updatedAt: now,
        });
        for (const invDoc of matchedInvitedDocs) {
          tx.delete(invDoc.ref);
          tx.delete(adminDb.collection('clubMemberContacts').doc(invDoc.id));
        }
      } else {
        if (!rotationOrder.includes(uid)) {
          rotationOrder.push(uid);
        }
        tx.set(memberRef, {
          id: membershipId,
          clubId,
          userId: uid,
          name: displayName,
          role: 'member',
          status: 'active',
          remindersEnabled: existingRemindersEnabled,
          joinedAt: now,
          updatedAt: now,
        });
        tx.set(contactRef, {
          id: membershipId,
          clubId,
          userId: uid,
          email: reminderEmail,
          updatedAt: now,
        });
      }

      if (!memberIds.includes(uid)) memberIds.push(uid);
      tx.update(clubDoc.ref, {
        memberIds,
        rotationOrder,
        updatedAt: now,
      });

      return { clubName: freshClub.name, alreadyMember: false };
    });

    return res.json({ clubId, clubName: result.clubName, alreadyMember: result.alreadyMember });
  } catch (err) {
    console.error('POST /api/clubs/join error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Não foi possível entrar no clube agora.' });
  }
});

const MONTHS_PT_SERVER = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function formatMonthLabelServer(monthKey) {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `${MONTHS_PT_SERVER[Number(m[2]) - 1] || m[2]} ${m[1]}`;
}

function getMonthDateRangeServer(monthKey) {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) {
    const today = getTodayIsoSaoPaulo();
    return { startDate: today, endDate: today };
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function computeMidpointDateServer(startIso, endIso) {
  const start = Date.parse(`${startIso}T12:00:00Z`);
  const end = Date.parse(`${endIso}T12:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return startIso;
  return new Date(start + Math.round((end - start) / 2)).toISOString().slice(0, 10);
}

app.post('/api/clubs/:clubId/members/remove', requireAuth, async (req, res) => {
  try {
    const { clubId } = req.params;
    const targetMemberId = readStringField(req.body?.memberId, 128);
    const confirmName = readStringField(req.body?.confirmName, 120);

    if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(targetMemberId)) {
      return res.status(400).json({ error: 'Identificador de clube ou membro inválido.' });
    }

    const clubRef = adminDb.collection('clubs').doc(clubId);
    const memberRef = adminDb.collection('clubMembers').doc(targetMemberId);
    const contactRef = adminDb.collection('clubMemberContacts').doc(targetMemberId);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [clubSnap, memberSnap] = await Promise.all([tx.get(clubRef), tx.get(memberRef)]);
      if (!clubSnap.exists) {
        throw Object.assign(new Error('Clube não encontrado.'), { status: 404 });
      }
      if (!memberSnap.exists) {
        throw Object.assign(new Error('Membro não encontrado neste clube.'), { status: 404 });
      }

      const club = clubSnap.data();
      const member = memberSnap.data();
      if (member.clubId !== clubId) {
        throw Object.assign(new Error('Membro não pertence a este clube.'), { status: 400 });
      }

      const callerUid = req.user.uid;
      const isCallerOwner = club.ownerId === callerUid;
      const isCallerAdmin = Array.isArray(club.adminIds) && club.adminIds.includes(callerUid);
      const isSelf = Boolean(member.userId && member.userId === callerUid);
      const isTargetOwner = Boolean(member.userId && member.userId === club.ownerId);
      const isTargetAdmin =
        member.role === 'admin' ||
        Boolean(member.userId && Array.isArray(club.adminIds) && club.adminIds.includes(member.userId));

      if (!isCallerAdmin && !isSelf) {
        throw Object.assign(new Error('Sem permissão para excluir este membro.'), { status: 403 });
      }

      if (isTargetOwner) {
        throw Object.assign(
          new Error('O criador do clube não pode ser removido. Transfira a propriedade ou exclua o clube.'),
          { status: 400 }
        );
      }

      // Only the club owner may remove another administrator
      if (!isSelf && isTargetAdmin && !isCallerOwner) {
        throw Object.assign(
          new Error('Apenas o criador do clube pode excluir outro administrador.'),
          { status: 403 }
        );
      }

      const expectedName = String(member.name || '').trim().toLowerCase();
      if (!expectedName || confirmName.toLowerCase() !== expectedName) {
        throw Object.assign(
          new Error(`Digite exatamente "${member.name}" para confirmar a exclusão.`),
          { status: 400 }
        );
      }

      const prevRotation = Array.isArray(club.rotationOrder) ? club.rotationOrder : [];
      const keyToRemove = member.userId || targetMemberId;
      const removedIndex = prevRotation.findIndex(
        (id) => id === keyToRemove || id === targetMemberId
      );
      const nextRotation = prevRotation.filter(
        (id) => id !== keyToRemove && id !== targetMemberId
      );

      let nextRotationIndex = Number(club.currentRotationIndex || 0);
      if (nextRotation.length === 0) {
        nextRotationIndex = 0;
      } else {
        if (removedIndex >= 0 && removedIndex < nextRotationIndex) {
          nextRotationIndex = Math.max(0, nextRotationIndex - 1);
        }
        if (nextRotationIndex >= nextRotation.length) {
          nextRotationIndex = 0;
        }
      }

      const nextMemberIds = (Array.isArray(club.memberIds) ? club.memberIds : []).filter(
        (id) => id !== member.userId
      );
      const nextAdminIds = (Array.isArray(club.adminIds) ? club.adminIds : []).filter(
        (id) => id !== member.userId
      );

      tx.delete(memberRef);
      tx.delete(contactRef);
      tx.update(clubRef, {
        memberIds: nextMemberIds,
        adminIds: nextAdminIds,
        rotationOrder: nextRotation,
        currentRotationIndex: nextRotationIndex,
        updatedAt: new Date().toISOString(),
      });

      return { isSelf };
    });

    return res.json({ removed: true, isSelf: outcome.isSelf });
  } catch (err) {
    console.error('POST /api/clubs/:clubId/members/remove error:', err);
    return res
      .status(err.status || 500)
      .json({ error: err.message || 'Não foi possível excluir o membro agora.' });
  }
});

// Change member role (promote: any club admin; demote: club owner only, or admin stepping down voluntarily)
app.post('/api/clubs/:clubId/members/role', requireAuth, async (req, res) => {
  try {
    const { clubId } = req.params;
    const targetMemberId = readStringField(req.body?.memberId, 128);
    const nextRole = readStringField(req.body?.role, 16);

    if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(targetMemberId)) {
      return res.status(400).json({ error: 'Identificador inválido.' });
    }
    if (nextRole !== 'admin' && nextRole !== 'member') {
      return res.status(400).json({ error: 'Papel inválido.' });
    }

    const clubRef = adminDb.collection('clubs').doc(clubId);
    const memberRef = adminDb.collection('clubMembers').doc(targetMemberId);

    await adminDb.runTransaction(async (tx) => {
      const [clubSnap, memberSnap] = await Promise.all([tx.get(clubRef), tx.get(memberRef)]);
      if (!clubSnap.exists) {
        throw Object.assign(new Error('Clube não encontrado.'), { status: 404 });
      }
      if (!memberSnap.exists) {
        throw Object.assign(new Error('Membro não encontrado.'), { status: 404 });
      }

      const club = clubSnap.data();
      const member = memberSnap.data();
      if (member.clubId !== clubId) {
        throw Object.assign(new Error('Membro não pertence a este clube.'), { status: 400 });
      }
      if (
        member.status !== 'active' ||
        !member.userId ||
        !Array.isArray(club.memberIds) ||
        !club.memberIds.includes(member.userId)
      ) {
        throw Object.assign(
          new Error('Apenas membros ativos deste clube podem ter o papel alterado.'),
          { status: 400 }
        );
      }

      const callerUid = req.user.uid;
      const isCallerOwner = club.ownerId === callerUid;
      const isCallerAdmin = Array.isArray(club.adminIds) && club.adminIds.includes(callerUid);
      const isSelf = member.userId === callerUid;

      if (!isCallerAdmin) {
        throw Object.assign(new Error('Apenas administradores podem alterar papéis.'), { status: 403 });
      }
      if (member.userId === club.ownerId) {
        throw Object.assign(
          new Error('O papel do criador do clube não pode ser alterado.'),
          { status: 400 }
        );
      }
      if (nextRole === 'member' && !isCallerOwner && !isSelf) {
        throw Object.assign(
          new Error('Apenas o criador do clube pode tirar o admin de outro administrador.'),
          { status: 403 }
        );
      }

      const nextAdmins = new Set(Array.isArray(club.adminIds) ? club.adminIds : []);
      if (nextRole === 'admin') {
        nextAdmins.add(member.userId);
      } else {
        nextAdmins.delete(member.userId);
      }
      nextAdmins.add(club.ownerId);

      const now = new Date().toISOString();
      tx.update(memberRef, { role: nextRole, updatedAt: now });
      tx.update(clubRef, { adminIds: Array.from(nextAdmins), updatedAt: now });
    });

    return res.json({ ok: true, role: nextRole });
  } catch (err) {
    console.error('POST /api/clubs/:clubId/members/role error:', err);
    return res
      .status(err.status || 500)
      .json({ error: err.message || 'Não foi possível alterar o papel do membro.' });
  }
});

// Transfer club ownership (owner-only, scoped to this club)
app.post('/api/clubs/:clubId/transfer-ownership', requireAuth, async (req, res) => {
  try {
    const { clubId } = req.params;
    const targetMemberId = readStringField(req.body?.targetMemberId, 128);
    const confirmClubName = readStringField(req.body?.confirmClubName, 120);

    if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(targetMemberId)) {
      return res.status(400).json({ error: 'Identificador inválido.' });
    }

    const clubRef = adminDb.collection('clubs').doc(clubId);
    const targetMemberRef = adminDb.collection('clubMembers').doc(targetMemberId);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [clubSnap, targetSnap] = await Promise.all([tx.get(clubRef), tx.get(targetMemberRef)]);
      if (!clubSnap.exists) {
        throw Object.assign(new Error('Clube não encontrado.'), { status: 404 });
      }
      if (!targetSnap.exists) {
        throw Object.assign(new Error('Membro escolhido não encontrado.'), { status: 404 });
      }

      const club = clubSnap.data();
      const target = targetSnap.data();

      if (club.ownerId !== req.user.uid) {
        throw Object.assign(
          new Error('Apenas o criador deste clube pode transferir a propriedade.'),
          { status: 403 }
        );
      }
      if (
        target.clubId !== clubId ||
        target.status !== 'active' ||
        !target.userId ||
        !Array.isArray(club.memberIds) ||
        !club.memberIds.includes(target.userId)
      ) {
        throw Object.assign(
          new Error('Escolha um membro ativo deste clube para receber a propriedade.'),
          { status: 400 }
        );
      }
      if (target.userId === club.ownerId) {
        throw Object.assign(new Error('Você já é o criador deste clube.'), { status: 400 });
      }

      const expectedClubName = String(club.name || '').trim().toLowerCase();
      if (!expectedClubName || confirmClubName.toLowerCase() !== expectedClubName) {
        throw Object.assign(
          new Error(`Digite exatamente "${club.name}" para confirmar a transferência.`),
          { status: 400 }
        );
      }

      const nextAdmins = new Set(Array.isArray(club.adminIds) ? club.adminIds : []);
      nextAdmins.add(target.userId);
      nextAdmins.add(club.ownerId);

      const nextMembers = new Set(Array.isArray(club.memberIds) ? club.memberIds : []);
      nextMembers.add(target.userId);

      const now = new Date().toISOString();
      tx.update(clubRef, {
        ownerId: target.userId,
        adminIds: Array.from(nextAdmins),
        memberIds: Array.from(nextMembers),
        updatedAt: now,
      });
      tx.update(targetMemberRef, {
        role: 'admin',
        updatedAt: now,
      });

      return { newOwnerName: target.name, newOwnerId: target.userId };
    });

    return res.json({ transferred: true, ...outcome });
  } catch (err) {
    console.error('POST /api/clubs/:clubId/transfer-ownership error:', err);
    return res
      .status(err.status || 500)
      .json({ error: err.message || 'Não foi possível transferir a propriedade.' });
  }
});

// Delete entire club and all club-scoped sub-collections (owner-only)
app.delete('/api/clubs/:clubId', requireAuth, async (req, res) => {
  try {
    const { clubId } = req.params;
    const confirmClubName = readStringField(req.body?.confirmClubName, 120);

    if (!SAFE_DOC_ID_REGEX.test(clubId)) {
      return res.status(400).json({ error: 'Identificador de clube inválido.' });
    }

    const clubRef = adminDb.collection('clubs').doc(clubId);
    const clubSnap = await clubRef.get();
    if (!clubSnap.exists) {
      return res.status(404).json({ error: 'Clube não encontrado.' });
    }

    const club = clubSnap.data();
    if (club.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Apenas o criador deste clube pode excluí-lo.' });
    }

    const expectedClubName = String(club.name || '').trim().toLowerCase();
    if (!expectedClubName || confirmClubName.toLowerCase() !== expectedClubName) {
      return res.status(400).json({
        error: `Digite exatamente "${club.name}" para confirmar a exclusão do clube.`,
      });
    }

    const [membersSnap, contactsSnap, fieldsSnap, cyclesSnap, entriesSnap, logsSnap] =
      await Promise.all([
        adminDb.collection('clubMembers').where('clubId', '==', clubId).get(),
        adminDb.collection('clubMemberContacts').where('clubId', '==', clubId).get(),
        adminDb.collection('clubFields').where('clubId', '==', clubId).get(),
        adminDb.collection('cycles').where('clubId', '==', clubId).get(),
        adminDb.collection('entries').where('clubId', '==', clubId).get(),
        adminDb.collection('reminderLogs').where('clubId', '==', clubId).get(),
      ]);

    const refs = [
      clubRef,
      ...membersSnap.docs.map((d) => d.ref),
      ...contactsSnap.docs.map((d) => d.ref),
      ...fieldsSnap.docs.map((d) => d.ref),
      ...cyclesSnap.docs.map((d) => d.ref),
      ...entriesSnap.docs.map((d) => d.ref),
      ...logsSnap.docs.map((d) => d.ref),
    ];

    for (let i = 0; i < refs.length; i += 400) {
      const batch = adminDb.batch();
      for (const ref of refs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    return res.json({ deleted: true, clubId });
  } catch (err) {
    console.error('DELETE /api/clubs/:clubId error:', err);
    return res.status(500).json({ error: 'Não foi possível excluir o clube agora.' });
  }
});

// Create a new monthly reading cycle (allowed for club admins OR the current-turn chooser when no cycle is active)
app.post('/api/clubs/:clubId/cycles', requireAuth, async (req, res) => {
  try {
    const { clubId } = req.params;
    if (!SAFE_DOC_ID_REGEX.test(clubId)) {
      return res.status(400).json({ error: 'Identificador de clube inválido.' });
    }

    const monthKey = readStringField(req.body?.monthKey, 16);
    const meetingDate = readStringField(req.body?.meetingDate, 20);
    const bookTitle = readStringField(req.body?.bookTitle, 160);
    const bookAuthor = readStringField(req.body?.bookAuthor, 120);
    const rawBookCoverUrl = readStringField(req.body?.bookCoverUrl, 600);
    const bookCoverUrl =
      rawBookCoverUrl && /^https?:\/\//i.test(rawBookCoverUrl) ? rawBookCoverUrl : '';
    const bookSynopsis = readStringField(req.body?.bookSynopsis, 2000);
    const bookPublishedYear = readStringField(req.body?.bookPublishedYear, 10);
    const requestedChooserId = readStringField(req.body?.chooserMemberId, 160);
    const rawPages = req.body?.bookPages;
    const bookPages =
      typeof rawPages === 'number' && Number.isFinite(rawPages) && rawPages >= 1 && rawPages <= 10000
        ? Math.round(rawPages)
        : undefined;

    if (!bookTitle || !bookAuthor) {
      return res.status(400).json({ error: 'Selecione um livro com título e autor.' });
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
      return res.status(400).json({ error: 'Mês de referência inválido.' });
    }
    const minMonthKey = getTodayIsoSaoPaulo().slice(0, 7);
    if (monthKey < minMonthKey) {
      return res.status(400).json({ error: 'Não é possível escolher um mês que já passou.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDate)) {
      return res.status(400).json({ error: 'Informe um dia provável válido para o encontro.' });
    }

    const { startDate, endDate } = getMonthDateRangeServer(monthKey);
    if (meetingDate < startDate) {
      return res.status(400).json({ error: 'O dia provável do encontro não pode ser anterior ao início do mês.' });
    }

    const clubRef = adminDb.collection('clubs').doc(clubId);
    const activeCyclesQuery = adminDb
      .collection('cycles')
      .where('clubId', '==', clubId)
      .where('status', '==', 'active');
    const membersSnap = await adminDb.collection('clubMembers').where('clubId', '==', clubId).get();
    const membersList = membersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const cycleRef = adminDb.collection('cycles').doc();

    const created = await adminDb.runTransaction(async (tx) => {
      const [clubSnap, activeCyclesSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(activeCyclesQuery),
      ]);
      if (!clubSnap.exists) {
        throw Object.assign(new Error('Clube não encontrado.'), { status: 404 });
      }
      const club = clubSnap.data();
      const callerUid = req.user.uid;
      const isCallerMember = Array.isArray(club.memberIds) && club.memberIds.includes(callerUid);
      if (!isCallerMember) {
        throw Object.assign(new Error('Você não faz parte deste clube.'), { status: 403 });
      }

      const isCallerAdmin = Array.isArray(club.adminIds) && club.adminIds.includes(callerUid);
      const callerMember = membersList.find((m) => m.userId === callerUid) || null;
      const rotationOrder = Array.isArray(club.rotationOrder) ? club.rotationOrder : [];
      const currentIdx =
        rotationOrder.length > 0 ? Number(club.currentRotationIndex || 0) % rotationOrder.length : 0;
      const currentTurnKey = rotationOrder[currentIdx];
      const isCurrentTurnChooser = Boolean(
        currentTurnKey && (currentTurnKey === callerUid || (callerMember && currentTurnKey === callerMember.id))
      );

      if (!isCallerAdmin && !isCurrentTurnChooser) {
        throw Object.assign(
          new Error('Apenas admins ou quem está da vez no rodízio podem escolher o livro do mês.'),
          { status: 403 }
        );
      }

      if (!isCallerAdmin && !activeCyclesSnap.empty) {
        throw Object.assign(
          new Error('Já existe um livro ativo em andamento. Aguarde o encerramento do mês atual.'),
          { status: 409 }
        );
      }

      // Non-admin current-turn chooser is always locked as the chooser
      let chooserMember = callerMember;
      if (isCallerAdmin && requestedChooserId) {
        const found = membersList.find((m) => m.id === requestedChooserId);
        if (found) chooserMember = found;
      }

      const now = new Date().toISOString();
      for (const prevDoc of activeCyclesSnap.docs) {
        tx.update(prevDoc.ref, { status: 'completed', updatedAt: now });
      }

      const newCycle = {
        id: cycleRef.id,
        clubId,
        monthKey,
        monthLabel: formatMonthLabelServer(monthKey),
        chooserMemberId: chooserMember?.id || '',
        chooserName: String(chooserMember?.name || 'Clube').slice(0, 80),
        bookTitle,
        bookAuthor,
        bookCoverUrl,
        bookSynopsis,
        ...(bookPages ? { bookPages } : {}),
        bookPublishedYear,
        startDate,
        midPeriodDate: computeMidpointDateServer(startDate, endDate),
        meetingDate,
        status: 'active',
        createdBy: callerUid,
        createdAt: now,
        updatedAt: now,
      };

      tx.set(cycleRef, newCycle);

      if (rotationOrder.length > 0) {
        const nextRotationIndex = (currentIdx + 1) % rotationOrder.length;
        tx.update(clubRef, { currentRotationIndex: nextRotationIndex, updatedAt: now });
      }

      return newCycle;
    });

    return res.status(201).json({ cycleId: created.id, cycle: created });
  } catch (err) {
    console.error('POST /api/clubs/:clubId/cycles error:', err);
    return res
      .status(err.status || 500)
      .json({ error: err.message || 'Não foi possível criar o livro do mês.' });
  }
});

// Admin-only cycle status update (complete / reopen) with server-side early-closure check
app.post('/api/clubs/:clubId/cycles/:cycleId/status', requireAuth, async (req, res) => {
  try {
    const { clubId, cycleId } = req.params;
    const status = readStringField(req.body?.status, 16);

    if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(cycleId)) {
      return res.status(400).json({ error: 'Identificador inválido.' });
    }
    if (status !== 'completed' && status !== 'active') {
      return res.status(400).json({ error: 'Status de ciclo inválido.' });
    }

    const clubSnap = await adminDb.collection('clubs').doc(clubId).get();
    if (!clubSnap.exists) return res.status(404).json({ error: 'Clube não encontrado.' });

    const club = clubSnap.data();
    if (!Array.isArray(club.adminIds) || !club.adminIds.includes(req.user.uid)) {
      return res.status(403).json({ error: 'Apenas administradores podem alterar o status do ciclo.' });
    }

    const cycleSnap = await adminDb.collection('cycles').doc(cycleId).get();
    if (!cycleSnap.exists) return res.status(404).json({ error: 'Ciclo não encontrado.' });

    const cycle = cycleSnap.data();
    if (cycle.clubId !== clubId) {
      return res.status(400).json({ error: 'Ciclo não pertence a este clube.' });
    }

    if (status === 'completed') {
      const todayIso = getTodayIsoSaoPaulo();
      const isBeforeMeeting = Boolean(cycle.meetingDate && todayIso < cycle.meetingDate);
      if (isBeforeMeeting) {
        const [membersSnap, entriesSnap] = await Promise.all([
          adminDb.collection('clubMembers').where('clubId', '==', clubId).get(),
          adminDb.collection('entries').where('cycleId', '==', cycleId).get(),
        ]);
        const activeMembers = membersSnap.docs
          .map((d) => d.data())
          .filter((m) => m.status === 'active' && Boolean(m.userId));
        const finishedIds = new Set(
          entriesSnap.docs
            .map((d) => d.data())
            .filter((e) => e.hasFinalSubmission && Number(e.rating) > 0)
            .map((e) => e.userId)
        );
        const pending = activeMembers.filter((m) => !finishedIds.has(m.userId));
        if (pending.length > 0) {
          return res.status(400).json({
            error: `Para encerrar antes do encontro, falta a opinião de: ${formatNameListPt(pending.map((m) => m.name))}.`,
          });
        }
      }
    }

    await cycleSnap.ref.update({
      status,
      updatedAt: new Date().toISOString(),
    });

    return res.json({ ok: true, status });
  } catch (err) {
    console.error('POST /api/clubs/:clubId/cycles/:cycleId/status error:', err);
    return res.status(500).json({ error: 'Não foi possível atualizar o status do ciclo.' });
  }
});

// Admin-only cycle deletion with server-side confirmName check + cleanup of entries and reminderLogs
app.delete('/api/clubs/:clubId/cycles/:cycleId', requireAuth, async (req, res) => {
  try {
    const { clubId, cycleId } = req.params;
    const confirmName = readStringField(req.body?.confirmName, 120);
    if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(cycleId)) {
      return res.status(400).json({ error: 'Identificador inválido.' });
    }

    const clubSnap = await adminDb.collection('clubs').doc(clubId).get();
    if (!clubSnap.exists) {
      return res.status(404).json({ error: 'Clube não encontrado.' });
    }
    const club = clubSnap.data();
    if (!Array.isArray(club.adminIds) || !club.adminIds.includes(req.user.uid)) {
      return res.status(403).json({ error: 'Apenas administradores podem excluir o livro do mês.' });
    }

    const callerMemberId = `${clubId}_${req.user.uid}`;
    const [cycleSnap, callerMemberSnap] = await Promise.all([
      adminDb.collection('cycles').doc(cycleId).get(),
      adminDb.collection('clubMembers').doc(callerMemberId).get(),
    ]);

    if (!cycleSnap.exists) {
      return res.status(404).json({ error: 'Ciclo não encontrado.' });
    }

    const cycle = cycleSnap.data();
    if (cycle.clubId !== clubId) {
      return res.status(400).json({ error: 'Ciclo não pertence a este clube.' });
    }

    const expectedCallerName = String(
      callerMemberSnap.exists ? callerMemberSnap.data()?.name : req.user.name || ''
    )
      .trim()
      .toLowerCase();
    if (!expectedCallerName || confirmName.toLowerCase() !== expectedCallerName) {
      return res.status(400).json({
        error: 'Digite exatamente o seu nome no clube para confirmar a exclusão do livro.',
      });
    }

    const [entriesSnap, logsSnap] = await Promise.all([
      adminDb.collection('entries').where('cycleId', '==', cycleId).get(),
      adminDb.collection('reminderLogs').where('cycleId', '==', cycleId).get(),
    ]);

    const refs = [
      cycleSnap.ref,
      ...entriesSnap.docs.map((d) => d.ref),
      ...logsSnap.docs.map((d) => d.ref),
    ];

    for (let i = 0; i < refs.length; i += 400) {
      const batch = adminDb.batch();
      for (const ref of refs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    return res.json({ deleted: true, removedEntries: entriesSnap.size, removedLogs: logsSnap.size });
  } catch (err) {
    console.error('DELETE /api/clubs/:clubId/cycles/:cycleId error:', err);
    return res.status(500).json({ error: 'Não foi possível excluir o livro do mês agora.' });
  }
});

app.get('/api/clubs/:clubId/cycles/:cycleId/reminders/preview', requireAuth, async (req, res) => {
  try {
    const { clubId, cycleId } = req.params;
    if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(cycleId)) {
      return res.status(400).json({ error: 'Identificador inválido.' });
    }
    const clubSnap = await adminDb.collection('clubs').doc(clubId).get();
    if (!clubSnap.exists) return res.status(404).json({ error: 'Clube não encontrado.' });
    const clubData = clubSnap.data();
    if (!Array.isArray(clubData.adminIds) || !clubData.adminIds.includes(req.user.uid)) {
      return res.status(403).json({ error: 'Apenas administradores do clube podem gerenciar lembretes.' });
    }

    const plan = await computeReminderPlan(clubId, cycleId);

    const appUrl = getAppBaseUrl();
    const sampleDeadlineName = plan.deadlinePending[0]?.name || 'Membro';

    return res.json({
      providerMode: plan.providerMode,
      deadline: {
        meetingDate: plan.cycle.meetingDate,
        daysBefore: plan.club.deadlineReminderDaysBefore ?? 3,
        contributorsSummary: plan.deadlineSummary,
        pending: plan.deadlinePending,
        preview: buildReminderContent({
          club: plan.club,
          cycle: plan.cycle,
          recipientName: sampleDeadlineName,
          contributorsSummary: plan.deadlineSummary,
          appUrl,
        }),
      },
      logs: plan.logs.filter((l) => l.type === 'deadline').slice(0, 40),
    });
  } catch (err) {
    console.error('reminders/preview error:', err);
    return res.status(err.status || 500).json({ error: err.message || 'Erro ao gerar prévia dos lembretes.' });
  }
});

app.post(
  '/api/clubs/:clubId/cycles/:cycleId/reminders/send',
  requireAuth,
  sendReminderLimiter,
  async (req, res) => {
    try {
      const { clubId, cycleId } = req.params;
      if (!SAFE_DOC_ID_REGEX.test(clubId) || !SAFE_DOC_ID_REGEX.test(cycleId)) {
        return res.status(400).json({ error: 'Identificador inválido.' });
      }
      const clubSnap = await adminDb.collection('clubs').doc(clubId).get();
      if (!clubSnap.exists) return res.status(404).json({ error: 'Clube não encontrado.' });
      const clubData = clubSnap.data();
      if (!Array.isArray(clubData.adminIds) || !clubData.adminIds.includes(req.user.uid)) {
        return res.status(403).json({ error: 'Apenas administradores do clube podem disparar lembretes.' });
      }

      const type = 'deadline';
      const forceResend = Boolean(req.body?.forceResend);

      const plan = await computeReminderPlan(clubId, cycleId);

      const pendingList = plan.deadlinePending;
      const contributorsSummary = plan.deadlineSummary;
      const appUrl = getAppBaseUrl();

      const results = [];
      let sentCount = 0;
      let skippedCount = 0;

      for (const recipient of pendingList) {
        const cleanEmail = String(recipient.email || '').trim().toLowerCase();
        if (!EMAIL_REGEX.test(cleanEmail)) {
          skippedCount += 1;
          results.push({ name: recipient.name, status: 'skipped_no_email' });
          continue;
        }
        if (recipient.alreadyNotified && !forceResend) {
          skippedCount += 1;
          results.push({ name: recipient.name, email: cleanEmail, status: 'skipped_duplicate' });
          continue;
        }

        const content = buildReminderContent({
          club: plan.club,
          cycle: plan.cycle,
          recipientName: recipient.name,
          contributorsSummary,
          appUrl,
        });

        const emailHash = crypto.createHash('sha1').update(cleanEmail).digest('hex').slice(0, 12);
        const logId =
          forceResend || plan.providerMode === 'preview'
            ? `${cycleId}_${type}_${emailHash}_${Date.now()}`
            : `${cycleId}_${type}_${emailHash}`;

        try {
          const delivery = await deliverEmail({
            to: cleanEmail,
            toName: recipient.name,
            subject: content.subject,
            text: content.text,
            html: content.html,
          });

          await adminDb.collection('reminderLogs').doc(logId).set({
            id: logId,
            clubId,
            cycleId,
            type,
            recipientName: recipient.name,
            recipientEmail: cleanEmail,
            subject: content.subject,
            contributorsSummary,
            deliveryMode: delivery.mode,
            status: delivery.status,
            sentAt: new Date().toISOString(),
          });

          sentCount += 1;
          results.push({ name: recipient.name, email: cleanEmail, status: delivery.status, mode: delivery.mode });
        } catch (sendErr) {
          await adminDb.collection('reminderLogs').doc(logId).set({
            id: logId,
            clubId,
            cycleId,
            type,
            recipientName: recipient.name,
            recipientEmail: cleanEmail,
            subject: content.subject,
            contributorsSummary,
            deliveryMode: plan.providerMode,
            status: 'failed',
            errorMessage: String(sendErr?.message || sendErr).slice(0, 240),
            sentAt: new Date().toISOString(),
          });
          results.push({ name: recipient.name, email: cleanEmail, status: 'failed' });
        }
      }

      return res.json({
        type,
        providerMode: plan.providerMode,
        sentCount,
        skippedCount,
        results,
      });
    } catch (err) {
      console.error('reminders/send error:', err);
      return res.status(err.status || 500).json({ error: err.message || 'Erro ao enviar lembretes.' });
    }
  }
);

app.post('/api/cron/reminders', async (req, res) => {
  const expected = process.env.CRON_SECRET || '';
  const provided = typeof req.headers['x-cron-secret'] === 'string' ? req.headers['x-cron-secret'] : '';
  if (!expected || !safeTimingEqual(provided, expected)) {
    return res.status(403).json({ error: 'Não autorizado.' });
  }

  try {
    const todayIso = getTodayIsoSaoPaulo();
    const activeCyclesSnap = await adminDb.collection('cycles').where('status', '==', 'active').get();
    const summary = [];
    const appUrl = getAppBaseUrl();

    for (const docSnap of activeCyclesSnap.docs) {
      try {
        const cycle = { id: docSnap.id, ...docSnap.data() };
        if (!cycle.meetingDate || !/^\d{4}-\d{2}-\d{2}$/.test(cycle.meetingDate)) continue;

        const meetingMs = Date.parse(`${cycle.meetingDate}T12:00:00Z`);
        if (Number.isNaN(meetingMs)) continue;

        const plan = await computeReminderPlan(cycle.clubId, cycle.id);
        const daysBefore = Math.max(0, Math.min(14, Number(plan.club.deadlineReminderDaysBefore ?? 3)));
        const deadlineDate = new Date(meetingMs - daysBefore * 86400000).toISOString().slice(0, 10);
        if (deadlineDate !== todayIso) continue;

        const type = 'deadline';
        const pendingList = plan.deadlinePending;
        const contributorsSummary = plan.deadlineSummary;
        let dispatched = 0;

        for (const recipient of pendingList) {
          const cleanEmail = String(recipient.email || '').trim().toLowerCase();
          if (!EMAIL_REGEX.test(cleanEmail) || recipient.alreadyNotified) continue;
          const content = buildReminderContent({
            club: plan.club,
            cycle,
            recipientName: recipient.name,
            contributorsSummary,
            appUrl,
          });
          const emailHash = crypto.createHash('sha1').update(cleanEmail).digest('hex').slice(0, 12);
          const logId =
            plan.providerMode === 'preview'
              ? `${cycle.id}_${type}_${emailHash}_${Date.now()}`
              : `${cycle.id}_${type}_${emailHash}`;
          try {
            const delivery = await deliverEmail({
              to: cleanEmail,
              toName: recipient.name,
              subject: content.subject,
              text: content.text,
              html: content.html,
            });
            await adminDb.collection('reminderLogs').doc(logId).set({
              id: logId,
              clubId: cycle.clubId,
              cycleId: cycle.id,
              type,
              recipientName: recipient.name,
              recipientEmail: cleanEmail,
              subject: content.subject,
              contributorsSummary,
              deliveryMode: delivery.mode,
              status: delivery.status,
              sentAt: new Date().toISOString(),
            });
            dispatched += 1;
          } catch (err) {
            console.error('Cron email error:', err?.message || err);
          }
        }
        summary.push({ clubId: cycle.clubId, cycleId: cycle.id, type, dispatched });
      } catch (cycleErr) {
        console.error(`Cron cycle ${docSnap.id} error:`, cycleErr?.message || cycleErr);
      }
    }

    return res.json({ date: todayIso, summary });
  } catch (err) {
    console.error('cron/reminders error:', err);
    return res.status(500).json({ error: 'Falha ao processar lembretes agendados.' });
  }
});

// Return JSON 404 for unknown /api/* endpoints instead of Express default HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint não encontrado.' });
});

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.get('*', (_req, res) => {
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(503).send('Aplicação ainda não compilada. Execute npm run build.');
});

// Return clean JSON errors for malformed JSON / oversized payloads instead of Express HTML
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    return res.status(400).json({ error: 'Corpo da requisição JSON inválido.' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Conteúdo enviado excede o tamanho permitido.' });
  }
  console.error('Unhandled Express error:', err?.message || err);
  return res.status(err?.status || 500).json({ error: 'Erro interno no servidor.' });
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => {
  console.log(`Livro Sem Filtro server listening at http://localhost:${port}`);
});
