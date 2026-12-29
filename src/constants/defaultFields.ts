import type { AccentTheme, ClubField, ReadingCycle } from '../types';

export const ACCENT_THEMES: Record<
  AccentTheme,
  { label: string; swatchLight: string; swatchDark: string }
> = {
  oxblood: { label: 'Encadernação Bordô', swatchLight: '#8C3B2B', swatchDark: '#C96A52' },
  forest: { label: 'Verde Biblioteca', swatchLight: '#2D5241', swatchDark: '#6CA88B' },
  navy: { label: 'Azul Clássico', swatchLight: '#274060', swatchDark: '#7AA2D4' },
  ochre: { label: 'Ocre Dourado', swatchLight: '#8F6224', swatchDark: '#D2A256' },
};

export function createDefaultClubFields(clubId: string, nowIso: string): ClubField[] {
  return [
    {
      id: `${clubId}_first_impressions`,
      clubId,
      key: 'first_impressions',
      label: 'Primeiras impressões',
      helperText: 'Registre na metade do mês o que está achando da leitura até aqui (sem grandes spoilers).',
      type: 'textarea',
      stage: 'mid_period',
      required: false,
      spoilerProtected: false,
      order: 1,
      archived: false,
      isCore: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `${clubId}_rating`,
      clubId,
      key: 'rating',
      label: 'Nota do livro (1 a 5)',
      helperText: 'Obrigatória na avaliação final.',
      type: 'rating',
      stage: 'final_review',
      required: true,
      spoilerProtected: true,
      order: 2,
      archived: false,
      isCore: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `${clubId}_review`,
      clubId,
      key: 'review',
      label: 'Breve avaliação',
      helperText: 'O que funcionou, o que surpreendeu e por que você daria essa nota?',
      type: 'textarea',
      stage: 'final_review',
      required: true,
      spoilerProtected: true,
      order: 3,
      archived: false,
      isCore: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `${clubId}_passages`,
      clubId,
      key: 'passages',
      label: 'Passagens que mais chamaram atenção',
      helperText: 'Adicione ao menos um trecho marcante do livro (com página ou capítulo opcional).',
      type: 'quotes',
      stage: 'final_review',
      required: true,
      spoilerProtected: true,
      order: 4,
      archived: false,
      isCore: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function generateInviteCode(clubName: string): string {
  const letters = (clubName || 'CLUBE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(4, 'L');
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `${letters}-${digits}`;
}

const MONTHS_PT = [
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

export function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  return `${MONTHS_PT[monthIdx] || match[2]} ${year}`;
}

export function formatDateBr(isoDate?: string): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function computeMidpointDate(startIso: string, endIso: string): string {
  const start = Date.parse(`${startIso}T12:00:00Z`);
  const end = Date.parse(`${endIso}T12:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return startIso;
  const mid = new Date(start + Math.round((end - start) / 2));
  return mid.toISOString().slice(0, 10);
}

export function formatNameListPt(names: string[]): string {
  const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} e ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} e ${clean[clean.length - 1]}`;
}

export function getGoogleCalendarUrl(cycle: ReadingCycle, clubName: string): string {
  const dateCompact = (cycle.meetingDate || '').replace(/-/g, '');
  const [hh, mm] = (cycle.meetingTime || '20:00').split(':');
  const startTime = `${dateCompact}T${(hh || '20').padStart(2, '0')}${(mm || '00').padStart(2, '0')}00`;
  const endHour = String((Number(hh || 20) + 1) % 24).padStart(2, '0');
  const endTime = `${dateCompact}T${endHour}${(mm || '00').padStart(2, '0')}00`;
  const title = `Debate ${clubName}: ${cycle.bookTitle}`;
  const details = `Reunião mensal do clube ${clubName} para debater "${cycle.bookTitle}" (${cycle.bookAuthor}), escolhido por ${cycle.chooserName}.${cycle.meetingNotes ? `\n\nNotas: ${cycle.meetingNotes}` : ''}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startTime}/${endTime}`,
    details,
    location: cycle.meetingLocation || '',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadCycleIcs(cycle: ReadingCycle, clubName: string): void {
  const dateCompact = (cycle.meetingDate || '').replace(/-/g, '');
  const [hh, mm] = (cycle.meetingTime || '20:00').split(':');
  const start = `${dateCompact}T${(hh || '20').padStart(2, '0')}${(mm || '00').padStart(2, '0')}00`;
  const endHour = String((Number(hh || 20) + 1) % 24).padStart(2, '0');
  const end = `${dateCompact}T${endHour}${(mm || '00').padStart(2, '0')}00`;
  const safe = (v: string) => (v || '').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ex Libris//Clube do Livro//PT',
    'BEGIN:VEVENT',
    `UID:${cycle.id}@exlibris`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${safe(`Debate ${clubName}: ${cycle.bookTitle}`)}`,
    `DESCRIPTION:${safe(`Debate do livro "${cycle.bookTitle}" (${cycle.bookAuthor}), escolhido por ${cycle.chooserName}.`)}`,
    `LOCATION:${safe(cycle.meetingLocation || '')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reuniao-${cycle.monthKey || 'clube'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function getWhatsAppLink(phone: string | undefined, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  if (digits.length >= 10) {
    const normalized = digits.startsWith('55') ? digits : `55${digits}`;
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
