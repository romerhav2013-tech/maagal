// עבודה עם תאריכים מקומיים בפורמט YYYY-MM-DD (בלי בעיות אזורי זמן)

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const todayISO = () => toISODate(new Date());

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** תחילת השבוע (יום ראשון) */
export function startOfWeek(iso: string): string {
  return addDays(iso, -parseISODate(iso).getDay());
}

export function weekDays(startIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(startIso, i));
}

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

export function dayName(iso: string): string {
  return DAY_NAMES[parseISODate(iso).getDay()];
}

/** 9.12 */
export function shortDate(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()}.${d.getMonth() + 1}`;
}

/** "היום", "מחר", "אתמול" או "יום ג׳ 9.12" */
export function friendlyDate(iso: string, today = todayISO()): string {
  if (iso === today) return 'היום';
  if (iso === addDays(today, 1)) return 'מחר';
  if (iso === addDays(today, -1)) return 'אתמול';
  return `יום ${DAY_LETTERS[parseISODate(iso).getDay()]} ${shortDate(iso)}`;
}

/** תאריך מלא: 9.12.2026 */
export function fullDate(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((parseISODate(toIso).getTime() - parseISODate(fromIso).getTime()) / 86400000);
}

/** "לפני 5 דקות", "לפני 3 שעות", "אתמול", "לפני 4 ימים", או תאריך */
export function timeAgo(ts: string, now = new Date()): string {
  const t = new Date(ts);
  const mins = Math.floor((now.getTime() - t.getTime()) / 60000);
  if (mins < 1) return 'עכשיו';
  if (mins < 60) return mins === 1 ? 'לפני דקה' : `לפני ${mins} דקות`;
  const hours = Math.floor(mins / 60);
  const days = daysBetween(toISODate(t), toISODate(now));
  if (days === 0) return hours === 1 ? 'לפני שעה' : hours === 2 ? 'לפני שעתיים' : `לפני ${hours} שעות`;
  if (days === 1) return 'אתמול';
  if (days === 2) return 'שלשום';
  if (days < 7) return `לפני ${days} ימים`;
  return fullDate(toISODate(t));
}

/** "17:00" מתוך "17:00:00" */
export const hhmm = (t?: string | null) => (t ? t.slice(0, 5) : '');

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** "דצמבר 2026" */
export function monthLabel(iso: string): string {
  const d = parseISODate(iso);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** כל הימים בלוח החודש: משבוע שמכיל את ה-1 ועד סוף השבוע של היום האחרון (5–6 שורות) */
export function monthGrid(iso: string): string[] {
  const d = parseISODate(iso);
  const first = toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
  const last = toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const start = startOfWeek(first);
  const end = addDays(startOfWeek(last), 6);
  return Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => addDays(start, i));
}

/** "דצמ׳" */
export function shortMonth(iso: string): string {
  return ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'][parseISODate(iso).getMonth()];
}
