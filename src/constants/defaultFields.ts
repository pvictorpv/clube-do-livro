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
      id: `${clubId}_rating`,
      clubId,
      key: 'rating',
      label: 'Nota do livro (1 a 5)',
      helperText: 'Obrigatória na avaliação do livro.',
      type: 'rating',
      stage: 'final_review',
      required: true,
      spoilerProtected: true,
      order: 1,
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
      order: 2,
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
      order: 3,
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

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getMonthDateRange(monthKey: string): { startDate: string; endDate: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    const today = new Date().toISOString().slice(0, 10);
    return { startDate: today, endDate: today };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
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

function nextIsoDateCompact(isoDate: string): string {
  const ms = Date.parse(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(ms)) return isoDate.replace(/-/g, '');
  return new Date(ms + 86400000).toISOString().slice(0, 10).replace(/-/g, '');
}

export function getGoogleCalendarUrl(cycle: ReadingCycle, clubName: string): string {
  const startCompact = (cycle.meetingDate || '').replace(/-/g, '');
  const endCompact = nextIsoDateCompact(cycle.meetingDate || '');
  const title = `Debate ${clubName}: ${cycle.bookTitle}`;
  const details = `Dia provável da reunião do clube ${clubName} para debater "${cycle.bookTitle}" (${cycle.bookAuthor}), escolhido por ${cycle.chooserName}.`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startCompact}/${endCompact}`,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadCycleIcs(cycle: ReadingCycle, clubName: string): void {
  const startCompact = (cycle.meetingDate || '').replace(/-/g, '');
  const endCompact = nextIsoDateCompact(cycle.meetingDate || '');
  const safe = (v: string) => (v || '').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Livro Sem Filtro//Clube do Livro//PT',
    'BEGIN:VEVENT',
    `UID:${cycle.id}@livrosemfiltro`,
    `DTSTART;VALUE=DATE:${startCompact}`,
    `DTEND;VALUE=DATE:${endCompact}`,
    `SUMMARY:${safe(`Debate ${clubName}: ${cycle.bookTitle}`)}`,
    `DESCRIPTION:${safe(`Dia provável da reunião do clube ${clubName} para debater "${cycle.bookTitle}" (${cycle.bookAuthor}), escolhido por ${cycle.chooserName}.`)}`,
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
