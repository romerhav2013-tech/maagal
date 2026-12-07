import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && key);

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** הודעת שגיאה ידידותית בעברית */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message || String(e);
  if (/Invalid login credentials/i.test(msg)) return 'האימייל או הסיסמה לא נכונים';
  if (/already registered|already exists/i.test(msg)) return 'כבר יש חשבון עם האימייל הזה. אפשר להיכנס או לאפס סיסמה';
  if (/Password should be at least/i.test(msg)) return 'הסיסמה קצרה מדי (לפחות 8 תווים)';
  if (/Email not confirmed/i.test(msg)) return 'צריך לאשר את האימייל – חפשו מייל מ-Supabase בתיבת הדואר';
  if (/rate limit|too many/i.test(msg)) return 'יותר מדי ניסיונות. כדאי לחכות כמה דקות ולנסות שוב';
  if (/unable to validate email|invalid format/i.test(msg)) return 'כתובת האימייל לא תקינה';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'אין חיבור לאינטרנט. נסו שוב בעוד רגע';
  if (/row-level security|permission denied/i.test(msg)) return 'אין הרשאה לפעולה הזו';
  if (/foreign key|violates/i.test(msg)) return 'החשבון המחובר לא נמצא. צאו מהחשבון והיכנסו מחדש';
  if (/[֐-׿]/.test(msg)) return msg; // הודעות מהשרת שכבר כתובות בעברית
  return 'משהו השתבש. נסו שוב';
}
