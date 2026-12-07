// מעגל – שליחת תזכורות לטלפון (Web Push)
// רץ כל שעה (pg_cron). ב-08:00 שעון ישראל: "היום" – ביקורים שלך, תורים לרופא ומשימות שלך.
// ב-20:00: "מחר" – ביקורים ותורנויות שלך ותורים לרופא.
// בנוסף: { mode: "test" } עם הטוקן של המשתמש שולח לו התראת בדיקה.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const APP_URL = env('APP_URL') || 'https://example.com/';
webpush.setVapidDetails(APP_URL, env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
type Message = { title: string; body: string; url: string; tag: string };

async function sendTo(subs: Sub[], msg: Message) {
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(msg), { TTL: 6 * 3600, urgency: 'normal' });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // המכשיר ביטל את ההרשמה – מנקים
      if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
      else console.error('push failed', code ?? String(e));
    }
  }));
  return sent;
}

function israelNow() {
  const now = new Date();
  const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(d);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hourCycle: 'h23' }).format(now));
  return { hour, today: day(now), tomorrow: day(new Date(now.getTime() + 24 * 3600 * 1000)) };
}

async function digest(which: 'today' | 'tomorrow') {
  const t = israelNow();
  const { data: rows, error } = await admin.rpc('reminder_digest', {
    p_day: which === 'today' ? t.today : t.tomorrow, p_include_tasks: which === 'today',
  });
  if (error) throw error;
  if (!rows?.length) return 0;
  const users = [...new Set(rows.map((r: { user_id: string }) => r.user_id))];
  const { data: subs } = await admin.from('push_subscriptions').select('*').in('user_id', users);
  let sent = 0;
  for (const r of rows as { user_id: string; circle_id: string; parent_name: string; items: string[] }[]) {
    const mine = (subs ?? []).filter((s: Sub) => s.user_id === r.user_id);
    if (!mine.length) continue;
    sent += await sendTo(mine, {
      title: `${which === 'today' ? 'היום' : 'מחר'} אצל ${r.parent_name}`,
      body: r.items.join('\n'),
      url: which === 'today' ? '' : 'visits',
      tag: `${which}-${r.circle_id}`,
    });
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const body = await req.json().catch(() => ({}));

  // הפעלה מתוזמנת – מאומתת בסוד משותף
  const secret = env('CRON_SECRET');
  if (secret && req.headers.get('x-cron-secret') === secret) {
    const force = body?.force as 'today' | 'tomorrow' | undefined;
    const { hour } = israelNow();
    const which = force ?? (hour === 8 ? 'today' : hour === 20 ? 'tomorrow' : null);
    if (!which) return json({ skipped: true, hour });
    return json({ which, sent: await digest(which) });
  }

  // התראת בדיקה – למשתמש המחובר בלבד
  if (body?.mode === 'test') {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: 'unauthorized' }, 401);
    const { data: subs } = await admin.from('push_subscriptions').select('*').eq('user_id', u.user.id);
    if (!subs?.length) return json({ sent: 0 });
    return json({ sent: await sendTo(subs, { title: 'מעגל', body: 'מעולה! ההתראות עובדות בטלפון הזה.', url: 'settings', tag: 'test' }) });
  }
  return json({ error: 'unauthorized' }, 401);
});
