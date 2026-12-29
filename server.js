import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import nodemailer from 'nodemailer';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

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
app.use(express.json({ limit: '1mb' }));

function formatNameListPt(names) {
  const clean = [...new Set(names.map((n) => (n || '').trim()).filter(Boolean))];
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} e ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} e ${clean[clean.length - 1]}`;
}

function buildContributorsSummary(entries, type) {
  const finalNames = entries.filter((e) => e.hasFinalSubmission).map((e) => e.memberName);
  const anyNames = entries
    .filter((e) => e.hasFinalSubmission || e.hasMidPeriodSubmission)
    .map((e) => e.memberName);

  if (type === 'deadline') {
    if (finalNames.length === 0) {
      return 'Ainda ninguém finalizou a avaliação completa — seja a primeira pessoa a abrir o caderno do mês!';
    }
    const list = formatNameListPt(finalNames);
    const verb = finalNames.length === 1 ? 'já contribuiu' : 'já contribuíram';
    return `${list} ${verb} com nota e avaliação.`;
  }

  if (finalNames.length > 0 && finalNames.length === anyNames.length) {
    const list = formatNameListPt(finalNames);
    const verb = finalNames.length === 1 ? 'já contribuiu' : 'já contribuíram';
    return `${list} ${verb} com nota e avaliação.`;
  }
  if (anyNames.length > 0) {
    const list = formatNameListPt(anyNames);
    const verb = anyNames.length === 1 ? 'já contribuiu' : 'já contribuíram';
    return `${list} ${verb} com impressões ou avaliação no clube.`;
  }
  return 'Ainda ninguém registrou suas impressões deste livro — que tal inaugurar a conversa?';
}

function formatDateBr(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function buildReminderContent({ club, cycle, recipientName, type, contributorsSummary, appUrl }) {
  const firstName = (recipientName || 'Leitor(a)').trim().split(' ')[0];
  const meetingDateBr = formatDateBr(cycle.meetingDate);
  const bookLabel = `"${cycle.bookTitle}" (${cycle.bookAuthor})`;

  if (type === 'mid_period') {
    const subject = `[${club.name}] Metade do mês: como está a leitura de ${cycle.bookTitle}?`;
    const intro = `Oi, ${firstName}! Chegamos à metade do nosso ciclo de leitura de ${bookLabel} e notamos que você ainda não registrou nada no clube.`;
    const encouragement =
      'Compartilhe rapidinho suas primeiras impressões (ou já deixe sua avaliação completa se terminou) — sua visão deixa o nosso debate ainda mais rico!';
    const text = [
      intro,
      '',
      contributorsSummary,
      '',
      encouragement,
      '',
      `Dia provável da reunião: ${meetingDateBr}.`,
      `Acesse o clube: ${appUrl}`,
    ].join('\n');

    const html = buildEmailHtml({
      clubName: club.name,
      eyebrow: 'LEMBRETE DE MEIO DE CICLO',
      title: `Como está a leitura de ${cycle.bookTitle}?`,
      greeting: `Oi, ${firstName}!`,
      body: intro,
      contributorsSummary,
      encouragement,
      meetingLine: `Dia provável da reunião: ${meetingDateBr}`,
      ctaLabel: 'Registrar minhas impressões',
      appUrl,
    });
    return { subject, text, html };
  }

  const subject = `[${club.name}] Reta final! Falta pouco para o debate de ${cycle.bookTitle}`;
  const intro = `Oi, ${firstName}! O dia provável da nossa reunião para debater ${bookLabel} está chegando (${meetingDateBr}) e ainda falta a sua avaliação final.`;
  const encouragement =
    'Deixe sua nota de 1 a 5, uma breve avaliação e pelo menos uma passagem que marcou sua leitura. Assim você desbloqueia na hora o que todos acharam do livro!';
  const text = [
    intro,
    '',
    contributorsSummary,
    '',
    encouragement,
    '',
    `Acesse o clube para avaliar: ${appUrl}`,
  ].join('\n');

  const html = buildEmailHtml({
    clubName: club.name,
    eyebrow: 'RETA FINAL DO CLUBE',
    title: `Falta pouco para o debate de ${cycle.bookTitle}`,
    greeting: `Oi, ${firstName}!`,
    body: intro,
    contributorsSummary,
    encouragement,
    meetingLine: `Dia provável da reunião: ${meetingDateBr}`,
    ctaLabel: 'Enviar minha avaliação agora',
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
      phone: contact.phone || d.data().phone || '',
    };
  });
  const entries = entriesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const logs = logsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const entryByUserId = new Map();
  for (const e of entries) {
    if (e.userId) entryByUserId.set(e.userId, e);
  }

  const sentSet = new Set(
    logs.filter((l) => l.status === 'sent' || l.status === 'preview').map((l) => `${l.type}:${(l.recipientEmail || '').toLowerCase()}`)
  );

  const midPending = [];
  const deadlinePending = [];

  for (const m of members) {
    if (m.remindersEnabled === false) continue;
    const entry = m.userId ? entryByUserId.get(m.userId) : null;
    const hasAnything = Boolean(entry && (entry.hasMidPeriodSubmission || entry.hasFinalSubmission));
    const hasFinal = Boolean(entry && entry.hasFinalSubmission);
    const emailLower = (m.email || '').trim().toLowerCase();

    if (!hasAnything) {
      midPending.push({
        memberId: m.id,
        name: m.name,
        email: m.email || '',
        phone: m.phone || '',
        status: m.status,
        alreadyNotified: emailLower ? sentSet.has(`mid_period:${emailLower}`) : false,
      });
    }

    if (!hasFinal) {
      deadlinePending.push({
        memberId: m.id,
        name: m.name,
        email: m.email || '',
        phone: m.phone || '',
        status: m.status,
        hasMidPeriodOnly: Boolean(entry && entry.hasMidPeriodSubmission && !hasFinal),
        alreadyNotified: emailLower ? sentSet.has(`deadline:${emailLower}`) : false,
      });
    }
  }

  return {
    club,
    cycle,
    members,
    entries,
    logs: logs.sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || ''))),
    midSummary: buildContributorsSummary(entries, 'mid_period'),
    deadlineSummary: buildContributorsSummary(entries, 'deadline'),
    midPending,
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

app.get('/api/books/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    return res.json({ books: [] });
  }

  // 1. Primary: Apple Books Brazil (editions published in Brazil with Portuguese titles, authors, and synopses)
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
          const title = String(item.trackName || '').trim();
          const author = String(item.artistName || '').trim();
          if (!title || !author) continue;
          const dedupeKey = normalizeBookKey(title, author);
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          const rawArt = String(item.artworkUrl100 || item.artworkUrl60 || '');
          const coverUrl = rawArt
            .replace(/^http:\/\//i, 'https://')
            .replace(/100x100bb|60x60bb/g, '600x600bb');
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
          const coverUrl = rawThumb.replace(/^http:\/\//i, 'https://');
          return {
            source: 'google_books',
            externalId: item.id,
            title: info.title || 'Sem título',
            author: Array.isArray(info.authors) ? info.authors.join(', ') : 'Autor desconhecido',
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
          const author = (latinAuthors.length > 0 ? latinAuthors : authors).join(', ') || 'Autor desconhecido';
          return {
            source: 'open_library',
            externalId: doc.key || doc.title,
            title: doc.title || 'Sem título',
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

app.get('/api/books/pages', async (req, res) => {
  const rawTitle = String(req.query.title || '').trim();
  const rawAuthor = String(req.query.author || '').trim();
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

  for (const url of candidateUrls) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) continue;
      const data = await r.json();
      const docs = Array.isArray(data.docs) ? data.docs : [];
      const found = docs.find(
        (d) => typeof d.number_of_pages_median === 'number' && d.number_of_pages_median > 0
      );
      if (found) {
        return res.json({ pages: Math.round(found.number_of_pages_median) });
      }
    } catch (err) {
      console.warn('Open Library pages lookup error:', err?.message || err);
    }
  }

  return res.json({ pages: null });
});

app.post('/api/clubs/join', requireAuth, async (req, res) => {
  try {
    const rawCode = String(req.body?.inviteCode || '').trim().toUpperCase();
    const displayName = String(req.body?.displayName || req.user.name || req.user.email?.split('@')[0] || 'Membro')
      .trim()
      .slice(0, 80);
    const reminderEmail = String(req.body?.reminderEmail || req.user.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 160);
    const phone = String(req.body?.phone || '').trim().slice(0, 30);

    if (!rawCode || rawCode.length < 4) {
      return res.status(400).json({ error: 'Informe um código de convite válido.' });
    }
    if (!reminderEmail || !reminderEmail.includes('@')) {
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
    const club = clubDoc.data();
    const clubId = clubDoc.id;
    const uid = req.user.uid;
    const now = new Date().toISOString();

    await adminDb.collection('users').doc(uid).set(
      {
        uid,
        displayName,
        email: (req.user.email || reminderEmail).toLowerCase(),
        reminderEmail,
        photoURL: req.user.picture || '',
        remindersEnabled: true,
        updatedAt: now,
      },
      { merge: true }
    );

    const membershipId = `${clubId}_${uid}`;
    const existingMemberSnap = await adminDb.collection('clubMembers').doc(membershipId).get();

    if (existingMemberSnap.exists) {
      await adminDb.collection('clubMembers').doc(membershipId).update({
        name: displayName,
        status: 'active',
        updatedAt: now,
      });
      await adminDb.collection('clubMemberContacts').doc(membershipId).set(
        {
          id: membershipId,
          clubId,
          userId: uid,
          email: reminderEmail,
          ...(phone ? { phone } : {}),
          updatedAt: now,
        },
        { merge: true }
      );
      await clubDoc.ref.update({
        memberIds: FieldValue.arrayUnion(uid),
        updatedAt: now,
      });
      return res.json({ clubId, clubName: club.name, alreadyMember: true });
    }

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

    const userEmails = new Set(
      [reminderEmail, (req.user.email || '').toLowerCase()].filter(Boolean)
    );
    const matchedInvited = invitedSnap.docs.find((d) => {
      const contact = invitedContactMap.get(d.id);
      const invitedEmail = String(contact?.email || d.data().email || '').trim().toLowerCase();
      return userEmails.has(invitedEmail);
    });

    let role = 'member';
    let rotationOrder = Array.isArray(club.rotationOrder) ? [...club.rotationOrder] : [];

    if (matchedInvited) {
      const invData = matchedInvited.data();
      const invContact = invitedContactMap.get(matchedInvited.id) || {};
      role = 'member';
      const idx = rotationOrder.indexOf(matchedInvited.id);
      if (idx >= 0) {
        rotationOrder[idx] = uid;
      } else if (!rotationOrder.includes(uid)) {
        rotationOrder.push(uid);
      }

      await adminDb.collection('clubMembers').doc(membershipId).set({
        id: membershipId,
        clubId,
        userId: uid,
        name: displayName || invData.name,
        role: 'member',
        status: 'active',
        remindersEnabled: invData.remindersEnabled !== false,
        joinedAt: now,
        updatedAt: now,
      });
      await adminDb.collection('clubMemberContacts').doc(membershipId).set({
        id: membershipId,
        clubId,
        userId: uid,
        email: reminderEmail,
        phone: phone || invContact.phone || '',
        updatedAt: now,
      });
      await matchedInvited.ref.delete();
      await adminDb.collection('clubMemberContacts').doc(matchedInvited.id).delete().catch(() => {});
    } else {
      if (!rotationOrder.includes(uid)) {
        rotationOrder.push(uid);
      }
      await adminDb.collection('clubMembers').doc(membershipId).set({
        id: membershipId,
        clubId,
        userId: uid,
        name: displayName,
        role: 'member',
        status: 'active',
        remindersEnabled: true,
        joinedAt: now,
        updatedAt: now,
      });
      await adminDb.collection('clubMemberContacts').doc(membershipId).set({
        id: membershipId,
        clubId,
        userId: uid,
        email: reminderEmail,
        phone,
        updatedAt: now,
      });
    }

    const clubUpdate = {
      memberIds: FieldValue.arrayUnion(uid),
      rotationOrder,
      updatedAt: now,
    };
    await clubDoc.ref.update(clubUpdate);

    return res.json({ clubId, clubName: club.name, alreadyMember: false });
  } catch (err) {
    console.error('POST /api/clubs/join error:', err);
    return res.status(500).json({ error: 'Não foi possível entrar no clube agora.' });
  }
});

app.post('/api/clubs/:clubId/members/remove', requireAuth, async (req, res) => {
  try {
    const { clubId } = req.params;
    const targetMemberId = String(req.body?.memberId || '').trim();
    const confirmName = String(req.body?.confirmName || '').trim();

    if (!targetMemberId) {
      return res.status(400).json({ error: 'Membro não especificado.' });
    }

    const [clubSnap, memberSnap] = await Promise.all([
      adminDb.collection('clubs').doc(clubId).get(),
      adminDb.collection('clubMembers').doc(targetMemberId).get(),
    ]);

    if (!clubSnap.exists) {
      return res.status(404).json({ error: 'Clube não encontrado.' });
    }
    if (!memberSnap.exists) {
      return res.status(404).json({ error: 'Membro não encontrado neste clube.' });
    }

    const club = clubSnap.data();
    const member = memberSnap.data();
    if (member.clubId !== clubId) {
      return res.status(400).json({ error: 'Membro não pertence a este clube.' });
    }

    const callerUid = req.user.uid;
    const isCallerAdmin = Array.isArray(club.adminIds) && club.adminIds.includes(callerUid);
    const isSelf = Boolean(member.userId && member.userId === callerUid);

    if (!isCallerAdmin && !isSelf) {
      return res.status(403).json({ error: 'Sem permissão para excluir este membro.' });
    }

    if (member.userId && member.userId === club.ownerId) {
      return res.status(400).json({
        error: 'O criador do clube não pode ser removido.',
      });
    }

    const expectedName = String(member.name || '').trim().toLowerCase();
    if (!expectedName || confirmName.toLowerCase() !== expectedName) {
      return res.status(400).json({
        error: `Digite exatamente "${member.name}" para confirmar a exclusão.`,
      });
    }

    const keyToRemove = member.userId || targetMemberId;
    const nextRotation = (Array.isArray(club.rotationOrder) ? club.rotationOrder : []).filter(
      (id) => id !== keyToRemove && id !== targetMemberId
    );
    const nextMemberIds = (Array.isArray(club.memberIds) ? club.memberIds : []).filter(
      (id) => id !== member.userId
    );
    const nextAdminIds = (Array.isArray(club.adminIds) ? club.adminIds : []).filter(
      (id) => id !== member.userId
    );

    const batch = adminDb.batch();
    batch.delete(adminDb.collection('clubMembers').doc(targetMemberId));
    batch.delete(adminDb.collection('clubMemberContacts').doc(targetMemberId));
    batch.update(clubSnap.ref, {
      memberIds: nextMemberIds,
      adminIds: nextAdminIds,
      rotationOrder: nextRotation,
      updatedAt: new Date().toISOString(),
    });
    await batch.commit();

    return res.json({ removed: true, isSelf });
  } catch (err) {
    console.error('POST /api/clubs/:clubId/members/remove error:', err);
    return res.status(500).json({ error: 'Não foi possível excluir o membro agora.' });
  }
});

app.get('/api/clubs/:clubId/cycles/:cycleId/reminders/preview', requireAuth, async (req, res) => {
  try {
    const { clubId, cycleId } = req.params;
    const plan = await computeReminderPlan(clubId, cycleId);
    if (!Array.isArray(plan.club.adminIds) || !plan.club.adminIds.includes(req.user.uid)) {
      return res.status(403).json({ error: 'Apenas administradores do clube podem gerenciar lembretes.' });
    }

    const appUrl = process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;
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
          type: 'deadline',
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

app.post('/api/clubs/:clubId/cycles/:cycleId/reminders/send', requireAuth, async (req, res) => {
  try {
    const { clubId, cycleId } = req.params;
    const type = 'deadline';
    const forceResend = Boolean(req.body?.forceResend);

    const plan = await computeReminderPlan(clubId, cycleId);
    if (!Array.isArray(plan.club.adminIds) || !plan.club.adminIds.includes(req.user.uid)) {
      return res.status(403).json({ error: 'Apenas administradores do clube podem disparar lembretes.' });
    }

    const pendingList = plan.deadlinePending;
    const contributorsSummary = plan.deadlineSummary;
    const appUrl = process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;

    const results = [];
    let sentCount = 0;
    let skippedCount = 0;

    for (const recipient of pendingList) {
      if (!recipient.email || !recipient.email.includes('@')) {
        skippedCount += 1;
        results.push({ name: recipient.name, status: 'skipped_no_email' });
        continue;
      }
      if (recipient.alreadyNotified && !forceResend) {
        skippedCount += 1;
        results.push({ name: recipient.name, email: recipient.email, status: 'skipped_duplicate' });
        continue;
      }

      const content = buildReminderContent({
        club: plan.club,
        cycle: plan.cycle,
        recipientName: recipient.name,
        type,
        contributorsSummary,
        appUrl,
      });

      const emailHash = crypto.createHash('sha1').update(recipient.email.toLowerCase()).digest('hex').slice(0, 12);
      const logId = forceResend
        ? `${cycleId}_${type}_${emailHash}_${Date.now()}`
        : `${cycleId}_${type}_${emailHash}`;

      try {
        const delivery = await deliverEmail({
          to: recipient.email,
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
          recipientEmail: recipient.email,
          subject: content.subject,
          contributorsSummary,
          deliveryMode: delivery.mode,
          status: delivery.status,
          sentAt: new Date().toISOString(),
        });

        sentCount += 1;
        results.push({ name: recipient.name, email: recipient.email, status: delivery.status, mode: delivery.mode });
      } catch (sendErr) {
        await adminDb.collection('reminderLogs').doc(logId).set({
          id: logId,
          clubId,
          cycleId,
          type,
          recipientName: recipient.name,
          recipientEmail: recipient.email,
          subject: content.subject,
          contributorsSummary,
          deliveryMode: plan.providerMode,
          status: 'failed',
          errorMessage: String(sendErr?.message || sendErr).slice(0, 240),
          sentAt: new Date().toISOString(),
        });
        results.push({ name: recipient.name, email: recipient.email, status: 'failed' });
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
});

app.post('/api/cron/reminders', async (req, res) => {
  const expected = process.env.CRON_SECRET;
  if (!expected || req.headers['x-cron-secret'] !== expected) {
    return res.status(403).json({ error: 'Não autorizado.' });
  }

  try {
    const todayIso = new Date().toISOString().slice(0, 10);
    const activeCyclesSnap = await adminDb.collection('cycles').where('status', '==', 'active').get();
    const summary = [];

    for (const docSnap of activeCyclesSnap.docs) {
      const cycle = { id: docSnap.id, ...docSnap.data() };
      const plan = await computeReminderPlan(cycle.clubId, cycle.id);
      const appUrl = process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;

      if (!cycle.meetingDate) continue;
      const meetingMs = Date.parse(`${cycle.meetingDate}T12:00:00Z`);
      const daysBefore = Number(plan.club.deadlineReminderDaysBefore ?? 3);
      const deadlineDate = new Date(meetingMs - daysBefore * 86400000).toISOString().slice(0, 10);
      if (deadlineDate !== todayIso) continue;

      const type = 'deadline';
      const pendingList = plan.deadlinePending;
      const contributorsSummary = plan.deadlineSummary;
      let dispatched = 0;

      for (const recipient of pendingList) {
        if (!recipient.email || recipient.alreadyNotified) continue;
        const content = buildReminderContent({
          club: plan.club,
          cycle,
          recipientName: recipient.name,
          type,
          contributorsSummary,
          appUrl,
        });
        const emailHash = crypto.createHash('sha1').update(recipient.email.toLowerCase()).digest('hex').slice(0, 12);
        const logId = `${cycle.id}_${type}_${emailHash}`;
        try {
          const delivery = await deliverEmail({
            to: recipient.email,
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
            recipientEmail: recipient.email,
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
    }

    return res.json({ date: todayIso, summary });
  } catch (err) {
    console.error('cron/reminders error:', err);
    return res.status(500).json({ error: 'Falha ao processar lembretes agendados.' });
  }
});

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(503).send('Aplicação ainda não compilada. Execute npm run build.');
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => {
  console.log(`Livro Sem Filtro server listening at http://localhost:${port}`);
});
